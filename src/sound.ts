import type { Shot } from './contract.ts'
import { master, mono, sampleRate } from './audio/track.ts'
import { texture } from './audio/grains.ts'
import { pose } from './motion.ts'
import { pour } from './sandfall/sound.ts'
import { chimes } from './iris/sound.ts'

function rake(track: Float32Array, shot: Shot, gain?: Float32Array) {
  const { seed, depth, teeth, coarseness, duration } = shot
  const sand = texture(track, sampleRate, seed, coarseness)
  const period = Math.round(duration * sampleRate)
  // Older Lightbox callers supply just a contact envelope.
  if (gain?.length) {
    const length = track.length > period ? 2 * period : period
    for (let i = 0; i < gain.length; i++) {
      sand(Math.round(((i + 1) * length) / gain.length), gain[i], 0.64, 1)
    }
    return
  }
  if (!depth) return
  const load = Math.sqrt(depth) * (0.74 + 0.14 * Math.sqrt(teeth))
  const step = sampleRate / 250
  let a = pose(shot, 0)
  // On the return pass, retrace the tooth motion with fresh grains. A
  // reversed recording would make the grain attacks run backwards too.
  for (let i = 0; i < track.length; i += step) {
    const end = i + step
    const b = pose(shot, (end <= period ? end : 2 * period - end) / sampleRate)
    // RMS travel across the teeth, including rotation around the tool centre.
    const turn = 2 * a.pitch * Math.sin((b.angle - a.angle) * 0.5)
    const distance = Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2 + (turn ** 2 * (teeth ** 2 - 1)) / 12)
    const speed = (distance * sampleRate) / step
    const slide = Math.sqrt(speed / (0.95 + speed))
    sand(end, 1.26 * load * slide, 0.22 + 0.65 * slide, 0.63 + 0.12 * teeth)
    a = b
  }
}

export function soundtrack(shot: Shot, bounce = false, trim = 0, scrapeGain?: Float32Array) {
  const buffer = mono(shot.duration * (bounce ? 2 : 1), trim)
  const track = buffer.getChannelData(0)
  if (!shot.scene) rake(track, shot, scrapeGain)
  else {
    // Iris decays wrap around the full period, even when AAC trims its tail.
    const length = Math.round(sampleRate * shot.duration)
    const forward = track.length < length ? new Float32Array(length) : track.subarray(0, length)
    if (shot.scene === 'iris') chimes(forward, sampleRate, shot)
    else pour(forward, sampleRate, shot)
    if (track.length < length) track.set(forward.subarray(0, track.length))
    for (let i = length; i < track.length; i++) track[i] = track[2 * length - 1 - i]
  }
  master(track, shot.scene === 'iris' && !trim ? 0 : 320)
  return buffer
}

export class ScorePlayer {
  private context?: AudioContext
  private source?: { node: AudioBufferSourceNode; gain: AudioParam }
  private buffer?: AudioBuffer
  private key = ''
  private origin = 0
  get time() {
    if (this.context && this.source && this.context.state === 'running')
      return this.context.currentTime - this.origin
  }
  wrap(duration: number) {
    this.origin += duration
  }
  setLoop(on: boolean) {
    if (this.source) this.source.node.loop = on
  }
  stop() {
    if (!this.context || !this.source) return
    const { node, gain } = this.source
    const now = this.context.currentTime
    // Crossfade seeks and short edits without clicking at a nonzero sample.
    const value = gain.value
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(value, now)
    gain.linearRampToValueAtTime(0, now + 0.005)
    node.stop(now + 0.005)
    this.source = undefined
  }
  start(shot: Shot, time: number, loop = true) {
    this.stop()
    const context = (this.context ??= new AudioContext())
    void context.resume()
    const { scene, turns, duration, seed, motion, teeth, depth, coarseness } = shot
    const key = [scene, turns, duration, seed, motion, teeth, depth, coarseness].join('/')
    if (!this.buffer || this.key !== key) {
      this.buffer = soundtrack(shot)
      this.key = key
    }
    const src = context.createBufferSource()
    src.buffer = this.buffer
    src.loop = loop
    const gain = context.createGain()
    const now = context.currentTime
    gain.gain.setValueAtTime(0, now)
    gain.gain.linearRampToValueAtTime(1, now + 0.005)
    src.connect(gain).connect(context.destination)
    this.origin = now - time
    src.start(now, time % shot.duration)
    this.source = { node: src, gain: gain.gain }
  }
}

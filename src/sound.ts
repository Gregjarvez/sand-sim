import { AudioPreview } from './audio/preview.ts'
import type { Shot } from './contract.ts'
import { master, sampleBuffer, sampleRate, sandLevel } from './audio/track.ts'
import { texture } from './audio/grains.ts'
import { pose } from './motion.ts'
import { pour } from './sandfall/sound.ts'
import { chimes } from './iris/sound.ts'

function rake(track: Float32Array, shot: Shot) {
  const { seed, depth, teeth, coarseness, duration } = shot
  const path = { wave: 1, orbit: 2, bloom: 3, spiral: 4 }[shot.motion]
  const sand = texture(track, sampleRate, seed ^ Math.imul(31 * path + teeth, 0x9e3779b1), coarseness)
  const period = Math.round(duration * sampleRate)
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

export function soundtrack(shot: Shot, bounce = false, trim = 0) {
  const buffer = sampleBuffer(shot.duration * (bounce ? 2 : 1), trim)
  const track = buffer.getChannelData(0)
  if (!shot.scene) rake(track, shot)
  else {
    // Iris decays wrap around the full period, even when AAC trims its tail.
    const length = Math.round(sampleRate * shot.duration)
    const forward = track.length < length ? new Float32Array(length) : track.subarray(0, length)
    if (shot.scene === 'iris') chimes(forward, sampleRate, shot)
    else pour(forward, sampleRate, shot)
    if (track.length < length) track.set(forward.subarray(0, track.length))
    for (let i = length; i < track.length; i++) track[i] = track[2 * length - 1 - i]
  }
  const iris = shot.scene === 'iris'
  master(track, iris && !trim ? 0 : 320, iris ? 1 : sandLevel)
  return buffer
}

export class ScorePlayer extends AudioPreview {
  private buffer?: AudioBuffer
  private key = ''
  start(shot: Shot, time: number, loop = true) {
    const { scene, turns, duration, seed, motion, teeth, depth, coarseness } = shot
    const key = [scene, turns, duration, seed, motion, teeth, depth, coarseness].join('/')
    if (!this.buffer || this.key !== key) {
      this.buffer = soundtrack(shot)
      this.key = key
    }
    this.play(this.buffer, time % duration, loop)
  }
}

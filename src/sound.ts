import type { Shot } from './contract.ts'
import { pour } from './sandfall/sound.ts'
import { chimes } from './iris/sound.ts'

const rate = 48000
// Render one period, including the decays that wrap around the seam. The
// preview and the AAC track use identical sample positions for every impact.
export function soundtrack(shot: Shot, bounce = false, trim = 0) {
  const length = rate * shot.duration
  const buffer = new AudioBuffer({ numberOfChannels: 1, sampleRate: rate, length: bounce ? length * 2 : length })
  const track = buffer.getChannelData(0)
  if (shot.scene === 'sandfall') pour(track, rate, shot)
  else chimes(track, rate, shot)
  for (let i = 0; i < length; i++) {
    track[i] = 0.93 * Math.tanh(1.58 * track[i])
    if (bounce) track[2 * length - 1 - i] = track[i]
  }
  if (!trim) return buffer
  const audio = new AudioBuffer({ numberOfChannels: 1, sampleRate: rate, length: buffer.length - trim })
  const samples = audio.getChannelData(0)
  samples.set(track.subarray(0, samples.length))
  // Fade the few milliseconds adjacent to AAC padding to avoid a click.
  for (let i = 0; i < 320; i++) {
    samples[i] *= i / 320
    samples[samples.length - 1 - i] *= i / 320
  }
  return audio
}

export class ScorePlayer {
  private context?: AudioContext
  private source?: AudioBufferSourceNode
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
  stop() {
    this.source?.stop()
    this.source = undefined
  }
  start(shot: Shot, time: number) {
    this.stop()
    const context = (this.context ??= new AudioContext())
    void context.resume()
    const key = [shot.scene, shot.turns, shot.duration, shot.seed].join('/')
    if (!this.buffer || this.key !== key) {
      this.buffer = soundtrack(shot)
      this.key = key
    }
    const src = context.createBufferSource()
    src.buffer = this.buffer
    src.loop = true
    src.connect(context.destination)
    this.origin = context.currentTime - time
    src.start(0, time % shot.duration)
    this.source = src
  }
}

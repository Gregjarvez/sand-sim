export const sampleRate = 48_000
export const sandLevel = 0.35

// Workers have no AudioBuffer. Offline synthesis there only reads and writes
// channel data, so plain arrays stand in until the page builds real buffers.
class Pcm {
  readonly sampleRate = sampleRate
  readonly numberOfChannels: number
  readonly length: number
  private readonly channels: Float32Array[]
  constructor(numberOfChannels: number, length: number) {
    this.numberOfChannels = numberOfChannels
    this.length = length
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length))
  }
  get duration() {
    return this.length / sampleRate
  }
  getChannelData(channel: number) {
    const data = this.channels[channel]
    if (!data) throw new RangeError('No channel ' + channel)
    return data
  }
}

export const sampleLength = (seconds: number, trim: number) => Math.max(1, Math.round(seconds * sampleRate) - trim)

export function sampleBuffer(seconds: number, trim: number, numberOfChannels: 1 | 2 = 1) {
  const length = sampleLength(seconds, trim)
  if (typeof AudioBuffer === 'undefined') return new Pcm(numberOfChannels, length) as unknown as AudioBuffer
  return new AudioBuffer({ numberOfChannels, sampleRate, length })
}

// Leave headroom for AAC and taper the few milliseconds next to a cut.
export function master(track: Float32Array, fade = 320, level = 1) {
  for (let i = 0; i < track.length; i++) track[i] = level * (0.93 * Math.tanh(1.58 * track[i]))
  const n = Math.min(fade, Math.floor(track.length / 2))
  for (let i = 0; i < n; i++) {
    const gain = i / n
    track[i] *= gain
    track[track.length - 1 - i] *= gain
  }
}

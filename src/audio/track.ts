export const sampleRate = 48_000
export const sandLevel = 0.35

export function sampleBuffer(seconds: number, trim: number, numberOfChannels: 1 | 2 = 1) {
  const length = Math.max(1, Math.round(seconds * sampleRate) - trim)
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

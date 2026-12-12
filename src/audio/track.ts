export const sampleRate = 48_000

export function mono(seconds: number, trim: number) {
  const length = Math.max(1, Math.round(seconds * sampleRate) - trim)
  return new AudioBuffer({ numberOfChannels: 1, sampleRate, length })
}

// Leave headroom for AAC and taper the few milliseconds next to a cut.
export function master(track: Float32Array, fade = 320) {
  for (let i = 0; i < track.length; i++) track[i] = 0.93 * Math.tanh(1.58 * track[i])
  const n = Math.min(fade, Math.floor(track.length / 2))
  for (let i = 0; i < n; i++) {
    const gain = i / n
    track[i] *= gain
    track[track.length - 1 - i] *= gain
  }
}

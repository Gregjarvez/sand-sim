import type { Shot } from '../contract.ts'

// A close pour has a broad hiss, a lower rustle as the slope slips,
// and occasional sharper ticks where grains land on the packed surface.
export function pour(track: Float32Array, rate: number, shot: Shot) {
  let state = shot.seed
  const noise = () => (state = (Math.imul(state, 1664525) + 1013904223) | 0) / 2147483648
  let dust = 0,
    mid = 0,
    bass = 0,
    air = 0,
    level = 0,
    jitter = 0
  const period = rate * shot.duration
  for (let i = 0; i < period; i++) {
    const phase = 2 * Math.PI * ((i * shot.turns) / period + 0.17)
    const width = 1 + 0.21 * Math.sin(phase) + 0.085 * Math.sin(phase * 2 + 1)
    const n = noise()
    dust += 0.54 * (n - dust)
    mid += 0.17 * (n - mid)
    bass += 0.027 * (n - bass)
    air += 0.005 * (n - air)
    level += 0.00047 * (noise() - level)
    jitter += 0.009 * (noise() - jitter)
    const bed = (dust - mid) * 0.16 + (mid - bass) * 0.31 + (bass - air) * 0.62
    track[i] = bed * width * (0.92 + 5 * level + jitter)
  }
  for (let k = 0; k < shot.duration * 870; k++) {
    const start = Math.floor((noise() * 0.5 + 0.5) * period)
    const freq = 0.15 + 0.33 * (1 + noise())
    const gain = 0.07 * (1 + noise()) ** 2
    for (let j = 0; j < 105; j++) {
      track[(start + j) % period] += gain * Math.exp(-j * 0.074) * Math.sin(freq * j) * (0.53 + 0.36 * noise())
    }
  }
}

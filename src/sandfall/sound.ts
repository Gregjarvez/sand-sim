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
  const tau = 2 * Math.PI
  const offset = (shot.seed * 0.371) % tau
  for (let i = 0; i < period; i++) {
    const beat = (tau * i * shot.turns) / period
    const phase = beat + tau * 0.17
    const width = 1 + 0.21 * Math.sin(phase) + 0.085 * Math.sin(phase * 2 + 1)
    const n = noise()
    dust += 0.54 * (n - dust)
    mid += 0.17 * (n - mid)
    bass += 0.027 * (n - bass)
    air += 0.005 * (n - air)
    level += 0.00047 * (noise() - level)
    jitter += 0.009 * (noise() - jitter)
    const bed = (dust - mid) * 0.16 + (mid - bass) * 0.31 + (bass - air) * 0.62
    const rustle = bed * (0.92 + 5 * level + jitter)
    if (shot.scene === 'blossom') {
      // A soft resonant hit follows the height texture's central pulse.
      const cycle = (beat + 0.8) / tau
      const elapsed = ((cycle - Math.floor(cycle)) * shot.duration) / shot.turns
      const thump =
        0.14 * Math.exp(-elapsed * 10) * Math.sin(tau * (62 * elapsed + 0.48 * (1 - Math.exp(-elapsed * 32))))
      track[i] = thump + rustle * (0.48 + 0.68 * (0.5 + 0.5 * Math.cos(beat + 0.8)) ** 3)
    } else if (shot.scene === 'loom') {
      track[i] = (rustle * 0.69 + (dust - mid) * 0.047) * (0.89 + 0.22 * Math.cos(beat + offset))
    } else if (shot.scene === 'vortex') {
      track[i] = (rustle * 0.61 + (bass - air) * 0.72) * (0.92 + 0.21 * Math.sin(beat + offset))
    } else track[i] = rustle * width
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

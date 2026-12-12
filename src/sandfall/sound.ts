import type { Shot } from '../contract.ts'
import { texture } from '../audio/grains.ts'

// Sample the scene's motion a few hundred times a second. The grains
// themselves never repeat at the period of the animation.
export function pour(track: Float32Array, rate: number, shot: Shot) {
  const { scene, seed, coarseness, depth, turns, duration } = shot
  const sand = texture(track, rate, seed, coarseness)
  const period = Math.round(rate * duration)
  const step = Math.max(1, Math.round(rate / 250))
  const tau = 2 * Math.PI
  const offset = (seed * (scene === 'vortex' ? 0.27 : 0.371)) % tau
  for (let i = 0; i < period; i += step) {
    const end = Math.min(period, i + step)
    const beat = (tau * i * turns) / period
    if (scene === 'blossom') {
      const pulse = (0.5 + 0.5 * Math.cos(beat + 0.8)) ** 3
      sand(end, 0.44 + 0.71 * pulse, 0.38 + 0.35 * pulse, 0.66 + pulse)
      // Keep the resonant hit phase-locked to the height field's central pulse.
      for (let j = i; j < end; j++) {
        const cycle = (j * turns) / period + 0.8 / tau
        const t = ((cycle - Math.floor(cycle)) * duration) / turns
        track[j] += 0.014 * Math.exp(-t * 10) * Math.sin(tau * (62 * t + 0.48 * (1 - Math.exp(-t * 32))))
      }
    } else if (scene === 'loom') {
      sand(end, 0.69 + 0.16 * Math.cos(beat + offset), 0.94, 0.6)
    } else if (scene === 'vortex') {
      sand(end, (0.66 + 0.31 * depth) * (1 + 0.2 * Math.sin(beat + offset)), 0.16, 0.78)
    } else {
      // Match the changing cross section of the jet in grains.ts.
      const phase = beat + tau * 0.17
      const width = 1 + 0.21 * Math.sin(phase) + 0.085 * Math.sin(phase * 2 + 1)
      sand(end, 0.94 * width, 0.55 + 0.16 * width, 1.2)
    }
  }
}

import { resonance } from '../audio/grains.ts'
import { sampleRate } from '../audio/track.ts'
import { fallTime } from './gesture.ts'
import { height, randomSource, width } from './sand.ts'
import type { FilmScore } from './film.ts'

// A sheet impact sits well below the airborne sift. Share this attenuation
// with the opening pour, before the preview and export mixers diverge.
export const landingGain = 0.2

// A coarse acoustic map tracks how much bare glass is left under each pass.
// Independent of the renderer so offline audio can run before the first frame.
export function materialSound(score: FilmScore, scale: number, coarse: number) {
  const cell = 8
  const columns = Math.ceil(width / cell)
  const rows = Math.ceil(height / cell)
  const bed = new Float32Array(columns * rows)
  const { samples } = score

  return (track: Float32Array, first: number, seed: number) => {
    const a = samples[first]
    const vacuum = a.action === 'lift'
    const lumps = a.attachment === 'gravel'
    const random = randomSource(seed)
    const size = (1.22 - 0.54 * coarse) * (lumps ? 0.56 : 1)
    const glass = resonance(sampleRate, 4850 * size, 1.28)
    const grit = resonance(sampleRate, 2110 * size, 0.88)
    const air = resonance(sampleRate, 840, 0.72)
    const at = (t: number) => Math.round((score.firstContact + t + (vacuum ? 0 : fallTime)) * scale)
    let i = at(a.t)
    let flow = 0, cover = 0, flutter = 0
    const render = (end: number, target: number, depth: number) => {
      for (; i < Math.min(track.length, end); i++) {
        flow += (target - flow) / (sampleRate * (target > flow ? 0.006 : 0.012))
        cover += (depth - cover) / (sampleRate * 0.009)
        flutter += (random() - 0.5 - flutter) / 510
        const flux = flow * Math.max(0.25, 1 + 11 * flutter)
        // Many fine collisions merge into a rustle. Larger grains arrive
        // less often and excite more of the low modes of the surface.
        const density = (lumps ? 0.026 : 0.22 - 0.12 * coarse) * flux
        const hit = random() < density ? (random() - 0.5) * (lumps ? 2.4 : 1 + coarse * 0.5) : 0
        const noise = (random() - 0.5) * flux
        const hard = glass(hit)
        const soft = grit(hit + noise * 0.32)
        track[i] += vacuum
          ? 0.073 * air(noise) + cover * (0.045 * hard + 0.07 * soft)
          : landingGain * (0.112 * (1 - 0.78 * cover) * hard + 0.098 * soft)
      }
    }
    let next = first
    do {
      const s = samples[next]
      const previous = samples[next - 1]
      const radius = Math.max(cell, s.r)
      const travel = next === first ? s.r * 0.92 : Math.hypot(s.x - previous.x, s.y - previous.y)
      const dose = vacuum ? s.touch * s.r * travel : (s.dose ?? 0) - (previous?.dose ?? 0)
      const load = dose / (radius * radius)
      let weight = 0, depth = 0
      for (let y = Math.max(0, Math.floor((s.y - radius) / cell)); y < rows && y * cell <= s.y + radius; y++) {
        for (let x = Math.max(0, Math.floor((s.x - radius) / cell)); x < columns && x * cell <= s.x + radius; x++) {
          const w = 1 - (((x + 0.5) * cell - s.x) ** 2 + ((y + 0.5) * cell - s.y) ** 2) / radius ** 2
          if (w <= 0) continue
          const k = y * columns + x
          depth += w * bed[k]
          weight += w
          bed[k] = Math.min(1, Math.max(0, bed[k] + w * load * (vacuum ? -2 : 1.4)))
        }
      }
      // Spread the initial gate opening over a short pulse, including dots.
      const following = samples[next + 1]
      const end = following && !following.start ? following.t : s.t + (next === first ? 0.042 : 0.012)
      const dt = next === first ? 0.042 : s.t - previous.t
      const flux = Math.sqrt(dose / (dose + 24000 * Math.max(0.001, dt)))
      render(at(end), flux, depth / (weight || 1))
      next++
    } while (next < samples.length && !samples[next].start)
    render(i + Math.round(0.095 * sampleRate), 0, cover)
    return next
  }
}

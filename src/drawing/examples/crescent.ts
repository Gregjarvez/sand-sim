import { artist } from '../artist.ts'
import type { Point, Stroke } from '../../sand/sand.ts'

// Alternate five tips and five valleys. A pour and a cut can follow
// the same continuous outline.
export function star(x: number, y: number, r: number, turn = 0): Point[] {
  return Array.from({ length: 11 }, (_, i) => {
    const a = i * Math.PI / 5 + turn, d = i % 2 ? r * 0.42 : r
    return [x + d * Math.sin(a), y - d * Math.cos(a)]
  })
}

// Swing from the upper horn down through the shadow and out to the right.
// A slight change of radius lets the wrist uncurl as the stream closes.
export function crescent(): Stroke[] {
  const arc: Point[] = Array.from({ length: 121 }, (_, i) => {
    const u = i / 120
    const angle = -1.68 - 4.48 * u
    const reach = 226 - 34 * Math.sin(Math.PI * u) + 12 * u
    return [666 + reach * Math.cos(angle), 420 + reach * Math.sin(angle)]
  })
  return [
    artist('whip', arc, 75),
    { tool: 'finger', action: 'pour', radius: 10, points: star(760, 365, 50), pressure: 0.85 },
    { tool: 'finger', action: 'pour', radius: 6.5, points: star(868, 277, 23), pressure: 0.78 },
  ]
}

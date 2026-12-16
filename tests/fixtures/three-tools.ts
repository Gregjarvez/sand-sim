import type { Point, Stroke } from '../../src/lightbox/sand.ts'

// A short study of three attachments using ordinary editable marks.
export function threeTools(): Stroke[] {
  function circle(x: number, y: number, r: number): Point[] {
    return Array.from({ length: 81 }, (_, i) => {
      const a = (i * Math.PI) / 40
      return [x + r * Math.cos(a), y + r * Math.sin(a)]
    })
  }
  function star(x: number, y: number, r: number): Point[] {
    return Array.from({ length: 11 }, (_, i) => {
      const a = (i * Math.PI) / 5,
        d = i % 2 ? r * 0.42 : r
      return [x + d * Math.sin(a), y - d * Math.cos(a)]
    })
  }
  return [
    { tool: 'finger', action: 'pour', radius: 100, points: circle(618, 452, 120), pressure: 0.86 },
    { tool: 'finger', action: 'pour', radius: 100, points: circle(618, 452, 57), pressure: 0.65 },
    { tool: 'finger', action: 'lift', radius: 110, points: circle(685, 401, 70), pressure: 0.95 },
    { tool: 'finger', action: 'pour', radius: 10, points: star(760, 365, 50), pressure: 0.85 },
    { tool: 'finger', action: 'pour', radius: 10, points: star(868, 277, 23), pressure: 0.78 },
  ]
}

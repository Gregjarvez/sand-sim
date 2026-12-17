import type { Point } from '../sand/sand.ts'

// Cubic interpolation through the artist's knots. Sample before clipping so
// an off-glass arc or a crossing never draws a chord through the motif.
export function curve(points: Point[]): Point[] {
  const result: Point[] = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const a = points[Math.max(0, i - 2)], b = points[i - 1], c = points[i], d = points[i + 1] ?? c
    const n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / 9)
    for (let j = 1; j <= n; j++) {
      const t = j / n
      const at = (k: 0 | 1) => {
        const v = (c[k] - a[k]) / 2, w = (d[k] - b[k]) / 2, delta = c[k] - b[k]
        return b[k] + t * (v + t * (3 * delta - 2 * v - w + t * (v + w - 2 * delta)))
      }
      result.push([at(0), at(1)])
    }
  }
  return result
}

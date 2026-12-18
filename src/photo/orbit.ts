import { artist } from '../drawing/artist.ts'
import { height, width, type Point, type Stroke } from '../sand/sand.ts'
import { cols } from './shapeField.ts'

// Grow ellipses from the centre of the glass. Outside the inscribed ellipse
// each visible arc is a separate reach, so no chord cuts across the picture.
export function orbits(pitch: number, lift: boolean, need: (i: number) => number, from: number, to: number) {
  const strokes: Stroke[] = []
  const aspect = width / height
  const extent = height / Math.SQRT2
  const turns = Math.ceil(extent / pitch)
  const gap = extent / turns
  const radius = gap * (lift ? 1 : 1.18)
  for (let n = 0; n < turns; n++) {
    const position = (n + 0.5) / turns
    if (position < from || position >= to) continue
    const r = position * extent
    const points: Point[] = []
    const pressure: number[] = []
    function close() {
      // Trim dry ends but keep the valve closed through unchanged patches.
      let a = 0, b = pressure.length - 1
      while (a <= b && !pressure[a]) a++
      while (b >= a && !pressure[b]) b--
      if (a <= b) {
        const start = Math.max(0, a - 1), end = b + 2
        const profile = pressure.slice(start, end)
        if (!lift) profile[0] *= 0.35
        strokes.push({ ...artist('dust', points.slice(start, end), radius, { pressure: profile, speed: 1.9 }),
          action: lift ? 'lift' : 'pour' })
      }
      points.length = pressure.length = 0
    }
    // Equal arc-length samples keep the pressure keys registered with the
    // gesture player. The normal gap is wider at the ends of the long axis.
    const step = Math.min(8, radius / 3, r / 3)
    for (let angle = 0; angle < Math.PI * 2;) {
      const c = Math.cos(angle), s = Math.sin(angle)
      const tangent = Math.hypot(c, aspect * s)
      const x = width / 2 + aspect * r * c, y = height / 2 + r * s
      angle += step / (r * tangent)
      if (x < 0 || x >= width || y < 0 || y >= height) {
        if (points.length) close()
        continue
      }
      const i = (y >> 1) * cols + (x >> 1)
      const value = Math.max(0, need(i))
      const spacing = gap * aspect / tangent
      const flow = lift ? 1 - (1 - Math.min(1, value)) ** (spacing / (9.4 * radius))
        : Math.min(1, value * spacing / (4.2 * radius))
      points.push([Math.round(x * 10) / 10, Math.round(y * 10) / 10])
      pressure.push(flow < 0.005 ? 0 : Math.round(flow * 1000) / 1000)
    }
    close()
  }
  return strokes
}

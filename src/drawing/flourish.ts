import { artist, techniqueWidths, type ArtistOptions, type TechniqueName } from './artist.ts'
import { curve } from './curve.ts'
import { height, width, type Point, type Stroke } from '../sand/sand.ts'

const signatures = {
  pinwheel: ['cast', { speed: 2, pressure: [0.12, 0.45, 0.42, 0.28, 0.05] }],
  fanCast: ['cast', { speed: 1.95, pressure: [0.17, 0.44, 0.41, 0.35, 0.12] }],
  curtain: ['dust', { speed: 1.55, pressure: [0.38, 0.6, 0.57, 0.45] }],
  crescent: ['curl', { skew: 0.64, speed: 1.35 }],
  scoop: ['gather', { lip: false, skew: 0, speed: 1.35, pressure: [0.34, 0.97, 1, 0.99] }],
  peel: ['sweep', { lip: true, speed: 1.6, pressure: [0.69, 0.98, 1, 0.97, 0.6] }],
  lyre: ['comb', { speed: 1.28, pressure: [0.3, 0.99, 1, 0.54] }],
  ripple: ['comb', { speed: 1.4, pressure: [0.3, 0.95, 1, 0.7, 0.3] }],
  twist: ['comb', { speed: 1.2, pressure: [0.9, 1, 0.98], angle: [0, 1.1, 2.5, 3.7] }],
} satisfies Record<string, [TechniqueName, ArtistOptions]>

const base = { fan: 'pluck', ripples: 'pluck', frond: 'whip' } as const
export const gestureWidths = { ...techniqueWidths,
  pinwheel: 200, fanCast: 180, curtain: 90, crescent: 96, scoop: 160, peel: 100, lyre: 80, ripple: 68, twist: 86,
  fan: 22, ripples: 14, frond: 32 }
export type GestureName = keyof typeof gestureWidths

export function guideStroke(kind: GestureName, points: Point[], radius: number, options?: ArtistOptions) {
  if (Object.hasOwn(signatures, kind)) {
    const [technique, preset] = signatures[kind as keyof typeof signatures]
    return artist(technique, points, radius, { ...preset, ...options })
  }
  const name: TechniqueName = kind in base ? base[kind as keyof typeof base] : kind as TechniqueName
  return artist(name, points, radius, options)
}

// Sample the guide by distance so lingering with the pointer cannot
// bunch up the leaves. A short chord smooths the local frame at corners.
function spine(points: Point[]) {
  const lengths = [0]
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1]
    lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - x, points[i][1] - y))
  }
  const length = lengths.at(-1)!
  function at(u: number): Point {
    const d = Math.min(1, Math.max(0, u)) * length
    let i = 1, high = points.length - 1
    while (i < high) {
      const mid = (i + high) >> 1
      if (lengths[mid] < d) i = mid + 1
      else high = mid
    }
    const t = (d - lengths[i - 1]) / (lengths[i] - lengths[i - 1] || 1)
    const a = points[i - 1], b = points[i]
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  }
  function frame(u: number) {
    const [x, y] = at(u)
    const du = Math.min(0.12, 14 / length)
    const a = at(u - du), b = at(u + du)
    const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
    const dx = Math.cos(angle), dy = Math.sin(angle)
    return (ahead: number, side: number): Point =>
      [x + dx * ahead - dy * side, y + dy * ahead + dx * side]
  }
  return { length, at, frame }
}

// Expand once on release. Each pull is an ordinary stroke, so the arm
// lifts between marks, the supply is metered and the result can be saved.
export function flourish(kind: GestureName, guide: Stroke): Stroke[] {
  if (!(kind in base) || guide.points.length < 2) return [guide]
  const { length, at, frame } = spine(guide.points)
  if (length < 24) return [guide]
  const r = guide.radius
  const marks: Stroke[] = []
  function add(points: Point[], radius: number) {
    // Stop at the rail. Never bridge a gap across the outside of the tray.
    const end = points.findIndex(([x, y]) => x < 0 || x > width || y < 0 || y > height)
    const path = end < 0 ? points : points.slice(0, end)
    if (path.length > 1) marks.push({ ...guide, points: path, radius })
  }

  if (kind === 'fan') {
    // One spreading handful of strokes. Slightly stagger the roots and
    // shorten the outside pulls, keeping the guide as the longest strand.
    const reach = Math.min(0.27 * length, r * 9)
    for (const side of [-1, -0.42, 0, 0.54, 0.91]) {
      const steps = Math.max(12, Math.ceil(length / 6))
      const path = Array.from({ length: steps + 1 }, (_, i) => {
        const t = i / steps
        const u = 0.04 * Math.abs(side) + t * (1 - 0.26 * side ** 2 - 0.04 * Math.abs(side))
        return frame(u)(0, reach * side * (0.1 + 0.9 * t ** 1.4))
      })
      add(path, r * (1 - 0.5 * Math.abs(side)))
    }
  } else if (kind === 'ripples') {
    const count = Math.min(12, Math.max(3, Math.round(length / Math.max(21, 3.6 * r))))
    for (let i = 0; i < count; i++) {
      const u = (i + 0.5) / count
      const p = frame(u)
      const span = Math.min(0.4 * length, 16 * r) * (0.35 + 0.65 * u) * (0.8 + 0.2 * Math.cos(2.4 * i))
      const shift = span * 0.28 * Math.sin(i * 4)
      const sign = i % 2 ? -1 : 1
      add(curve([p(0, shift - sign * span), p(-r * 0.5, shift), p(r * 0.3, shift + sign * span)]), r * (0.52 + 0.48 * u))
    }
  } else {
    // Start at the stem tip and work back down. Then travel up the
    // stem again in alternating pairs, opening smaller leaves near its tip.
    const count = Math.min(8, Math.max(2, Math.round(length / Math.max(36, 4.5 * r))))
    const span = Math.min(0.23 * length, 6.8 * r)
    add([...guide.points].reverse(), Math.min(r * 0.36, length / 42))
    for (let i = 0; i < count; i++) {
      const u = 0.12 + 0.76 * i / count
      const size = 0.44 + 0.56 * Math.sin(Math.PI * (u + 0.08))
      for (const side of [-1, 1]) {
        const p = frame(u + (side > 0 ? 0.18 / count : 0))
        const l = span * size * (1 + 0.07 * side * Math.cos(i))
        add(curve([p(0, 0), p(l * 0.39, side * l * 0.64), p(l * (0.91 + u * 0.25), side * l)]), r * size)
      }
    }
    const steps = Math.max(2, Math.ceil(0.14 * length / 8))
    add(Array.from({ length: steps + 1 }, (_, i) => at(0.86 + 0.14 * i / steps)), r * 0.56)
  }
  return marks.length ? marks : [guide]
}

import { bladeThickness } from '../engine/blade.ts'
import { artist } from '../drawing/artist.ts'
import { details, order } from './details.ts'
import { gestures } from '../tools/gesture.ts'
import { cols, components, count, depthOf, even, flood, lengthOf, limbs, rows, tidy, type Ring } from './shapeField.ts'
import type { Point, Stroke } from '../sand/sand.ts'

// Thinning gives the topology of a stroke, but it can drift to one
// side of a wide bend. Slide each knot across the local normal to the
// crest of the distance field, then take the width at the new position.
function centreRibbon(line: Ring, depth: Float32Array) {
  const guide = even(line, 16)
  const at = (x: number, y: number) => {
    const u = Math.round(x), v = Math.round(y)
    return u < 0 || u >= cols || v < 0 || v >= rows ? 0 : depth[u + v * cols]
  }
  const points: [number, number][] = guide.points.map(([x, y], j) => {
    const r = guide.radii![j], k = Math.ceil(2 + r / 6)
    const [a, b] = guide.points[Math.max(0, j - k)]
    const [c, d] = guide.points[Math.min(guide.points.length - 1, j + k)]
    const angle = Math.atan2(d - b, c - a) + Math.PI / 2
    const u = Math.cos(angle), v = Math.sin(angle)
    let best = 0, offset = 0
    for (let m = -Math.floor(r * 0.54); m <= r * 0.54; m++) {
      const value = at(x + u * m, y + v * m) - 0.06 * Math.abs(m)
      if (value > best) {
        offset = m
        best = value
      }
    }
    return [x + offset * u, y + offset * v]
  })
  const fit = even({ ...guide, points }, 18)
  fit.radii = fit.points.map(([x, y]) => at(x, y) + 0.25)
  return even(fit, 6)
}

// A dark crescent opens the fist. Its negative rolls a blade along the
// same centreline, extending the leaves as the arc broadens.
function ribbons(mask: Uint8Array, area: number, seconds: number, light: boolean) {
  const depth = depthOf(mask)
  const marks: Stroke[] = []
  const skew = 0.42
  const across = light ? bladeThickness + (1 - bladeThickness) * Math.cos(skew) : 1
  for (const line of limbs(mask, depth, 96)) {
    if (line.points.length < 36) continue
    const { points, radii } = centreRibbon(line, depth)
    if (!radii || radii.length < 4) continue
    const peak = Math.max(...radii)
    if (peak < 4 || lengthOf(points) < 5 * peak || Math.max(radii[0], radii.at(-1)!) > 0.35 * peak) continue
    // Keep each measured width on its own point. The smoothed knots are
    // not equidistant, so only the closing motion follows arc length.
    const path: Point[] = points.map(([x, y], i) => [2 * x + 1, 2 * y + 1, radii[i] / peak])
    if (light) {
      // Test the footprint of the physical blade, including its travel limit.
      const radius = Math.min(128, 2 * peak / across)
      marks.push(artist('gather', path, radius, { lip: false, pressure: 1, skew, speed: 1.58 }))
    } else {
      const aperture = radii.map((_, i) => Number(i > 0 && i < radii.length - 2))
      marks.push(artist('whip', path, 2 * peak, { aperture }))
    }
    if (marks.length > 8) return
  }
  if (!marks.length) return
  const motion = gestures(marks)
  if (motion.duration > seconds) return
  const footprint = new Uint8Array(count)
  for (const s of motion.samples) {
    if (!s.touch) continue
    const x = (s.x - 1) / 2, y = (s.y - 1) / 2, r = s.r / 2 * across
    for (let row = Math.max(0, Math.ceil(y - r)); row <= Math.min(rows - 1, y + r); row++) {
      const half = Math.sqrt(Math.max(0, r * r - (row - y) ** 2))
      footprint.fill(1, row * cols + Math.max(0, Math.ceil(x - half)), row * cols + Math.min(cols, Math.floor(x + half) + 1))
    }
  }
  let missed = 0, spill = 0
  for (let i = 0; i < count; i++) {
    if (mask[i] && !footprint[i]) missed++
    if (!mask[i] && footprint[i]) spill++
  }
  if (missed >= area * 0.08 || spill >= area * 0.06) return
  // Even a small, separate detail can carry the picture.
  const covered = flood(mask, i => !!footprint[i])
  if (!mask.some((m, i) => m && !covered[i])) return marks
}

// On bare glass, try reading a high-contrast silhouette as a few tapered
// ribbons. The distance to its edge tells the fist how far to open. Check
// the entire footprint before committing any sand to the shared tray.
export function whipSilhouettes(luma: Float32Array, seconds: number) {
  let dark = 0, grey = 0
  for (const value of luma) {
    if (value < 0.5) dark++
    if (value > 0.25 && value < 0.9) grey++
  }
  if (dark < 200 || dark > count / 3 || grey > dark * 0.12) return
  // The last pixels of a diagonal tip can meet only at their corners.
  const mask = tidy(Uint8Array.from(luma, v => Number(v < 0.5)), 6)
  // A small star beside the moon needs its own sharp points. Leave it
  // for the nozzle after the whip instead of thinning their union.
  const accents = details(mask, cols, false, () => true)
  if (accents.marks.length > seconds * 3) return
  let area = 0
  for (let i = 0; i < count; i++) {
    if (accents.handled[i]) mask[i] = 0
    area += mask[i]
  }
  if (area < 200) return
  const arcs = ribbons(mask, area, seconds, false)
  if (arcs) {
    const direct = [...arcs, ...order(accents.marks)]
    if (gestures(direct).duration <= seconds) return direct
  }
}

// Look for self-contained cuts outside the main opening. Leave stars,
// eyes and other small companions for the later fingertip pass.
export function readLight(luma: Float32Array, rim: Uint8Array | undefined, seconds: number, active: (i: number) => boolean) {
  const mask = tidy(Uint8Array.from(luma, t => Number(t > 0.7)), 6)
  const handled = new Uint8Array(count), single = new Uint8Array(count)
  const marks: Stroke[] = []
  const cuts = Array.from(components(mask, cols))
    .filter(cells => cells.length >= 1500 && cells.length <= count / 3 && cells.every(i => (!rim || rim[i]) && active(i)))
    .sort((a, b) => b.length - a.length)
  for (const cells of cuts.slice(0, Math.ceil(seconds / 5))) {
    for (const i of cells) single[i] = 1
    const arc = ribbons(single, cells.length, seconds, true)
    if (arc) {
      for (const i of cells) handled[i] = 1
      marks.push(...arc)
    }
    single.fill(0)
  }
  return { marks, handled, remaining: mask.map((lit, i) => lit && !handled[i] ? 1 : 0) }
}

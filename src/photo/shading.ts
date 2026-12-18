import { orbits } from './orbit.ts'
import { artist } from '../drawing/artist.ts'
import { details, order } from './details.ts'
import { gestures } from '../tools/gesture.ts'
import type { HandOptions, prepareHand } from './handwork.ts'
import { mineral } from '../sand/mineral.ts'
import { height, width, type Point, type Stroke } from '../sand/sand.ts'
import { blur, cols, count, depthOf, even, lengthOf, limbs, rows, span } from './shapeField.ts'

type Drawing = Extract<ReturnType<typeof prepareHand>, { shaded: true }>
const clamp = (v: number) => Math.max(0, Math.min(1, v))
const cell = (x: number, y: number) => Math.min(rows - 1, Math.max(0, y >> 1)) * cols + Math.min(cols - 1, Math.max(0, x >> 1))
const extinction = mineral.river.extinction[1]
const depth = (light: number) => -Math.log(0.06 + 0.94 * clamp(light)) / extinction
// Allow for the reach to the next line as well as the contact itself.
const costOf = (stroke: Stroke) => 0.32 + gestures([stroke]).samples.at(-1)!.t

// A soft background behind a simple silhouette still wants the broad
// gestures. Look for both a range of greys and detail within the picture.
export function hasShading(luma: Float32Array, local = blur(luma, 4)) {
  let grey = 0, detail = 0
  for (let i = 0; i < count; i++) {
    if (luma[i] > 0.22 && luma[i] < 0.86) grey++
    if (Math.abs(luma[i] - local[i]) > 0.08) detail++
  }
  return grey > 0.16 * count && detail > 0.025 * count
}

// Pressure follows the light along each swing of the wrist. Close the
// nozzle over unchanged areas, and lift the hand at the end of the patch.
function sweeps(pitch: number, lift: boolean, need: (i: number) => number, from = 0, to = 1) {
  const passes = Math.max(1, Math.round(height / pitch))
  const gap = height / passes, radius = gap * (lift ? 0.96 : 1.14)
  const steps = Math.ceil(width / Math.min(9, radius / 4))
  const out: Stroke[] = []
  for (let row = 0; row < passes; row++) {
    const position = (row + 0.5) / passes
    if (position < from || position >= to) continue
    const point = (j: number): Point => {
      const t = j / steps
      const arc = 35 * Math.sin(Math.PI * position) * Math.sin(5 * t + 4 * position - 0.9)
      return [Math.round(width * t), Math.round(height * position + arc)]
    }
    const profile = []
    let first = steps, last = -1
    for (let j = 0; j <= steps; j++) {
      const [x, y] = point(j)
      const value = need(cell(x, y))
      // As in the original storyboard brush, leave a fraction on each
      // contact. Allow for overlapping passes and the soft suction rim.
      const pressure = lift ? 1 - (1 - clamp(value)) ** (gap / (9.4 * radius)) : clamp(value * gap / (4.2 * radius))
      profile.push(Math.round(pressure * 1000) / 1000)
      if (pressure > 0.012) {
        first = Math.min(first, j)
        last = j
      }
    }
    if (last < 0) continue
    const start = Math.max(0, first - 2), end = Math.min(steps, last + 2)
    const points: Point[] = []
    for (let j = start; j < end; j += 4) points.push(point(j))
    points.push(point(end))
    const pressure = profile.slice(start, end + 1)
    if (out.length % 2) {
      points.reverse()
      pressure.reverse()
    }
    if (!lift) pressure[0] *= 0.42
    out.push({ ...artist('dust', points, radius, { pressure, speed: 1.9 }), action: lift ? 'lift' : 'pour' })
  }
  return out
}

// Read small lights against their own background. The same glint can
// appear at several thresholds. Only reserve space for marks we can make.
function highlights(drawing: Drawing, active: (i: number) => boolean, allowance: number) {
  const { luma, around } = drawing
  const occupied = new Uint8Array(count)
  const marks: Stroke[] = []
  for (const contrast of [0.17, 0.28, 0.11, 0.4]) {
    const mask = Uint8Array.from(luma, (v, i) => Number(v - around[i] > contrast))
    for (const mark of details(mask, cols, true, active).marks) {
      const [x, y] = mark.points[0]
      if (occupied[cell(x, y)] || mark.radius > 22 || mark.points.length < 8) continue
      const cost = costOf(mark)
      if (cost > allowance) continue
      allowance -= cost
      marks.push(mark)
      const r = Math.ceil(1.8 * mark.radius)
      for (let row = Math.max(0, (y >> 1) - r); row < Math.min(rows, (y >> 1) + r + 1); row++)
        occupied.fill(1, row * cols + Math.max(0, (x >> 1) - r), row * cols + Math.min(cols, (x >> 1) + r + 1))
    }
  }
  return { occupied, marks }
}

// Follow neighbouring outlines in one movement with the nozzle shut
// between them. Pressure is keyed by distance, so a long dry reach must
// not stretch the profile of the next short line.
function outlines(lines: Stroke[]) {
  const out: Stroke[] = []
  let path: Point[] = [], keys: [number, number][] = [], length = 0
  function close() {
    if (!path.length) return
    const n = Math.ceil(length / 2)
    let k = 0
    const pressure = Array.from({ length: n + 1 }, (_, j) => {
      const d = j * length / n
      while (k < keys.length - 2 && keys[k + 1][0] < d) k++
      const [a, p] = keys[k], [b, q] = keys[k + 1]
      return Math.round(1000 * (p + (q - p) * (d - a) / Math.max(0.001, b - a))) / 1000
    })
    out.push(artist('pour', path, 5, { pressure, speed: 1.85 }))
    path = []
    keys = []
    length = 0
  }
  for (const stroke of lines) {
    if (path.length) {
      const gap = span(path.at(-1)! as number[], stroke.points[0] as number[])
      if (gap > 260 || length > 1900) close()
      else {
        const taper = Math.min(3, gap / 3)
        keys.push([length + taper, 0], [length + gap - taper, 0])
        length += gap
      }
    }
    const size = lengthOf(stroke.points)
    const pressure = stroke.expression!.pressure!
    pressure.forEach((v, i) => keys.push([length + size * i / (pressure.length - 1), v]))
    path.push(...stroke.points)
    length += size
  }
  close()
  return out
}

// apply() plays ordinary contacts on the shared tray and refreshes sandAt.
// No picture data is needed to play the finished drawing.
export function shade(drawing: Drawing, options: HandOptions, carried: boolean,
  sandAt: Float32Array, apply: (batch: Stroke[]) => void) {
  const { luma, crisp, loose, around, focus, contour, wanted } = drawing
  const { seconds, contrast } = options
  const prior = carried ? drawing.prior : undefined
  // Wider passes leave more time for the outlines on short scenes.
  // Shared trays also need time to thin the previous picture.
  const pitch = Math.min(94, Math.max(15, (carried ? 2250 : 2060) / seconds))
  const soft = blur(luma, Math.max(2, Math.round(pitch / 7)))
  const target = soft.map((v, i) => depth(0.5 + (v - 0.5) * contrast + 0.55 * (v - around[i])))
  // A narrow dark line can vanish inside a broad patch of nearly
  // unchanged light. RMS keeps that change visible at the brush scale.
  const change = prior && blur(luma.map((v, i) => (v - prior[i]) ** 2), 8).map(v => Math.sqrt(Math.max(0, v)))
  const touched = change && blur(change, Math.round(pitch / 2))
  const active = (i: number) => !touched || touched[i] > 0.032 || !!drawing.changed?.[i]
  const paths = options.orbit ? orbits : sweeps
  function lay(from = 0, to = 1) {
    const onGlass = blur(sandAt, Math.round(pitch / 7))
    apply(paths(pitch, false, i => active(i) ? target[i] - onGlass[i] : 0, from, to))
  }
  if (carried) {
    // The blade can move a silhouette intact. For an illustration it
    // leaves opaque ridges in the next subject. Restore the local lift
    // before pouring, retaining the old ground where the pictures agree.
    const gap = options.orbit ? pitch : Math.min(110, 2 * pitch)
    const available = blur(sandAt, Math.round(gap / 8))
    const lift = (i: number) => {
      if (!active(i) || available[i] < 0.04) return 0
      if (options.orbit) return 1 - target[i] / available[i]
      // Keep more of the ground when the next shadow needs extra sand.
      const rework = touched ? clamp(5.5 * (touched[i] - 0.065)) * clamp(available[i] / (target[i] + 0.04)) : 1
      return 1 - target[i] * (1 - 0.9 * rework) / available[i]
    }
    // Let the next picture emerge while the previous one still reads.
    // Stay one suction pass behind so the next lift misses the fresh pour.
    // Short scenes have less room for tool changes.
    const stages = seconds >= 180 ? 3 : 2
    let from = 0
    for (let stage = 1; stage <= stages; stage++) {
      const to = stage === stages ? 1 : stage / stages - gap / height
      apply(paths(gap, true, lift, (stage - 1) / stages, stage / stages))
      lay(from, to)
      from = to
    }
  } else lay()

  // Reserve time for the narrow lines that actually describe a subject.
  // Trace both sides of the local contrast even without a learned map.
  const fine = crisp.map((v, i) => 0.27 * v + 0.73 * luma[i])
  const texture = blur(luma.map((v, i) => Math.abs(v - loose[i])), 4)
  const weight = texture.map((v, i) => (0.7 + 7 * v) ** 3 *
    (1 + 1.2 * focus[i] + 0.65 * contour[i] + 2 * wanted[i]) *
    (change ? 0.5 + Math.min(1.4, 4 * change[i]) : 1))
  const { occupied, marks } = highlights(drawing, active, seconds * 0.22)
  function finish(light: boolean, allowance: number) {
    const sign = light ? 1 : -1
    const relief = fine.map((v, i) => sign * (v - 0.75 * loose[i] - 0.25 * around[i]))
    const mask = Uint8Array.from(relief, (v, i) => Number(!occupied[i] && v > (light ? 0.12 : 0.085)))
    const ranked = []
    for (const line of limbs(mask, depthOf(mask), 7)) {
      const { points, radii } = even(line, 3)
      if (points.length < 2) continue
      let value = 0
      const pressure: number[] = []
      const path: Point[] = points.map(([x, y], j) => {
        const i = Math.round(y) * cols + Math.round(x)
        const missing = sign * (fine[i] - Math.exp(-extinction * sandAt[i]))
        // Smoothing can take a bend just outside the original mask.
        if (active(i)) value += weight[i] * Math.max(0, relief[i] + Math.max(0, missing)) ** 1.5
        const flow = light ? 0.135 + missing : 0.6 * (depth(fine[i]) - sandAt[i])
        pressure.push(active(i) ? clamp(flow) : 0)
        const taper = j === 0 || j === points.length - 1 ? 0.6 : 1
        const radius = Math.max(2.2, Math.min(10, radii![j] * (light ? 1.84 : 2.5)))
        return [2 * x + 1, 2 * y + 1, taper * radius / 5]
      })
      if (!value || !pressure.some(p => p > 0.06)) continue
      const stroke = artist(light ? 'carve' : 'pour', path, 5, { pressure, speed: 1.85 })
      const cost = costOf(stroke)
      ranked.push({ stroke, cost, rate: value / (cost * points.length ** 0.36) })
    }
    const kept: Stroke[] = []
    for (const { stroke, cost } of ranked.sort((a, b) => b.rate - a.rate)) {
      if (cost > allowance) continue
      allowance -= cost
      kept.push(stroke)
    }
    const lines = order(kept)
    apply(light ? lines : outlines(lines))
  }
  finish(false, seconds * (carried ? 0.42 : 0.44))
  finish(true, seconds * (carried ? 0.14 : 0.15))
  apply(order(marks))
}

import { bladeSwath } from '../engine/blade.ts'
import { artist } from './artist.ts'
import { width, height, type Point, type Stroke } from '../sand/sand.ts'

const tau = Math.PI * 2
export type Opening = { x: number; y: number; reach: (angle: number) => number; radius: number }

function radial(values: Float64Array, angle: number) {
  const n = values.length
  const position = angle * n / tau
  const base = Math.floor(position)
  const k = (base % n + n) % n
  return values[k] + (position - base) * (values[(k + 1) % n] - values[k])
}

// Follow the outer edge of a connected pool of light. Holes in it can
// later become features of the subject. Reject open skies, thin bands and
// isolated highlights, which are better carved individually.
export function findOpening(tone: Float32Array, cols: number, rows: number): Opening | undefined {
  return findOpenings(tone, cols, rows, 0.085)[0]
}

// Keep nearby pools independent, even if one appears much earlier in a
// row scan. The largest carries the first sweep. Small lights are taps.
export function findOpenings(tone: Float32Array, cols: number, rows: number, minimum = 0.012) {
  const n = cols * rows
  const pools: (Opening & { share: number })[] = []
  const bright = Uint8Array.from(tone, t => Number(t > 0.63))
  const cells = new Int32Array(n)
  for (let i = 0; i < n; i++) {
    if (!bright[i]) continue
    cells[0] = i
    bright[i] = 0
    let size = 1, edge = 0
    let left = cols, right = 0, top = rows, bottom = 0
    for (let j = 0; j < size; j++) {
      const k = cells[j], x = k % cols, y = Math.floor(k / cols)
      if (!x || !y || x === cols - 1 || y === rows - 1) edge++
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      for (const to of [x ? k - 1 : -1, x < cols - 1 ? k + 1 : -1, k - cols, k + cols]) {
        if (bright[to]) {
          cells[size++] = to
          bright[to] = 0
        }
      }
    }
    const share = size / n
    if (share < minimum || edge > (cols + rows) * 0.035) continue
    if (size < 0.38 * (right - left) * (bottom - top)) continue
    const x = (left + right + 1) * 0.5, y = (top + bottom + 1) * 0.5
    const bins = 80
    let rays = new Float64Array(bins)
    for (let j = 0; j < size; j++) {
      const dx = cells[j] % cols + 0.5 - x, dy = Math.floor(cells[j] / cols) + 0.5 - y
      const k = (bins + Math.round(bins * Math.atan2(dy, dx) / tau)) % bins
      rays[k] = Math.max(rays[k], Math.hypot(dx, dy))
    }
    // Smooth over the width of the moving palm. A face or branch
    // interrupting the rim must not cause a sudden dart across it.
    if (rays.filter(d => !d).length > bins / 6) continue
    rays = rays.map((r, k) => {
      if (r) return r
      let l = 1, h = 1
      while (!rays[(k - l + bins) % bins]) l++
      while (!rays[(k + h) % bins]) h++
      return (h * rays[(k - l + bins) % bins] + l * rays[(k + h) % bins]) / (l + h)
    })
    // A narrow branch can cross the opening and split off a patch
    // of sky. Only bridge a dip between longer rays. An independent
    // highlight outside the pool needs a separate stroke.
    const scale = width / cols
    rays = rays.map((r, k) => {
      const angle = k * tau / bins, dx = Math.cos(angle), dy = Math.sin(angle)
      const sample = (d: number) => {
        const a = Math.floor(x + d * dx), b = Math.floor(y + d * dy)
        return a < 0 || a >= cols || b < 0 || b >= rows ? undefined : tone[b * cols + a]
      }
      const shoulder = Math.min(rays[(k + bins - 4) % bins], rays[(k + 4) % bins])
      if (shoulder > r + 16 / scale) {
        let d = r + 1
        while (d < r + 34 / scale && (sample(d) ?? 1) <= 0.63) d++
        if (d < r + 34 / scale) {
          while (d < shoulder * 1.2 && (sample(d) ?? 0) > 0.63) d++
          if ((sample(d) ?? 1) <= 0.63) r = d
        }
      }
      // Allow the last handful to land before it hits the rail.
      const stop = Math.min((dx > 0 ? cols - x : x) / Math.abs(dx), (dy > 0 ? rows - y : y) / Math.abs(dy))
      return Math.min(r, stop - 20 / scale)
    })
    for (let j = 0; j < 6; j++) {
      rays = rays.map((r, k) => (rays[(k + bins - 1) % bins] + 2 * r + rays[(k + 1) % bins]) / 4)
    }
    const radius = Math.min(...rays)
    if (radius < rows * (share < 0.085 ? 0.062 : 0.115) || Math.max(...rays) > radius * 2.7) continue
    // A bright shape against an almost equally light wash doesn't
    // warrant drawing a dark boundary round it.
    let outside = 0
    for (const [k, r] of rays.entries()) {
      const angle = k * tau / bins
      const probe = r + Math.max(2, 20 / scale)
      const a = Math.floor(x + probe * Math.cos(angle)), b = Math.floor(y + probe * Math.sin(angle))
      if (a >= 0 && a < cols && b >= 0 && b < rows && tone[b * cols + a] < 0.48) outside++
    }
    if (outside < 0.48 * bins) continue
    pools.push({
      x: x * scale, y: y * scale, radius: radius * scale, share,
      reach: angle => scale * radial(rays, angle),
    })
  }
  return pools.sort((a, b) => b.share - a.share)
}

// A large island surrounded by light can be left standing in the
// original ground. Measure a smooth envelope over the outermost parts
// of its shadow. Small, scattered deposits are better made afterwards.
export function islandOf({ x, y, reach }: Opening, dark: Uint8Array, cols: number) {
  const bins = 96, scale = width / cols
  let radii = new Float64Array(bins), mass = 0
  for (let i = 0; i < dark.length; i++) {
    if (!dark[i]) continue
    const u = (i % cols + 0.5) * scale - x, v = (Math.floor(i / cols) + 0.5) * scale - y
    const d = Math.hypot(u, v), angle = Math.atan2(v, u)
    if (d > reach(angle) - 32) continue
    const j = (bins + Math.round(angle * bins / tau)) % bins
    radii[j] = Math.max(radii[j], d)
    mass += scale * scale
  }
  if (mass < width * height * 0.027 || radii.filter(d => d > 42).length < bins * 0.7) return
  const cover = radii.reduce((a, r) => a + Math.PI * r * r / bins, 0)
  if (mass < cover * 0.42) return
  // Broaden a tip by the length of the blade face, so a fast turn
  // will not cut the tip off before the stylus gets there.
  radii = radii.map((r, k) => {
    for (let i = -4; i <= 4; i++) r = Math.max(r, radii[(bins + k + i) % bins] - 3 * i * i)
    return r
  })
  for (let j = 0; j < 9; j++)
    radii = radii.map((r, k) => (radii[(k + bins - 1) % bins] + 2 * r + radii[(k + 1) % bins]) / 4)
  return (angle: number) => Math.min(radial(radii, angle) + 18, reach(angle) - 24)
}

// Press outwards from the middle and roll onto the edge for the last
// orbit. Overlap successive turns so the blade carries each bank again
// before it can leave a second ring. No template is stamped on the bed.
export function openLight({ x, y, radius, reach }: Opening, keep?: (angle: number) => number): Stroke {
  const blade = Math.min(115, radius * 0.48), skew = 0.48
  const half = bladeSwath(blade, skew)
  const outer = Math.max(...Array.from({ length: 80 }, (_, i) => reach(i * tau / 80)))
  const gap = Math.max(...Array.from({ length: 80 }, (_, i) => {
    const t = i * tau / 80
    return reach(t) - (keep ? keep(t) + half : 0)
  }))
  // Wind up around the point of contact. A constant radial speed leaves
  // a crescent of grains behind the back corner on the first turn.
  const turns = Math.max(0.8, (gap - half) / (1.16 * half)) + (keep ? 1.1 : 0.3)
  const n = Math.ceil(tau * (turns + 1.28) * outer / 9)
  const points: Point[] = Array.from({ length: n + 1 }, (_, i) => {
    const turn = (turns + 1.28) * i / n
    const angle = (turn - turns) * tau - 1.1
    if (keep) {
      const from = keep(angle), to = reach(angle)
      const pad = Math.min(half, (to - from) / 2)
      const u = Math.max(0, Math.min(1, (turn - 1.1) / (turns - 1.1)))
      const distance = from + pad + u * (to - from - 2 * pad)
      return [x + distance * Math.cos(angle), y + distance * Math.sin(angle), pad / half]
    }
    const u = Math.min(1, turn / turns)
    const distance = u ** 1.22 * (reach(angle) - half)
    return [x + distance * Math.cos(angle), y + distance * Math.sin(angle), Math.min(1, 0.75 + 2 * u)]
  })
  const pressure = radius < 160 ? [1, 1] : [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.98, 0.86, 0.94, 0.78, 0.95, 0.88, 0.96, 0.74, 0.44]
  // A tight bend around a tip can make a blade following the path
  // tangent slice into the island. Instead, roll steadily about the
  // centre. Angle keyframes, like pressure, are spaced by arc length.
  const axis = keep ? points.map((_, i) => ((turns + 1.28) * i / n - turns) * tau - 1.1 + Math.PI - skew) : []
  const measure = () => {
    const along = new Float64Array(points.length)
    for (let i = 1; i < points.length; i++)
      along[i] = along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1])
    return along
  }
  const orbit = measure()[n]
  let middle = Infinity
  if (!keep) {
    // A thin edge that turns on the spot drags the grains at its inner end
    // backwards, so the first orbit leaves a handful in the middle. Ease off
    // the rim, square up behind it and push it across to the other side.
    const [ex, ey] = points[n], [px, py] = points[n - 1]
    const pace = Math.hypot(ex - px, ey - py), far = Math.hypot(ex - x, ey - y)
    const bx = ex + (ex - px) / pace * far * 0.55, by = ey + (ey - py) / pace * far * 0.55
    const steps = Math.ceil(1.4 * far / 9)
    for (let i = 1; i <= steps; i++) {
      const u = i / steps, v = 1 - u
      points.push([v * v * ex + 2 * u * v * bx + u * u * x, v * v * ey + 2 * u * v * by + u * u * y, 1 - 0.2 * Math.min(1, 2 * u)])
    }
    middle = measure()[n + steps]
    const angle = Math.atan2(y - by, x - bx)
    const stop = Math.sqrt(Math.max(0, reach(angle) ** 2 - (0.8 * blade) ** 2)) - 8
    for (let d = 9; d < stop; d += 9) points.push([x + d * Math.cos(angle), y + d * Math.sin(angle), 0.8])
    for (const [i, [a, b]] of points.entries()) {
      const [c, d] = points[Math.max(0, i - 1)], [e, f] = points[i ? i : 1]
      const square = Math.max(0, Math.min(1, (i - n) / (0.6 * steps)))
      const next = Math.atan2(i ? b - d : f - b, i ? a - c : e - a) + Math.PI / 2 - skew * (1 - square)
      axis.push(i ? next + tau * Math.round((axis[i - 1] - next) / tau) : next)
    }
  }
  const along = measure(), whole = along.at(-1)!
  const keys = Math.ceil(whole / 16)
  let i = 1
  const angle = Array.from({ length: keys + 1 }, (_, k) => {
    const d = whole * k / keys
    while (i < points.length - 1 && along[i] < d) i++
    return axis[i - 1] + (axis[i] - axis[i - 1]) * (d - along[i - 1]) / Math.max(1e-6, along[i] - along[i - 1])
  })
  if (keep) return artist('gather', points, blade, { angle, pressure, speed: 1.34 })
  const firm = angle.map((_, k) => {
    const d = whole * k / keys, at = d / orbit * (pressure.length - 1), j = Math.floor(at)
    if (d >= orbit) return Math.max(0.03, Math.min(1, 2.5 - (middle - d) / (0.3 * blade)))
    return pressure[j] + (pressure[j + 1] - pressure[j]) * (at - j)
  })
  return artist('gather', points, blade, { angle, pressure: firm, speed: 1.34 })
}

type Field = (x: number, y: number) => number
const pitch = height / 7, diffuser = 153

// Seven alternating throws in shallow arcs. The shutter changes the
// dose along the arc and stays closed over a finished part of the bed.
export function veil(flow: (x: number, y: number, row: number) => number): Stroke[] {
  const marks: Stroke[] = []
  for (let j = 0; j < 7; j++) {
    const points: Point[] = [], pressure: number[] = []
    for (let k = 0; k <= 28; k++) {
      const u = j % 2 ? 1 - k / 28 : k / 28
      const x = u * width, y = (j + 0.5) * pitch + 36 * Math.sin(3.4 * u + 0.73 * j)
      points.push([x, y])
      pressure.push(flow(x, y, j))
    }
    const from = pressure.findIndex(v => v > 0.025), to = pressure.findLastIndex(v => v > 0.025)
    if (from >= 0 && to > from) marks.push(artist('dust', points.slice(from, to + 1), diffuser, {
      pressure: pressure.slice(from, to + 1), speed: 1.9,
    }))
  }
  return marks
}

// The photo planner has a target optical depth at every sample. Use
// the lower quartile under the diffuser so it can pass near a highlight
// without burying it. Leave room for both the rolled bank and fine detail.
export function photoGround(opening: Opening, target: Float32Array, cols: number) {
  const rows = target.length / cols, scale = width / cols
  return veil((x, y) => {
    const dx = x - opening.x, dy = y - opening.y
    if (Math.hypot(dx, dy) < opening.reach(Math.atan2(dy, dx)) - 60) return 0.009
    const depth: number[] = []
    for (let b = -90; b <= 90; b += 30) {
      const row = Math.max(0, Math.min(rows - 1, Math.floor((y + b) / scale)))
      for (let a = -90; a <= 90; a += 30) {
        const col = Math.max(0, Math.min(cols - 1, Math.floor((x + a) / scale)))
        depth.push(target[row * cols + col])
      }
    }
    depth.sort((a, b) => a - b)
    return 0.011 + Math.min(0.55, 0.35 * depth[12] * pitch / (4.2 * diffuser))
  })
}

// Leave enough in the middle to form the subject and a thinner layer
// around it. A sweep rolls that layer out to form the dark rim.
export function layGround(opening: Opening, tone: Field, keep?: (angle: number) => number, sand?: Field) {
  return veil((x, y) => {
    const dx = x - opening.x, dy = y - opening.y
    const angle = Math.atan2(dy, dx), distance = Math.hypot(dx, dy)
    const d = distance / opening.reach(angle)
    const under = keep ? Math.max(0, Math.min(1, (keep(angle) + 42 - distance) / 110)) : 0
    const shade = Math.max(0, Math.min(1, 1 - tone(x, y)))
    const flow = 0.062 + 0.46 * under + Math.min(1, d * d) * (0.06 + 0.17 * shade)
    if (!sand) return flow
    return d < 0.9 ? 0 : Math.max(0, flow - sand(x, y) * pitch / (4.2 * diffuser))
  })
}

// On a textured ground, graze the outside of the bank in two opposite
// directions. A flat graphic with a precise edge needs only the opening.
export function skimBank(opening: Opening, tone: Field): Stroke[] {
  const { x, y, radius, reach } = opening
  if (radius < 180) return []
  const marks: Stroke[] = []
  function skim(from: number, to: number, size: number, pressure: number[]) {
    const points: Point[] = []
    let lo = 1, hi = 0
    for (let k = 0; k <= 140; k++) {
      const t = k / 140, angle = from + (to - from) * t
      const d = reach(angle) + 22 + size * 0.36 * Math.sin(t * 6.1)
      const a = x + Math.cos(angle) * d, b = y + Math.sin(angle) * d
      if (a < 2 || a >= width - 2 || b < 2 || b >= height - 2) break
      const sample = reach(angle) + 28
      const sx = x + sample * Math.cos(angle), sy = y + sample * Math.sin(angle)
      if (sx >= 0 && sx < width && sy >= 0 && sy < height) {
        const value = tone(sx, sy)
        lo = Math.min(lo, value)
        hi = Math.max(hi, value)
      }
      points.push([a, b, 0.23 + 0.77 * Math.sin(t * Math.PI)])
    }
    if (hi - lo > 0.14 && points.length > 55)
      marks.push(artist('gather', points, size, { pressure, skew: 0.45, speed: 1.5 }))
  }
  skim(-0.08, -1.86, 78, [0.01, 0.54, 0.3, 0.52, 0.6, 0.08])
  skim(2.28, 4.95, 54, [0.01, 0.46, 0.55, 0.2, 0.08])
  return marks
}

// Close a wide opening with a brush that turns back in on itself.
// Carry the previous rim through the glass that needs shadow again.
export function closeLight(from: Opening, to: Opening) {
  const reach = Math.max(...Array.from({ length: 40 }, (_, i) => from.reach(tau * i / 40) - to.reach(tau * i / 40)))
  const turns = 1.3 + Math.max(0, reach) / 150
  const steps = Math.ceil(90 * turns), points: Point[] = []
  for (let k = 0; k <= steps; k++) {
    const angle = -0.7 - turns * tau * k / steps
    const t = Math.max(0, Math.min(1, (turns * k / steps - 0.5) / (turns - 1)))
    const r = (1 - t) * from.reach(angle) + t * to.reach(angle)
    points.push([from.x + t * (to.x - from.x) + r * Math.cos(angle),
      from.y + t * (to.y - from.y) + r * Math.sin(angle)])
  }
  return artist('smudge', points, 128, { pressure: [0.2, 1, 1, 1, 1, 0.7], speed: 1.5 })
}

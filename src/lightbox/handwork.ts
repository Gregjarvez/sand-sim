import { tones } from './tone.ts'
import { gestures } from './gesture.ts'
import { applyContact, type grains } from './grains.ts'
import { artist } from './artist.ts'
import { traceContours } from './contours.ts'
import { height, width, type Point, type Stroke } from './sand.ts'
import type { Guidance } from './photo.ts'
import type { Region } from '../studio/contract.ts'
import { emphasis } from '../studio/direction.ts'

// Draw a picture the way a sand artist does: throw the tone, lay a bed or
// two where something dark will stand, then carve the subject out of it.
// The shapes are what the hand leaves standing. They are never filled in.

const cols = width / 2, rows = height / 2, count = cols * rows
const far = 1e9

// Squared Euclidean distance to the nearest zero of the mask (Felzenszwalb).
// The rim of the tray counts as inside, so a mark can run off the glass.
const f = new Float64Array(Math.max(cols, rows)), z = new Float64Array(f.length + 1), v = new Int32Array(f.length)
function pass(data: Float64Array, start: number, stride: number, n: number) {
  let k = 0
  for (let q = 0; q < n; q++) f[q] = data[start + q * stride]
  v[0] = 0
  z[0] = -far
  z[1] = far
  for (let q = 1; q < n; q++) {
    let s
    do {
      const p = v[k]
      s = (f[q] + q * q - f[p] - p * p) / (2 * q - 2 * p)
    } while (s <= z[k] && --k > -1)
    k++
    v[k] = q
    z[k] = s
    z[k + 1] = far
  }
  k = 0
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++
    data[start + q * stride] = (q - v[k]) ** 2 + f[v[k]]
  }
}
export function depthOf(mask: Uint8Array) {
  const d = Float64Array.from(mask, m => m ? 1e7 : 0)
  for (let x = 0; x < cols; x++) pass(d, x, cols, rows)
  for (let y = 0; y < rows; y++) pass(d, y * cols, 1, cols)
  return Float32Array.from(d, Math.sqrt)
}

export function blur(src: Float32Array, radius: number, times = 2) {
  let a = src
  for (let t = 0; t < times; t++) {
    const b = new Float32Array(count), c = new Float32Array(count)
    for (let y = 0; y < rows; y++) {
      let sum = 0
      const at = (x: number) => a[y * cols + Math.max(0, Math.min(cols - 1, x))]
      for (let x = -radius; x <= radius; x++) sum += at(x)
      for (let x = 0; x < cols; x++) {
        b[y * cols + x] = sum / (2 * radius + 1)
        sum += at(x + radius + 1) - at(x - radius)
      }
    }
    for (let x = 0; x < cols; x++) {
      let sum = 0
      const at = (y: number) => b[Math.max(0, Math.min(rows - 1, y)) * cols + x]
      for (let y = -radius; y <= radius; y++) sum += at(y)
      for (let y = 0; y < rows; y++) {
        c[y * cols + x] = sum / (2 * radius + 1)
        sum += at(y + radius + 1) - at(y - radius)
      }
    }
    a = c
  }
  return a
}

// Marching squares. Lines end at the rim of the tray or close on themselves.
type Ring = { points: [number, number][]; closed: boolean; shell: number; radii?: number[] }
function isolines(field: Float32Array, level: number, shell: number): Ring[] {
  // Each crossing sits on a grid edge: 2k to the right of node k, 2k+1 below it.
  const links = new Map<number, number[]>()
  const join = (a: number, b: number) => {
    for (const [p, q] of [[a, b], [b, a]]) {
      const list = links.get(p)
      if (list) list.push(q)
      else links.set(p, [q])
    }
  }
  for (let y = 0; y < rows - 1; y++) for (let x = 0; x < cols - 1; x++) {
    const k = y * cols + x
    const a = field[k] >= level, b = field[k + 1] >= level, c = field[k + cols + 1] >= level, d = field[k + cols] >= level
    if (a === b && b === c && c === d) continue
    const top = 2 * k, right = 2 * (k + 1) + 1, bottom = 2 * (k + cols), left = 2 * k + 1
    const cut: number[] = []
    if (a !== b) cut.push(top)
    if (b !== c) cut.push(right)
    if (c !== d) cut.push(bottom)
    if (d !== a) cut.push(left)
    if (cut.length === 2) join(cut[0], cut[1])
    else if (a) {
      join(top, right)
      join(bottom, left)
    } else {
      join(top, left)
      join(right, bottom)
    }
  }
  const place = (e: number): [number, number] => {
    const k = e >> 1, x = k % cols, y = Math.floor(k / cols)
    const n = e & 1 ? k + cols : k + 1
    const u = (level - field[k]) / (field[n] - field[k])
    return e & 1 ? [x, y + u] : [x + u, y]
  }
  const rings: Ring[] = []
  const used = new Set<number>()
  function follow(start: number) {
    const points = [start]
    used.add(start)
    for (let at = start; ;) {
      const next = links.get(at)!.find(e => !used.has(e))
      if (next === undefined) return points
      used.add(next)
      points.push(next)
      at = next
    }
  }
  for (const [e, n] of links) if (n.length === 1 && !used.has(e)) rings.push({ points: follow(e).map(place), closed: false, shell })
  for (const e of links.keys()) if (!used.has(e)) rings.push({ points: follow(e).map(place), closed: true, shell })
  return rings
}

// Shapes up to this half-width take one stroke along their middle.
const limb = 8
// Wider ones get an edge, then turns that open up as the hand works in.
// Depth below the edge and half-width of each turn, in samples.
const shells: { depth: number; radius: number }[] = []
for (let depth = 0, radius = 2.6; depth < 400; radius = Math.min(26, radius * 1.9)) {
  depth += radius * (shells.length ? 0.72 : 0.92)
  shells.push({ depth, radius })
  depth += radius * 0.72
}

// The side of the hand gathers up the loose bed, from the edge of a shape
// out to the open ground.
const brushes = [{ depth: 5, radius: 5.5 }, { depth: 17, radius: 13 }, { depth: 43, radius: 27 }, ...Array.from({ length: 10 }, (_, i) => ({ depth: 82 + 44 * i, radius: 32 }))]

// Thin a shape to its middle line (Zhang and Suen).
function thin(mask: Uint8Array) {
  const s = Uint8Array.from(mask)
  for (let i = 0; i < cols; i++) s[i] = s[count - 1 - i] = 0
  for (let y = 0; y < rows; y++) s[y * cols] = s[(y + 1) * cols - 1] = 0
  const ring = [-cols, 1 - cols, 1, cols + 1, cols, cols - 1, -1, -cols - 1]
  let live: number[] = []
  for (let i = 0; i < count; i++) if (s[i]) live.push(i)
  for (let changed = true; changed;) {
    changed = false
    for (const phase of [0, 1]) {
      const gone: number[] = []
      for (const i of live) {
        let n = 0, turns = 0
        for (let k = 0; k < 8; k++) {
          const p = s[i + ring[k]]
          n += p
          if (!p && s[i + ring[(k + 1) % 8]]) turns++
        }
        if (n < 2 || n > 6 || turns !== 1) continue
        const [up, , right, , down, , back] = ring.map(k => s[i + k])
        if (phase ? up * right * back || up * down * back : up * right * down || right * down * back) continue
        gone.push(i)
      }
      for (const i of gone) s[i] = 0
      if (gone.length) {
        changed = true
        live = live.filter(i => s[i])
      }
    }
  }
  return live
}

// Follow the middle lines, going straight on wherever limbs meet.
function limbs(mask: Uint8Array, depth: Float32Array, widest: number): Ring[] {
  const line = thin(mask)
  const left = new Set(line)
  const around = [-cols, 1 - cols, 1, cols + 1, cols, cols - 1, -1, -cols - 1]
  const ends = line.filter(i => around.filter(k => left.has(i + k)).length === 1)
  const out: Ring[] = []
  function walk(start: number, dx = 0, dy = 0) {
    const path: number[] = []
    for (let at = start; ;) {
      let best = -9, next = -1
      for (const k of around) {
        const n = at + k
        if (!left.has(n)) continue
        const u = (n % cols) - (at % cols), v = Math.floor(n / cols) - Math.floor(at / cols)
        const score = (u * dx + v * dy) / Math.hypot(u, v)
        if (score > best) {
          best = score
          next = n
        }
      }
      if (next < 0) return path
      left.delete(next)
      // Remember the heading over a few samples, not one diagonal step.
      dx = 0.7 * dx + 0.3 * ((next % cols) - (at % cols))
      dy = 0.7 * dy + 0.3 * (Math.floor(next / cols) - Math.floor(at / cols))
      path.push(next)
      at = next
    }
  }
  for (const start of [...ends, ...line]) {
    if (!left.delete(start)) continue
    const ahead = walk(start)
    const back = ends.includes(start) ? [] : walk(start)
    const path = [...back.reverse(), start, ...ahead]
    const points = path.map(i => [i % cols, Math.floor(i / cols)] as [number, number])
    const radii = path.map(i => Math.min(widest, depth[i] + 0.5))
    const top = Math.max(...radii)
    // A spur into the corner of a wider limb adds nothing to its outline.
    if (path.length < top * 0.9 && path.length > 1 && out.length) continue
    out.push({ points, closed: false, shell: 0, radii })
  }
  return out
}

type Path = { points: [number, number, number][]; length: number }
const span = (p: ArrayLike<number>, q: ArrayLike<number>) => Math.hypot(p[0] - q[0], p[1] - q[1])
const lengthOf = (points: [number, number, ...unknown[]][]) =>
  points.reduce((sum, p, i) => sum + (i ? span(points[i - 1] as number[], p as number[]) : 0), 0)

// Draw a shape as a hand would: along its edge, then inwards in one
// unbroken movement, lifting only where the sand has nowhere to go.
export function wind(mask: Uint8Array, shortest: number, turns = shells): Path[] {
  const slimmest = limb
  const depth = depthOf(mask)
  // Split broad bodies from the limbs that leave them.
  const core = depthOf(Uint8Array.from(depth, d => Number(d <= slimmest)))
  const body = Uint8Array.from(mask, (m, i) => Number(m && core[i] <= slimmest + 1.5))
  const rings: Ring[] = []
  if (body.some(Boolean)) {
    const inner = depthOf(body)
    const field = blur(inner, 1, 1)
    const deepest = field.reduce((a, b) => Math.max(a, b), 0)
    let last = 0
    for (const [k, { depth: level }] of turns.entries()) {
      if (level > deepest) break
      rings.push(...isolines(field, level, k))
      last = k
    }
    // Close the seam down the middle that the turns leave open.
    const seam = new Uint8Array(count)
    for (let k = 0; k <= last; k++) {
      const { depth: from, radius } = turns[k], next = turns[k + 1]
      const beyond = Uint8Array.from(inner, (d, i) => Number(body[i] && d > from + radius * 0.8))
      // Only pockets too shallow to hold the next turn.
      const deep = flood(beyond, i => inner[i] >= next.depth)
      for (let i = 0; i < count; i++) if (beyond[i] && !deep[i]) seam[i] = 1
    }
    const inside = depthOf(seam)
    rings.push(...limbs(seam, inside.map(d => d + 1.5), 26).map(r => ({ ...r, shell: 1 })))
  }
  const slim = tidy(Uint8Array.from(mask, (m, i) => Number(m && !body[i])), 6)
  rings.push(...limbs(slim, depth, slimmest + 1))
  const left = new Set(rings.map(ring => even(ring)))
  const paths: Path[] = []
  const clear = (p: number[], q: number[]) => {
    const n = Math.ceil(span(p, q))
    for (let i = 1; i < n; i++) {
      const x = Math.round(p[0] + (q[0] - p[0]) * i / n), y = Math.round(p[1] + (q[1] - p[1]) * i / n)
      if (!mask[y * cols + x]) return false
    }
    return true
  }
  const outer = [...left].sort((a, b) => a.shell - b.shell || b.points.length - a.points.length)
  for (const first of outer) {
    if (!left.has(first)) continue
    const points: [number, number, number][] = []
    let ring: Ring | undefined = first, entry = 0, back = false
    while (ring) {
      left.delete(ring)
      let turn = ring.points
      if (ring.closed) turn = [...turn.slice(entry), ...turn.slice(0, entry + 1)]
      else if (back) turn = turn.slice().reverse()
      const radii = ring.radii
      const r = radii ? Math.max(...radii) : turns[ring.shell].radius
      const width = radii && back ? radii.slice().reverse() : radii
      for (const [i, [x, y]] of turn.entries()) points.push([x, y, width ? width[i] : r])
      const end = points.at(-1)!
      let best = Infinity, next: Ring | undefined
      for (const other of left) {
        const room = 1.8 * (r + (other.radii ? Math.max(...other.radii) : turns[other.shell].radius)) + 4
        const step = other.closed ? 1 : other.points.length - 1
        for (let i = 0; i < other.points.length; i += Math.max(1, step)) {
          const d = span(end, other.points[i]) + 3 * Math.abs(other.shell - ring.shell)
          if (d < best && d < room && clear(end, other.points[i])) {
            best = d
            next = other
            entry = other.closed ? i : 0
            back = !other.closed && i > 0
          }
        }
      }
      ring = next
    }
    const length = lengthOf(points)
    if (length >= shortest) paths.push({ points, length })
  }
  return paths
}

// Space a traced line evenly and take out the staircase of the grid.
function even(ring: Ring): Ring {
  const { closed, radii } = ring
  const n = ring.points.length
  let out = ring.points.map(([x, y], i) => [x, y, radii?.[i] ?? 0])
  if (n > 4) for (let t = 0; t < (radii ? 8 : 6 + 6 * ring.shell); t++) out = out.map((p, i) => {
    if (!closed && (!i || i === n - 1)) return p
    const a = out[(i + n - 1) % n], b = out[(i + 1) % n]
    return p.map((v, k) => (a[k] + 2 * v + b[k]) / 4)
  })
  const kept = [out[0]]
  for (const p of out) if (span(kept.at(-1)!, p) >= 2.4) kept.push(p)
  return { ...ring, points: kept.map(([x, y]) => [x, y]), radii: radii && kept.map(p => p[2]) }
}

// The parts of a line that pass the test, bridging short gaps, smoothed.
function pieces(line: [number, number][], test: (p: [number, number]) => boolean) {
  const out: [number, number][][] = []
  let run: [number, number][] = [], gap = 0
  const close = () => {
    run.splice(run.length - gap)
    if (run.length > 24) out.push(even({ points: run, closed: false, shell: 0 }).points)
    run = []
    gap = 0
  }
  for (const p of line) {
    const good = test(p)
    if (!good && !run.length) continue
    run.push(p)
    gap = good ? 0 : gap + 1
    if (gap > 10) close()
  }
  close()
  return out
}

// Every sample connected to one that passes the test.
function flood(mask: Uint8Array, test: (i: number) => boolean) {
  const out = new Uint8Array(count)
  const queue: number[] = []
  for (let i = 0; i < count; i++) if (mask[i] && test(i)) {
    out[i] = 1
    queue.push(i)
  }
  for (const k of queue) {
    const x = k % cols
    for (const n of [x ? k - 1 : -1, x < cols - 1 ? k + 1 : -1, k - cols, k + cols])
      if (n >= 0 && n < count && mask[n] && !out[n]) {
        out[n] = 1
        queue.push(n)
      }
  }
  return out
}

// Keep whole shapes only. Specks would cost a tap each and read as noise.
function tidy(mask: Uint8Array, least: number, worth?: Float32Array) {
  const seen = new Uint8Array(count), out = new Uint8Array(count)
  for (let s = 0; s < count; s++) {
    if (!mask[s] || seen[s]) continue
    const queue = [s]
    seen[s] = 1
    let value = 0
    for (let j = 0; j < queue.length; j++) {
      const k = queue[j], x = k % cols
      value += worth ? worth[k] : 1
      for (const n of [x ? k - 1 : -1, x < cols - 1 ? k + 1 : -1, k - cols, k + cols])
        if (n >= 0 && n < count && mask[n] && !seen[n]) {
          seen[n] = 1
          queue.push(n)
        }
    }
    if (value >= least) for (const k of queue) out[k] = 1
  }
  return out
}

// seconds is how long the scene may take to draw, tool changes included.
// The hand never moves faster to fit it. Less time means fewer marks.
// What is left for the hand once the tools have been changed.
const hands = 0.7

export type HandOptions = {
  contrast: number
  seconds: number
  // Where the director wants the detail, and marks drawn last.
  regions?: Region[]
  marks?: Stroke[]
  // Strokes played on the tray before this scene.
  previous?: Stroke[]
  // A planned entrance already decided which parts should stay.
  preserve?: boolean
  // Start on clean glass.
  clear?: boolean
}

// Grains per pixel of glass for each tone of the drawing, clear to black.
type Bed = ReturnType<typeof grains>
const depths = [0, 0.32, 0.85, 1.75, 3.6]

export function handwork(pixels: Uint8ClampedArray, options: HandOptions, guidance: Guidance | undefined, bed: Bed) {
  return drawHand(prepareHand(pixels, options, guidance), options, bed)
}

// Only the residual strokes depend on the entrance. Share the expensive
// tone and contour analysis across alternate routes into the same scene.
export function prepareHand(pixels: Uint8ClampedArray, options: HandOptions, guidance?: Guidance) {
  const { luma } = tones(pixels, cols, rows)
  const focus = guidance?.focus ?? new Float32Array(count).fill(0.5)
  const contour = guidance?.contour ?? new Float32Array(count)
  // Where the director asks the eye to go.
  const wanted = new Float32Array(count)
  for (const region of options.regions ?? []) for (let i = 0; i < count; i++)
    wanted[i] = Math.max(wanted[i], 0.6 * emphasis((i % cols + 0.5) * 2, (Math.floor(i / cols) + 0.5) * 2, region))
  // Simplify the setting and keep the drawing for the subject.
  const crisp = blur(luma, 1, 1), loose = blur(luma, 4)
  const around = blur(luma, 16)
  // A dark shape alone on a light ground carries the picture too, even
  // where the subject map looks past it: a tree, a lamp, a distant roof.
  const attention = blur(Float32Array.from(focus, (v, i) =>
    Math.max(v, 0.75 * contour[i], Math.min(0.7, 3.2 * (around[i] - crisp[i]) - 0.2), wanted[i])), 2)
  const soft = crisp.map((v, i) => {
    const a = Math.min(1, 1.6 * attention[i])
    return a * v + (1 - a) * loose[i]
  })
  const [low, high] = split(crisp)
  // Leaves, railings and twigs crowd into one dark mass with light between.
  const field = blur(luma, 24)
  const leafy = blur(Float32Array.from(luma, (v, i) => Number(v < low || field[i] - v > 0.16)), 6)
  for (let i = 0; i < count; i++) if (leafy[i] > 0.14 && leafy[i] < 0.75) soft[i] = crisp[i]
  const tone = soft.map((v, i) => {
    const t = v + (v - around[i]) * (0.3 + 0.4 * focus[i])
    const light = t < low ? 0.32 * Math.max(0, t) / low : t < high ? 0.32 + 0.36 * (t - low) / (high - low)
      : 0.68 + 0.32 * Math.min(1, (t - high) / Math.max(0.05, 0.6 * (1 - high)))
    return 0.5 + (light - 0.5) * options.contrast / 1.1
  })
  const cuts = [0.78, 0.58, 0.36, 0.2]
  const level = Uint8Array.from(tone, t => cuts.filter(c => t < c).length)
  // The tone of the open ground. Read it beside the shapes and not through
  // them, so no halo has to be cleaned off a figure.
  const open = Float32Array.from(level, l => Number(l < 3))
  const tint = blur(Float32Array.from(tone, (t, i) => open[i] * Math.max(0, Math.min(0.8, 1.7 * (0.8 - t)))), 12)
  const cover = blur(open, 12)
  const haze = tint.map((v, i) => cover[i] > 0.04 ? v / cover[i] : 0.3)
  const film = Float32Array.from(level, (l, i) => l < 3 ? Math.max(depths[l], 0.8 * haze[i]) : depths[l])
  const loosely = (test: (i: number) => boolean, radius: number) =>
    Uint8Array.from(blur(Float32Array.from(level, (_, i) => Number(test(i))), radius), v => Number(v > 0.5))
  const beds = [
    { mask: loosely(i => level[i] >= 3 || leafy[i] > 0.2, 2), depth: 2, margin: 20, least: 45, share: 0.18 },
    { mask: loosely(i => level[i] >= 4, 3), depth: 3.3, margin: 8, least: 90, share: 0.08 },
  ]
  const importance = (least: number) => Float32Array.from(attention, v => (0.4 + 2.4 * v) / least)
  const lines = guidance && traceContours(guidance, luma, 1, 0.6)
  const dense = blur(Float32Array.from(level, l => depths[l]), 4, 1)
  const dark = tidy(Uint8Array.from(level, l => Number(l >= 3)), 1, importance(30))
  const ring = isolines(blur(depthOf(Uint8Array.from(dark, v => 1 - v)), 1, 1), 3.6, 0)
  return { attention, contour, focus, level, haze, film, beds, importance, lines, dense, ring }
}

export function drawHand(drawing: ReturnType<typeof prepareHand>, options: HandOptions, bed: Bed) {
  const { attention, contour, focus, level, haze, film, beds, importance, lines, dense, ring } = drawing
  const strokes: Stroke[] = []
  const sandAt = new Float32Array(count)
  function measure() {
    sandAt.fill(0)
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++)
      sandAt[(y >> 1) * cols + (x >> 1)] += bed.coverage[y * width + x] / 1024
    sandAt.set(blur(sandAt, 1, 1))
  }
  function apply(batch: Stroke[]) {
    play(batch)
    strokes.push(...batch)
    measure()
  }
  const play = (batch: Stroke[]) => {
    const samples = gestures(batch).samples
    for (let i = 0; i < samples.length; i++) applyContact(bed, samples[i], samples[i - 1] ?? samples[i])
  }
  if (options.previous?.length) play(options.previous)
  const everywhere = () => sweeps(new Uint8Array(count).fill(1), 34)
  measure()
  if (options.clear) apply(everywhere())
  let carried = sandAt.reduce((sum, v) => sum + Number(v > 1), 0) > count / 100
  const shape = (path: Path): Pick<Stroke, 'points' | 'radius'> => {
    const radius = Math.max(...path.points.map(p => p[2])) * 2
    return { radius, points: path.points.map(([x, y, r]) => [(x + 0.5) * 2, (y + 0.5) * 2, r * 2 / radius]) }
  }
  const cellOf = (x: number, y: number) =>
    Math.min(rows - 1, Math.max(0, Math.floor(y / 2))) * cols + Math.min(cols - 1, Math.max(0, Math.floor(x / 2)))
  // Spend the hand's time where it changes the picture most. What one
  // stage leaves over goes to the next.
  let time = 0, allowance = 0
  function choose(list: Stroke[], share: number, need: (i: number) => number) {
    allowance += share * seconds
    const ranked = list.map(stroke => {
      let value = 0
      for (const [j, [x, y, w = 1]] of stroke.points.entries()) {
        const i = cellOf(x, y), d = j ? span(stroke.points[j - 1] as number[], [x, y]) : stroke.radius * w
        value += d * stroke.radius * w * Math.min(1.5, Math.max(0, need(i))) * (0.6 + 3 * attention[i])
      }
      const cost = 0.3 + gestures([stroke]).samples.at(-1)!.t
      return { stroke, cost, rate: value / cost }
    }).sort((p, q) => q.rate - p.rate)
    const kept: Stroke[] = []
    for (const { stroke, cost, rate } of ranked) {
      if (rate < 80 || time + cost > allowance) continue
      time += cost
      kept.push(stroke)
    }
    return kept
  }
  // Brush sand away with the side of the hand and leave a film of it. Each
  // grain is brushed about six times as the hand goes over it.
  const brush = (stroke: Stroke): Stroke => {
    let left = 0, there = 0
    for (const [x, y] of stroke.points) {
      const i = cellOf(x, y)
      left += Math.min(film[i], 1)
      there += Math.max(0.1, sandAt[i])
    }
    return { ...stroke, pressure: Math.max(0.12, Math.min(1, 1 - Math.min(1, left / there) ** (1 / 5.5))) }
  }
  // 0. Where the last picture no longer belongs, wipe the whole patch away
  // in one movement instead of rubbing out its outline.
  if (carried) {
    const stale = Uint8Array.from(level, (l, i) => Number(sandAt[i] > (l <= 2 ? Math.max(1.35, depths[l] + 0.7) : l === 3 ? 2.9 : 99)))
    const stuck = depthOf(stale), alone = depthOf(Uint8Array.from(level, l => Number(l < 3)))
    const seed = depthOf(Uint8Array.from(stale, (s, i) => Number(!s || stuck[i] <= 5.5 && alone[i] <= 9)))
    const near = depthOf(tidy(Uint8Array.from(stale, (s, i) => Number(!(s && seed[i] < 9))), 0))
    const old = sandAt.reduce((sum, v) => sum + Number(v > 1.35), 0)
    const lost = stale.reduce((sum, v) => sum + v, 0)
    // A new place starts on clean glass.
    if (!options.preserve && lost > 0.5 * old) {
      apply(everywhere())
      carried = false
    } else apply(order(sweeps(tidy(Uint8Array.from(near, d => Number(d < 7)), 260)).map(brush)))
  }
  // A bare tray has everything still to draw.
  const seconds = options.seconds * hands * (carried ? 1 : 1.6)
  // 1. Throw the open tone in broad handfuls.
  apply(throws(haze, sandAt))
  time = gestures(strokes).samples.at(-1)?.t ?? 0
  allowance = Math.min(time, 0.3 * seconds)
  // 2. Lay a bed wherever something dark will stand, well past its outline,
  // so nothing can be recognised in it yet. A second handful goes over the
  // deepest shadows.
  for (const { mask, depth, margin, least, share } of beds) {
    // Judge a shape by the sand inside it and not by the edge a finger has
    // run along, nor by thin spots, which are part of the look.
    const inside = blur(Float32Array.from(mask, (m, i) => m * sandAt[i]), 5), part = blur(Float32Array.from(mask), 5)
    const short = (i: number) => inside[i] < 0.5 * depth * part[i]
    // Read whole shapes. One that was only grazed is left standing, but a
    // figure that has changed is laid and carved afresh.
    const missing = blur(Float32Array.from(mask, (m, i) => Number(m && short(i))), 8), whole = blur(Float32Array.from(mask), 8)
    const todo = tidy(Uint8Array.from(mask, (m, i) => Number(m && missing[i] > (attention[i] > 0.4 ? 0.25 : 0.5) * whole[i])), 1, importance(least))
    if (!todo.some(Boolean)) continue
    // What already stands in the picture keeps its detail.
    const done = depthOf(Uint8Array.from(mask, (m, i) => Number(!(carried && m && !todo[i]))))
    const near = depthOf(Uint8Array.from(todo, v => 1 - v))
    const patch = Uint8Array.from(blur(Float32Array.from(near, (d, i) => Number(d < margin && done[i] > 4)), 7), v => Number(v > 0.45))
    apply(order(choose(hatch(patch, 24, 23, 0, carried ? 30 : cols, 1400).map((points): Stroke => {
      const need = points.map(([x, y]) => Math.max(0, depth - sandAt[cellOf(x, y)]))
      return { action: 'pour', grip: 'throw', tool: 'finger', radius: 48, speed: 1.9, points,
        pressure: Math.max(0.1, Math.min(1, need.reduce((sum, v) => sum + v, 0) / points.length / 6.2)) }
    }), share, i => depth - sandAt[i])))
  }
  // 3. Carve. One finger goes round each shape and frees its edge. Then the
  // side of the hand gathers the bed up behind it, leaving a film of sand,
  // until the picture is what was left standing.
  const over = () => {
    const spill = blur(sandAt, 2, 1)
    return (i: number) => spill[i] - film[i]
  }
  const laid = over()
  const edges = ring.flatMap(({ points, closed }) => pieces(closed ? [...points, points[0]] : points, ([x, y]) => {
    const i = Math.round(y) * cols + Math.round(x)
    return laid(i) > 0.4 && attention[i] > 0.25
  }))
  apply(order(choose(edges.map(points => artist('carve', points.map(([x, y]) => [2 * x + 1, 2 * y + 1]), 7, { speed: 1.5, pressure: 1 })),
    0.14, () => 1.5)))
  for (const [share, least] of [[0.3, 50], [0.06, 30]]) {
    const extra = over()
    const loose = blur(Float32Array.from(level, (l, i) => Number(l <= 2 && extra(i) > (l === 2 ? 0.8 : 0.5))), 4)
    const spare = Uint8Array.from(level, (l, i) => Number(l <= 2 && loose[i] > 0.2))
    // A sliver beside an edge that is already clean is not worth a gesture.
    const room = depthOf(spare)
    const mask = tidy(flood(spare, i => room[i] > (carried ? 6 : 3.5)), 1, importance(least))
    apply(order(choose(wind(mask, 4, brushes).map(path => brush({ action: 'lift', tool: 'finger', speed: 1.7, ...shape(path) })),
      share, i => extra(i) * 1.4)))
  }
  // 4. With the finger still down, cut the lights into the dark shapes.
  const runs = (list: Stroke[], test: (i: number) => boolean) => list.flatMap(({ points }) => {
    const out: Stroke[] = []
    let run: Point[] = []
    const close = () => {
      const ring = even({ points: run.map(([x, y]) => [x, y]), closed: false, shell: 0 })
      if (lengthOf(ring.points) > 26) out.push({ tool: 'finger', radius: 3,
        points: ring.points.map(([x, y], i, all) => [x, y, i && i < all.length - 1 ? 1 : 0.6]) })
      run = []
    }
    for (const p of points) {
      if (test(cellOf(p[0], p[1]))) run.push(p)
      else if (run.length) close()
    }
    if (run.length) close()
    return out
  })
  if (lines) apply(order(choose(runs(lines.light, i => dense[i] > 1.6 && contour[i] > 0.2)
    .map(line => artist('carve', line.points, 3.4, { speed: 1.4, pressure: 1 })), 0.1, i => 4 * contour[i] * (0.3 + focus[i]))))
  // 5. Pinch in the few dark lines too thin to leave standing.
  if (lines) {
    const ink = runs(lines.dark, i => sandAt[i] < 0.8 && level[i] >= 2 && contour[i] > 0.3 && focus[i] > 0.35)
    apply(order(choose(ink.map(line => ({ ...line, action: 'pour', grip: 'stream', pressure: 0.75, speed: 1.4 })),
      0.06, i => 4 * contour[i] * focus[i])))
  }
  if (options.marks?.length) apply(options.marks.map(mark => ({ ...mark, material: undefined })))
  return { strokes }
}

// Clear a patch with the side of the hand.
const sweeps = (mask: Uint8Array, radius = 19) => hatch(mask, radius, radius * 1.36, 1.2 * radius + 14)
  .map((points): Stroke => ({ action: 'lift', tool: 'finger', radius: radius * 2, pressure: 1, speed: 1.6, points }))

// Cover each patch back and forth without lifting.
function hatch(mask: Uint8Array, radius: number, gap: number, least: number, bridge = 30, reach = Infinity): Point[][] {
  const out: Point[][] = []
  const todo = tidy(mask, 1)
  for (let s = 0; s < count; s++) {
    if (!todo[s]) continue
    const patch = flood(todo, i => i === s)
    let left = cols, top = rows, right = 0, bottom = 0
    for (let i = 0; i < count; i++) if (patch[i]) {
      todo[i] = 0
      const x = i % cols, y = Math.floor(i / cols)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    const tall = bottom - top > right - left
    const across = tall ? right - left : bottom - top, along = tall ? [top, bottom] : [left, right]
    const passes = Math.max(1, Math.ceil((across - gap / 2) / gap))
    // Carry on from the row before where the two overlap. Where the patch
    // forks, lift and lay the other branch on its own.
    type Branch = { points: Point[]; from: number; to: number; row: number; spent: number }
    const branches: Branch[] = []
    for (let p = 0; p < passes; p++) {
      const line = (tall ? left : top) + across * (p + 0.5) / passes
      const runs: [number, number][] = []
      for (let a = along[0]; a <= along[1]; a++) {
        let hit = false
        for (let b = -8; b <= 8 && !hit; b += 4) {
          const c = Math.max(0, Math.min((tall ? cols : rows) - 1, Math.round(line + b)))
          hit = !!patch[tall ? a * cols + c : c * cols + a]
        }
        if (!hit) continue
        const run = runs.at(-1)
        if (run && a - run[1] <= bridge) run[1] = a
        else runs.push([a, a])
      }
      for (const [from, to] of runs) {
        const inset = Math.min(radius * 0.6, (to - from) / 2)
        const ends = [from + inset, (from + to) / 2, to - inset]
        let branch = branches.findLast(b => b.row === p - 1 && b.from <= to && b.to >= from)
        // One handful only goes so far.
        if (!branch || branch.spent > reach) branches.push(branch = { points: [], from, to, row: p, spent: 0 })
        const last = branch.points.at(-1)?.[tall ? 1 : 0] ?? 0
        if (branch.points.length && Math.abs(last / 2 - ends[2]) < Math.abs(last / 2 - ends[0])) ends.reverse()
        Object.assign(branch, { from, to, row: p, spent: branch.spent + to - from })
        for (const a of ends) branch.points.push(tall ? [2 * line, 2 * a] : [2 * a, 2 * line])
      }
    }
    // A finger tidies a small patch better than the side of a hand.
    if (Math.max(across, along[1] - along[0]) < least) continue
    out.push(...branches.map(b => b.points))
  }
  return out
}

// Long throws across the tray. The pressure along each one follows the
// tone below it, and a throw ends where the picture stays clear.
function throws(haze: Float32Array, sandAt: Float32Array): Stroke[] {
  const out: Stroke[] = []
  const radius = 84, gap = 80, step = 34
  // The arm swings from the shoulder, so every row shares one shallow arc.
  const arc = (x: number) => 30 * Math.sin(Math.PI * x / width) - 22 * x / width
  for (let row = 0, y = gap / 3; y < height + gap / 2; y += gap, row++) {
    const samples: number[] = []
    for (let x = step / 2; x < width; x += step) {
      let need = 0
      for (const b of [-20, -10, 0, 10, 20])
        need += Math.max(0, haze[Math.max(0, Math.min(rows - 1, Math.round((y + arc(x)) / 2 + b))) * cols + (x >> 1)]
          - sandAt[Math.max(0, Math.min(rows - 1, Math.round((y + arc(x)) / 2 + b))) * cols + (x >> 1)])
      samples.push(need / 5)
    }
    for (let from = 0; from < samples.length; from++) {
      if (samples[from] < 0.12) continue
      let to = from
      // Carry on over a small clear gap with the hand nearly closed.
      while (to < samples.length && (samples[to] >= 0.12 || samples[to + 1] >= 0.12)) to++
      if (to - from > 2) {
        const points: Point[] = []
        for (let j = from; j < to; j++) points.push([j * step + step / 2, y + arc(j * step)])
        if (from === 0) points[0][0] = 0
        if (to === samples.length) points.at(-1)![0] = width
        const pressure = samples.slice(from, to).map(s => Math.min(1, s * 0.31))
        if (row % 2) {
          points.reverse()
          pressure.reverse()
        }
        out.push({ ...artist('dust', points, radius, { pressure, speed: 1.9 }), grip: 'throw' })
      }
      from = to
    }
  }
  return out
}

// Two thresholds that best separate the picture into dark, middle and light.
export function split(luma: Float32Array): [number, number] {
  const bins = 64, h = new Float64Array(bins)
  for (const l of luma) h[Math.min(bins - 1, Math.floor(l * bins))]++
  const n = new Float64Array(bins + 1), m = new Float64Array(bins + 1)
  for (let i = 0; i < bins; i++) {
    n[i + 1] = n[i] + h[i]
    m[i + 1] = m[i] + h[i] * (i + 0.5)
  }
  const part = (a: number, b: number) => n[b] > n[a] ? (m[b] - m[a]) ** 2 / (n[b] - n[a]) : 0
  let best = -1, low = 0, high = 0
  for (let a = 2; a < bins - 3; a++) for (let b = a + 3; b < bins - 1; b++) {
    const score = part(0, a) + part(a, b) + part(b, bins)
    if (score > best) {
      best = score
      low = a / bins
      high = b / bins
    }
  }
  return [low, high]
}

// Visit marks nearest first, entering each from its closer end.
function order(left: Stroke[]) {
  const out: Stroke[] = []
  let [x, y] = [0, 0]
  while (left.length) {
    let best = Infinity, index = 0, back = false
    for (const [j, s] of left.entries()) for (const side of [0, 1]) {
      const [u, w] = s.points[side ? s.points.length - 1 : 0]
      const cost = Math.hypot(u - x, w - y) - s.radius * 3
      if (cost < best) {
        best = cost
        index = j
        back = !!side
      }
    }
    const s = left.splice(index, 1)[0]
    if (back) s.points.reverse()
    out.push(s)
    ;[x, y] = s.points.at(-1)!
  }
  return out
}

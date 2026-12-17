import { bladeEdge, bladeFor, wedge } from '../engine/blade.ts'
import { components } from './shapeField.ts'
import { artist } from '../drawing/artist.ts'
import type { Opening } from '../drawing/opening.ts'
import { height, width, type Stroke } from '../sand/sand.ts'

// Look for whole handfuls that can travel together. The finer edge work
// is planned on the measured bed after these movements.
const pitch = 20, across = Math.ceil(width / pitch), down = Math.ceil(height / pitch)
type Tile = { x: number; y: number; loose: number; missing: number; kept: number }
type Patch = { x: number; y: number; mass: number; cells: Tile[] }
const onGlass = ([x, y]: [number, number]) => x >= 0 && x <= width && y >= 0 && y <= height
function patches(tiles: Tile[], kind: 'loose' | 'missing') {
  const live = Uint8Array.from(tiles, t => Number(t[kind] > 0.24))
  const out: Patch[] = []
  for (let i = 0; i < live.length; i++) {
    if (!live[i]) continue
    const queue = [i], cells: Tile[] = []
    live[i] = 0
    let x = 0, y = 0, mass = 0
    for (let j = 0; j < queue.length; j++) {
      const k = queue[j], cell = tiles[k], w = cell[kind]
      x += cell.x * w
      y += cell.y * w
      mass += w
      cells.push(cell)
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (k % across + dx < 0 || k % across + dx >= across) continue
        const next = k + dy * across + dx
        if (live[next]) {
          queue.push(next)
          live[next] = 0
        }
      }
    }
    if (mass > 5) out.push({ x: x / mass, y: y / mass, mass, cells })
  }
  return out.sort((a, b) => b.mass - a.mass)
}

// Project the patch onto the face of the blade. Leave room for the two
// rounded ends and for the short roll beyond the lip when the arm stops.
function route(source: Patch, to: Patch | { x: number; y: number }, keep: Tile[], continuous: (x: number, y: number) => boolean) {
  const dx = to.x - source.x, dy = to.y - source.y
  const distance = Math.hypot(dx, dy)
  if (distance < 54) return
  const u = dx / distance, v = dy / distance
  const along = (p: Tile) => (p.x - source.x) * u + (p.y - source.y) * v
  const side = (p: Tile) => (p.y - source.y) * u - (p.x - source.x) * v
  let left = Infinity, right = -Infinity, back = Infinity, front = -Infinity
  for (const cell of source.cells) {
    left = Math.min(left, side(cell))
    right = Math.max(right, side(cell))
    back = Math.min(back, along(cell))
    front = Math.max(front, along(cell))
  }
  if (distance < front - pitch) return
  // A long shadow growing out of the other end of a shared shape
  // needs sand all the way along it. Roll the leading bank through the
  // joint, easing off to leave a layer instead of a pile at the centre.
  if ('cells' in to) {
    const depth = to.cells.map(along)
    const near = Math.min(...depth), far = Math.max(...depth)
    const variance = to.cells.reduce((sum, p) => sum + p.missing * side(p) ** 2, 0) / to.mass
    // Equal second moment to a rectangular band of this half-width.
    const half = Math.sqrt(3 * variance + pitch ** 2 / 4)
    const radius = bladeFor(half + 10)
    const pad = bladeEdge(radius)
    const start = back - pad - 12, stop = far - pad
    const point = (t: number): [number, number] => [source.x + t * u, source.y + t * v]
    const clear = () => {
      if (!onGlass(point(start)) || !onGlass(point(stop))) return false
      for (const cell of keep) {
        const t = along(cell)
        if (t < start - pad || t > stop + pad || Math.abs(side(cell)) > radius + pitch) continue
        if (t < front - 2 * pitch || t > near + 2 * pitch) return false
      }
      // An unrelated figure in the way must never become a bridge.
      for (let t = 0; t < distance; t += pitch / 2) {
        const [x, y] = point(t)
        for (const s of [-0.5 * half, 0, 0.5 * half]) if (!continuous(x - s * v, y + s * u)) return false
      }
      return true
    }
    if (half > 26 && radius < 123 && far - near > 4 * half && front - back > 4 * half &&
        Math.max(Math.abs(left), Math.abs(right)) < radius * 1.5 && clear()) {
      const pressure = Array.from({ length: 41 }, (_, i) => {
        const t = start + i * (stop - start) / 40
        const f = (t - front) / (stop - front)
        return f < 0 ? Math.min(1, 0.46 - 6 * f) : 0.46 - 0.08 * f - 0.1 * f ** 3
      })
      return [artist('gather', [point(start), point(stop)], radius, { pressure, speed: 1.65 })]
    }
  }
  const run = right - left + 2 * pitch
  const strokes = Math.ceil(run / 126)
  const step = run / strokes
  const radius = Math.min(90, bladeFor(step / 2 + 16))
  const pad = bladeEdge(radius)
  // Put the middle of the load on the target, not the face behind it.
  const load = source.mass * pitch ** 2 / run
  const start = back - pad - pitch, stop = distance - pad - wedge(load) / 3 - 0.055 * radius
  if (strokes > 6 || stop <= start) return
  // Reject a route if even a corner of the moving blade would graze a
  // part of the old drawing that belongs in the new one.
  for (const cell of keep) {
    const t = along(cell), s = side(cell)
    const gap = Math.max(0, left - pitch - s, s - right - pitch)
    if (Math.hypot(gap, Math.max(0, start - t, t - stop)) < pad + pitch) return
  }
  // Cover a tall shape in overlapping passes, keeping the real
  // blade's width. The next stroke catches the spill from the last.
  const marks: Stroke[] = []
  for (let i = 0; i < strokes; i++) {
    const centre = left - pitch + (i + 0.5) * step
    const point = (t: number): [number, number] =>
      [source.x + u * t - v * centre, source.y + v * t + u * centre]
    const from = point(start), end = point(stop)
    if (!onGlass(from) || !onGlass(end)) return
    marks.push(artist('gather', [from, end], radius, { pressure: 1, speed: 1.38 }))
  }
  if ('cells' in to) {
    // Turn across the end of the push and spread the ridge back into
    // a working bed. Its width comes from the new shadow.
    const span = to.cells.map(side), depth = to.cells.map(along)
    const r = Math.min(58, (Math.max(...depth) - Math.min(...depth) + pitch) * 0.36)
    const a = Math.max(left, Math.min(...span)), b = Math.min(right, Math.max(...span))
    const line = (s: number): [number, number] => [to.x - v * s, to.y + u * s]
    if (b - a > 2 * r && onGlass(line(a)) && onGlass(line(b)) && !keep.some(cell =>
      Math.hypot(along(cell) - distance, Math.max(0, a - side(cell), side(cell) - b)) < r * 2 + pitch))
      marks.push(artist('smudge', [line(a), line(b)], r, { pressure: 0.76, speed: 1.05 }))
  } else {
    // A parked bank should read as a loose shadow at the edge, even
    // when several passes were needed to transport the whole patch.
    const edge = (s: number): [number, number] => [to.x - v * s, to.y + u * s]
    if (onGlass(edge(left)) && onGlass(edge(right)) &&
        !keep.some(cell => Math.hypot(along(cell) - distance, Math.max(0, left - side(cell), side(cell) - right)) < 80))
      marks.push(artist('smudge', [edge(left), edge(right)], 40, { pressure: 0.68, speed: 1.22 }))
  }
  return marks
}

function grid() {
  return Array.from({ length: across * down }, (_, k): Tile => ({
    x: pitch * (k % across + 0.5), y: pitch * (Math.floor(k / across) + 0.5), loose: 0, missing: 0, kept: 0,
  }))
}

// A whole figure can disappear from one half of a pool while its
// neighbour remains. Start at the curved bank and look backwards for
// clear runs. A station on the bank gives us both a landing position
// and a blade angle. A narrow blade can pass beside a branch or a face.
function rollBank(source: Patch, pool: Opening, air: Float32Array, rim: Uint8Array, cols: number, supply?: Float32Array) {
  const scale = width / cols
  const kind = supply ? 'missing' : 'loose'
  const point = (a: number) => [pool.x + pool.reach(a) * Math.cos(a), pool.y + pool.reach(a) * Math.sin(a)]
  const runs = []
  for (let j = 0; j < 80; j++) {
    const angle = j * Math.PI / 40
    const [x, y] = point(angle), [ax, ay] = point(angle - 0.12), [bx, by] = point(angle + 0.12)
    const normal = Math.atan2(ax - bx, by - ay)
    const u = Math.cos(normal), v = Math.sin(normal)
    const depth = (p: Tile) => (x - p.x) * u + (y - p.y) * v
    const side = (p: Tile) => Math.abs((y - p.y) * u - (x - p.x) * v)
    const path = (d: number, s = 0): [number, number] => [x - u * d - v * s, y - v * d + u * s]
    for (const radius of [110, 74, 44]) {
      const pad = bladeEdge(radius), half = radius - pad
      const lane = source.cells.filter(p => side(p) <= half - 4 && depth(p) > 0)
      if (!lane.length) continue
      const far = Math.max(...lane.map(depth)) + pad + pitch
      const end = pad + 0.06 * radius
      let start = end
      for (let d = end; d <= far; d += 8) {
        let clear = true
        for (let k = -6; k <= 6; k++) {
          const [a, b] = path(d, k * half / 6)
          const i = Math.floor(b / scale) * cols + Math.floor(a / scale)
          if (a < 0 || a >= width || b < 0 || b >= height || air[i] * scale < pad + 3 || (d > 48 && rim[i])) {
            clear = false
            break
          }
        }
        if (!clear) break
        start = d
      }
      const caught = lane.filter(p => depth(p) < start - 0.5 * pad)
      if (!caught.length || start - end < 32) continue
      const cost = start - end + 160
      if (!supply) {
        runs.push({ caught, cost, stroke: artist('gather', [path(start), path(end)], radius, { pressure: 1, speed: 1.48 }) })
        continue
      }
      // Skim the front of the bank, carry the load over the clear
      // glass and gradually let it go over the length of the shadow.
      const skim = 0.42 * radius, begin = -skim
      const from = path(begin)
      const near = Math.min(...caught.map(depth)) - pad
      const last = Math.max(...caught.map(depth)) - pad
      if (near < 2 * skim || last - near < 60 || !onGlass(from)) continue
      // The drawn rim can be patchy. Sample the leading face before
      // committing to a reach that would return empty.
      let available = 0
      for (let k = -6; k <= 6; k++) for (let m = -2; m <= 2; m++) {
        const [a, b] = path(skim * m / 3, k * half / 6)
        if (a >= 0 && a < width && b >= 0 && b < height)
          available += Math.min(4, supply[Math.floor(b / scale) * cols + Math.floor(a / scale)])
      }
      if (available < 0.4 * 65) continue
      const pressure = Array.from({ length: 41 }, (_, i) => {
        const d = begin + i * (last - begin) / 40
        if (d < skim) return 0.26 + 0.18 * (d - begin) / (skim - begin)
        if (d < near) return 1
        return 0.6 - 0.34 * (d - near) / (last - near)
      })
      runs.push({ caught, cost, stroke: artist('gather', [from, path(last)], radius, { pressure, speed: 1.35 }) })
    }
  }
  const marks: Stroke[] = []
  const moved = new Set<Tile>()
  while (marks.length < 5) {
    let best = 0, pick
    for (const run of runs) {
      const mass = run.caught.reduce((sum, p) => sum + (moved.has(p) ? 0 : p[kind]), 0)
      if (mass > (supply ? 24 : 4) && mass / run.cost > best) {
        best = mass / run.cost
        pick = run
      }
    }
    if (!pick) break
    for (const p of pick.caught) moved.add(p)
    marks.push(pick.stroke)
  }
  return marks
}

type TransferMap = {
  sand: Float32Array
  film: Float32Array
  cols: number
  pools: Opening[]
  rim: Uint8Array
  active: (i: number) => boolean
  changed?: Uint8Array
  // Distance to the new silhouette, then just to the parts already drawn.
  clear: Float32Array
  held?: Float32Array
}

export function transfers({ sand, film, cols, pools, rim, active, changed, clear, held }: TransferMap): Stroke[] {
  const scale = width / cols
  const tiles = grid()
  const weight = (scale / pitch) ** 2
  for (let i = 0; i < sand.length; i++) {
    const x = Math.floor(i % cols * scale / pitch), y = Math.floor(Math.floor(i / cols) * scale / pitch)
    const t = tiles[y * across + x]
    if (rim[i] || film[i] > 1 || !active(i)) {
      if (sand[i] > 0.6) t.kept += weight
      else if (!rim[i] && active(i) && (!changed || changed[i])) t.missing += weight * (film[i] - sand[i])
    } else if (sand[i] > film[i] + 0.6) t.loose += weight * Math.min(sand[i] - film[i], 5)
  }
  const keep = tiles.filter(t => t.kept > 0.045)
  const targets = patches(tiles, 'missing')
  const continuous = (x: number, y: number) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false
    const i = Math.floor(y / scale) * cols + Math.floor(x / scale)
    return active(i) && !rim[i] && (film[i] > 1 || sand[i] > 0.6)
  }
  const marks: Stroke[] = []
  const poolAt = ({ x, y }: Patch) => pools.find(p => Math.hypot(x - p.x, y - p.y) < p.reach(Math.atan2(y - p.y, x - p.x)))
  for (const source of patches(tiles, 'loose').slice(0, 5)) {
    const distance = (p: {x: number; y: number}) => Math.hypot(p.x - source.x, p.y - source.y)
    const cost = (p: Patch) => distance(p) + 180 * Math.abs(Math.log(source.mass / p.mass))
    // Try a similar-sized shadow first. If no shadow is available, park
    // the sand just inside the frame where another stroke can reach it.
    const edge = 28
    const sides = [{ x: edge, y: source.y }, { x: width - edge, y: source.y },
      { x: source.x, y: edge }, { x: source.x, y: height - edge }]
    const pool = poolAt(source)
    const destinations = targets.sort((a, b) => cost(a) - cost(b))
    const start = marks.length
    for (const to of pool ? destinations : [...destinations, ...sides.sort((a, b) => distance(a) - distance(b))]) {
      const mark = route(source, to, keep, continuous)
      if (!mark) continue
      marks.push(...mark)
      const at = targets.findIndex(p => p === to)
      if (at >= 0) keep.push(...targets.splice(at, 1)[0].cells)
      break
    }
    if (pool && start === marks.length) marks.push(...rollBank(source, pool, clear, rim, cols))
  }
  if (held) for (const target of targets.filter(p => p.cells.length >= 56).slice(0, 3)) {
    const pool = poolAt(target)
    if (pool) marks.push(...rollBank(target, pool, held, rim, cols, sand))
  }
  return marks
}

// A turning corner can leave a short ridge marooned in the opening.
// Carry it the last few centimetres to a nearby shadow. Test the entire
// blade face as it travels, so a pupil or a fine branch stops the pass.
export function bankSpill(sand: Float32Array, room: Float32Array, cols: number, loose: (i: number) => boolean) {
  const scale = width / cols
  const mask = Uint8Array.from(sand, (v, i) => Number(v > 0.27 && room[i] > 4 && loose(i)))
  const piles = []
  for (const cells of components(mask, cols)) {
    if (cells.length < 10 || cells.length > 1600) continue
    let mass = 0, x = 0, y = 0, depth = 0
    for (const i of cells) {
      const portion = Math.min(5, sand[i])
      x += (i % cols + 0.5) * scale * portion
      y += (Math.floor(i / cols) + 0.5) * scale * portion
      mass += portion
      depth = Math.max(depth, room[i])
    }
    if (mass < 28 || depth < 6) continue
    piles.push({ x: x / mass, y: y / mass, cells, score: Math.sqrt(mass) * depth })
  }
  const marks: Stroke[] = []
  for (const { x, y, cells } of piles.sort((a, b) => b.score - a.score).slice(0, 14)) {
    let best = Infinity, pick: Stroke | undefined
    for (let j = 0; j < 40; j++) {
      const angle = Math.PI * j / 20, u = Math.cos(angle), v = Math.sin(angle)
      let left = 0, right = 0, back = 0, front = 0
      for (const k of cells) {
        const dx = (k % cols + 0.5) * scale - x, dy = (Math.floor(k / cols) + 0.5) * scale - y
        const t = dx * u + dy * v, s = dy * u - dx * v
        left = Math.min(left, s)
        right = Math.max(right, s)
        back = Math.min(back, t)
        front = Math.max(front, t)
      }
      const centre = (left + right) / 2
      const radius = bladeFor((right - left) / 2 + 8)
      if (radius > 102) continue
      const pad = bladeEdge(radius)
      const point = (t: number, side = 0): [number, number] =>
        [x + t * u - (centre + side) * v, y + t * v + (centre + side) * u]
      const start = back - pad - 4
      let end = start, gap = Infinity
      for (let t = start; t < 168; t += 2) {
        let near = Infinity, far = 0
        for (let m = -5; m <= 5; m++) {
          const [a, b] = point(t, m * (radius - pad) / 5)
          const d = a < 0 || a >= width || b < 0 || b >= height ? 0
            : room[Math.floor(b / scale) * cols + Math.floor(a / scale)] * scale
          near = Math.min(near, d)
          far = Math.max(far, d)
        }
        if (near < pad + 1) {
          gap = far - near
          break
        }
        end = t
      }
      const cost = end - start + 2.8 * gap
      if (end + pad > front - 2 && gap < 5 + 0.68 * radius && cost < best) {
        best = cost
        pick = artist('gather', [point(start), point(end + 2)], radius, { pressure: 1, speed: 1.6 })
      }
    }
    if (pick) marks.push(pick)
    if (marks.length === 7) break
  }
  return marks
}

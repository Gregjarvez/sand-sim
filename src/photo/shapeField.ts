import { height, width } from '../sand/sand.ts'

// The gesture planner measures pictures on a half-resolution grid.
// Paths stay in these coordinates until the planner chooses a tool.
export const cols = width / 2, rows = height / 2, count = cols * rows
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
export type Ring = { points: [number, number][]; closed: boolean; radii?: number[] }
export function isolines(field: Float32Array, level: number): Ring[] {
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
  for (const [e, n] of links) if (n.length === 1 && !used.has(e)) rings.push({ points: follow(e).map(place), closed: false })
  for (const e of links.keys()) if (!used.has(e)) rings.push({ points: follow(e).map(place), closed: true })
  return rings
}

// Thin a shape to its middle line (Zhang and Suen).
function thin(mask: Uint8Array) {
  const s = Uint8Array.from(mask)
  for (let i = 0; i < cols; i++) s[i] = s[count - 1 - i] = 0
  for (let y = 0; y < rows; y++) s[y * cols] = s[(y + 1) * cols - 1] = 0
  const ring = [-cols, 1 - cols, 1, cols + 1, cols, cols - 1, -1, -cols - 1]
  // Only the receding boundary can change. Scanning the entire open
  // sky on every peel would dominate the cost of a sparse drawing.
  const queued = new Uint8Array(count)
  let live: number[] = []
  for (let i = 0; i < count; i++) if (s[i] && ring.some(d => !s[i + d])) {
    queued[i] = 1
    live.push(i)
  }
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
        const up = s[i - cols], right = s[i + 1], down = s[i + cols], back = s[i - 1]
        if (phase ? up * right * back || up * down * back : up * right * down || right * down * back) continue
        gone.push(i)
      }
      for (const i of gone) s[i] = 0
      if (gone.length) {
        changed = true
        live = live.filter(i => s[i])
        for (const i of gone) for (const d of ring) {
          const k = i + d
          if (s[k] && !queued[k]) {
            queued[k] = 1
            live.push(k)
          }
        }
      }
    }
  }
  return live.sort((a, b) => a - b)
}

// Follow the middle lines, going straight on wherever limbs meet.
export function limbs(mask: Uint8Array, depth: Float32Array, widest: number): Ring[] {
  const line = thin(mask)
  const left = new Set(line)
  const around = [-cols, 1 - cols, 1, cols + 1, cols, cols - 1, -1, -cols - 1]
  const ends = new Set(line.filter(i => around.filter(k => left.has(i + k)).length === 1))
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
    const back = ends.has(start) ? [] : walk(start)
    const path = [...back.reverse(), start, ...ahead]
    const points = path.map(i => [i % cols, Math.floor(i / cols)] as [number, number])
    const radii = path.map(i => Math.min(widest, depth[i] + 0.5))
    // A spur into a wider limb adds nothing to its outline. A short
    // isolated path, though, can carry a catchlight or a porthole.
    const top = radii.reduce((a, b) => Math.max(a, b), 0)
    if (path.length < top * 0.9 && path.some(i => around.some(k => mask[i + k] && depth[i + k] > top))) continue
    out.push({ points, closed: false, radii })
  }
  return out
}

export const span = (p: ArrayLike<number>, q: ArrayLike<number>) => Math.hypot(p[0] - q[0], p[1] - q[1])
export const lengthOf = (points: [number, number, ...unknown[]][]) =>
  points.reduce((sum, p, i) => sum + (i ? span(points[i - 1] as number[], p as number[]) : 0), 0)

// Space a traced line evenly and take out the staircase of the grid.
export function even(ring: Ring, passes = ring.radii ? 8 : 6): Ring {
  const { closed, radii } = ring
  const n = ring.points.length
  let out = ring.points.map(([x, y], i) => [x, y, radii?.[i] ?? 0])
  if (n > 4) for (let t = 0; t < passes; t++) out = out.map((p, i) => {
    if (!closed && (!i || i === n - 1)) return p
    const a = out[(i + n - 1) % n], b = out[(i + 1) % n]
    return p.map((v, k) => (a[k] + 2 * v + b[k]) / 4)
  })
  const kept = [out[0]]
  for (const p of out) if (span(kept.at(-1)!, p) >= 2.4) kept.push(p)
  return { ...ring, points: kept.map(([x, y]) => [x, y]), radii: radii && kept.map(p => p[2]) }
}

// The parts of a line that pass the test, bridging short gaps, smoothed.
export function pieces(line: [number, number][], test: (p: [number, number]) => boolean) {
  const out: [number, number][][] = []
  let run: [number, number][] = [], gap = 0
  const close = () => {
    run.splice(run.length - gap)
    if (run.length > 24) out.push(even({ points: run, closed: false }).points)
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
export function flood(mask: Uint8Array, test: (i: number) => boolean) {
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

// Visit a shape as one piece, including the last few pixels of a tip.
export function* components(mask: Uint8Array, cols: number) {
  const seen = new Uint8Array(mask.length)
  for (let s = 0; s < mask.length; s++) {
    if (!mask[s] || seen[s]) continue
    const cells = [s]
    seen[s] = 1
    for (let j = 0; j < cells.length; j++) {
      const k = cells[j], x = k % cols
      for (const i of [x ? k - 1 : -1, x < cols - 1 ? k + 1 : -1, k - cols, k + cols]) {
        if (mask[i] && !seen[i]) {
          seen[i] = 1
          cells.push(i)
        }
      }
    }
    yield cells
  }
}

// Keep whole shapes only. Specks would cost a tap each and read as noise.
export function tidy(mask: Uint8Array, least: number, worth?: Float32Array) {
  const out = new Uint8Array(count)
  for (const cells of components(mask, cols)) {
    const value = worth ? cells.reduce((sum, i) => sum + worth[i], 0) : cells.length
    if (value >= least) for (const i of cells) out[i] = 1
  }
  return out
}

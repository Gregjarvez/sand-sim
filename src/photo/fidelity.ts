import { artist, type ArtistOptions, type TechniqueName } from '../drawing/artist.ts'
import { grains, bareSeed, applyContact } from '../sand/grains.ts'
import { gestures } from '../tools/gesture.ts'
import { width, height, type Stroke, type Point } from '../sand/sand.ts'
import { cols, rows } from './shapeField.ts'
import { capacity } from '../tools/reservoir.ts'
import { schedule, toolFor } from '../tools/changer.ts'
import { pourHeight } from '../tools/throw.ts'

// Trial panes have one quarter the linear resolution. One occupancy bucket
// covers an 8 by 8 patch of the fitted photo and 16 by 16 pixels of glass.
const W = width / 16,
  H = Math.ceil(height / 16),
  N = W * H
type Bed = ReturnType<typeof grains>
type Path = Point[]

const limit = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))
const point = (i: number) => [(i % W) + 0.5, Math.floor(i / W) + 0.5]
const idx = (x: number, y: number) => (x < 0 || x >= W || y < 0 || y >= H ? -1 : Math.floor(x) + W * Math.floor(y))
const line = (n: number, f: (u: number) => Point) => Array.from({ length: n + 1 }, (_, i) => f(i / n))
// Keep tool geometry and pressure in one place. The planner varies the
// path and scale. The regular gesture sampler drives both tray and wrist.
const techniques = {
  pinwheel: ['cast', { speed: 2, pressure: [0.12, 0.45, 0.42, 0.28, 0.05] }],
  fan: ['cast', { speed: 1.95, pressure: [0.17, 0.44, 0.41, 0.35, 0.12] }],
  curtain: ['dust', { speed: 1.55, pressure: [0.38, 0.6, 0.57, 0.45] }],
  crescent: ['curl', { skew: 0.64, speed: 1.35 }],
  gather: ['gather', { lip: false, skew: 0, speed: 1.35, pressure: [0.34, 0.97, 1, 0.99] }],
  peel: ['sweep', { lip: true, speed: 1.6, pressure: [0.69, 0.98, 1, 0.97, 0.6] }],
  lyre: ['comb', { speed: 1.28, pressure: [0.3, 0.99, 1, 0.54] }],
  ripple: ['comb', { speed: 1.4, pressure: [0.3, 0.95, 1, 0.7, 0.3] }],
  twist: ['comb', { speed: 1.2, pressure: [0.9, 1, 0.98], angle: [0, 1.1, 2.5, 3.7] }],
} satisfies Record<string, [TechniqueName, ArtistOptions]>

function scale(s: Stroke, k: number): Stroke {
  return { ...s, radius: s.radius * k, points: s.points.map(([x, y, w = 1]) => [x * k, y * k, w]) }
}
export function fidelityStroke(name: keyof typeof techniques, path: Path, r: number) {
  const [kind, options] = techniques[name]
  const p = path.map(([x, y, w = 1]): Point => [limit(x, 1, W - 1), limit(y, 1, height / 16 - 1), w])
  return scale(artist(kind, p, r, options), 16)
}
// Walk all exposed pixel edges with the foreground consistently on the right.
function rims(mask: Float32Array) {
  const edges = new Map<number, number>(),
    stride = W + 1
  function add(a: number, b: number) {
    edges.set(a, b)
  }
  for (let i = 0; i < N; i++)
    if (mask[i] > 0.46) {
      const a = i + Math.floor(i / W)
      if (!(mask[i - W] > 0.46)) add(a, a + 1)
      if (!(mask[i + 1] > 0.46)) add(a + 1, a + stride + 1)
      if (!(mask[i + W] > 0.46)) add(a + stride + 1, a + stride)
      if (!(mask[i - 1] > 0.46)) add(a + stride, a)
    }
  const paths: Path[] = []
  while (edges.size) {
    const pts: Path = []
    let a = edges.keys().next().value!
    while (edges.has(a)) {
      pts.push([a % stride, Math.floor(a / stride)])
      const b = edges.get(a)!
      edges.delete(a)
      a = b
    }
    if (pts.length < 8) continue
    const get = (i: number) => pts[(i + pts.length) % pts.length]
    paths.push(
      pts.map(
        (_, i) =>
          ([0, 1] as const).map(
            (d) => (get(i - 2)[d] + 2 * get(i - 1)[d] + 3 * get(i)[d] + 2 * get(i + 1)[d] + get(i + 2)[d]) / 9,
          ) as Point,
      ),
    )
  }
  return paths
}
function edgePath(path: Path, start: number, n: number, offset: number): Path {
  const get = (i: number) => path[(start + i + path.length) % path.length]
  return Array.from({ length: n + 1 }, (_, i) => {
    const [x, y] = get(i),
      dx = get(i + 2)[0] - get(i - 2)[0],
      dy = get(i + 2)[1] - get(i - 2)[1]
    const k = offset / Math.max(0.1, Math.hypot(dx, dy))
    return [x + dy * k, y - dx * k]
  })
}
// Follow the midpoint and width of a continuous run through the target.
function ribbon(mask: Float32Array, i: number, vertical: boolean) {
  const step = vertical ? W : 1,
    across = vertical ? 1 : W
  function run(j: number) {
    if (!(mask[j] > 0.36)) return
    let a = j,
      b = j
    while (mask[a - across] > 0.36) a -= across
    while (mask[b + across] > 0.36) b += across
    return [(a + b) / 2, (b - a) / across + 1]
  }
  const start = run(i)!
  function walk(dir: number) {
    let [j, w] = start
    const list = []
    for (let n = 0; n < 40; n++) {
      const k = (vertical ? Math.floor(j) : j % 1 ? j - W / 2 : j) + dir * step
      const pair = run(k)
      if (!pair || pair[1] > 2 * w + 3 || pair[1] * 2 + 3 < w) break
      ;[j, w] = pair
      list.push(pair)
    }
    return list
  }
  const runs = [...walk(-1).reverse(), start, ...walk(1)]
  if (runs.length < 4) return
  const r = limit(Math.max(...runs.map((v) => v[1])) * 0.63, 1.55, 11)
  const points: Path = runs.map(([j, w]) => {
    const [x, y] = point(vertical ? Math.floor(j) : j % 1 ? j - W / 2 : j)
    return [x + (vertical ? j % 1 : 0), y + (!vertical ? j % 1 : 0), limit((w * 0.63) / r, 0.21, 1)]
  })
  return fidelityStroke('curtain', points, r)
}

function field(loads: Uint32Array) {
  return Float32Array.from(loads, (n) => 1 - Math.exp(-n / 11))
}
function overlap(target: Float32Array, ink: Float32Array) {
  let hit = 0,
    union = 0
  for (let i = 0; i < N; i++) {
    hit += Math.min(target[i], ink[i])
    union += Math.max(target[i], ink[i])
  }
  return hit / (union || 1)
}

// Sample the settled glass, including any clear or isolation sweeps. No
// trial can consume real sand or advance the production random stream.
function miniature(source: Bed) {
  const seed = bareSeed()
  if (source.count) {
    // Pool actual occupancy, including layered photos and gaps left by
    // suction. Carry the remainder so a thin veil never rounds away.
    const packed = new Uint32Array(Math.floor(source.count / 16))
    let index = 0, remainder = 0
    for (let i = 0; i < source.loads.length; i++) {
      remainder += source.loads[i]
      while (remainder >= 16) {
        const x = i % (width / 4), y = Math.floor(i / (width / 4))
        packed[index++] = (16 * x + 8) | ((16 * y + 8) << 16)
        remainder -= 16
      }
    }
    seed.packed = packed
  }
  return grains(W * 4, H * 4, seed)
}
function targetField(luma: Float32Array, contrast: number) {
  const target = new Float32Array(N)
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) target[(y >> 3) * W + (x >> 3)] += (1 - luma[y * cols + x]) / 64
  const sorted = target.slice().sort(),
    low = sorted[100],
    high = sorted[N - 101]
  return target.map((v, i) => {
    // Leave a one-cell border for continuous contours and the tool ends.
    if (i < W || i >= N - W || i % W === 0 || i % W === W - 1) return 0
    const tone = high - low < 0.03 ? v : ((v - low) / (high - low) - 0.18) * 1.5
    return limit(0.5 + ((tone - 0.5) * contrast) / 1.1, 0, 1)
  })
}
export function fidelity(luma: Float32Array, source: Bed, seconds: number, contrast: number): Stroke[] {
  const target = targetField(luma, contrast)
  const bed = miniature(source)
  const rounds = limit(Math.round((seconds * 16) / 90), 6, 32)
  let seed = 1
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const rimsList = rims(target),
    marks: Stroke[] = []
  const fg = Array.from(target.keys()).filter((i) => target[i] > 0.36)
  if (!fg.length) return []
  const xs = fg.map((i) => point(i)[0]),
    ys = fg.map((i) => point(i)[1])
  const avg = (a: number[]) => a.reduce((a, b) => a + b, 0) / a.length
  const cx = avg(xs),
    cy = avg(ys),
    rx = (Math.max(...xs) - Math.min(...xs) + 1) / 2,
    ry = (Math.max(...ys) - Math.min(...ys) + 1) / 2
  let previous: string | undefined
  const carried = bed.count > 0
  const play = (b: Bed, s: Stroke) => {
    const samples = gestures([scale(s, 0.25)]).samples
    // A miniature curtain still falls through the diffuser. Scaling its
    // radius must not accidentally select a precision or micro nozzle.
    const attachment = toolFor(s)
    samples.forEach((v, i) => {
      v.attachment = attachment
      applyContact(b, v, samples[i - 1])
    })
  }
  for (let step = 0; step < rounds; step++) {
    const ink = field(bed.loads),
      base = overlap(target, ink),
      trial = grains(W * 4, H * 4, bed.settledSeed())
    const options: { stroke: Stroke; score: number }[] = []
    function test(s?: Stroke) {
      if (!s) return
      const samples = gestures([s]).samples
      const last = samples.at(-1)!
      if ((last.dose ?? 0) > capacity * 0.975 || last.t > 4.2) return
      trial.reset()
      play(trial, s)
      const gain = overlap(target, field(trial.loads)) - base
      if (gain <= 0.0003) return
      const swap = marks.length && last.attachment !== previous
      options.push({ stroke: s, score: gain - (last.t + (swap ? 4 : 0)) * 0.0009 })
    }
    const missing = fg.filter((i) => target[i] - ink[i] > 0.26)
    const pick = (a: number[]) => a[Math.floor(random() * a.length)]
    for (let j = 0; j < (step ? 3 : 6); j++) {
      const i = pick(missing.length ? missing : fg),
        [x, y] = point(i)
      const a = random() * 6.28,
        sign = j % 2 ? 1 : -1
      const r = step ? 3 + random() * 8 : Math.min(rx, ry) * 0.52
      const ox = step ? x : cx,
        oy = step ? y : cy
      test(
        fidelityStroke(
          'pinwheel',
          line(52, (u) => [
            ox + Math.cos(a + u * sign * 6.75) * u * (step ? r : rx * 0.8),
            oy + Math.sin(a + u * sign * 6.75) * u * (step ? r : ry * 0.8),
          ]),
          Math.min(15, r),
        ),
      )
      const angle = step ? a : (rx > ry ? 0 : Math.PI / 2) + (random() - 0.5) * 0.72
      const length = step ? r * 1.45 : Math.max(rx, ry) * 1.04
      test(
        fidelityStroke(
          'fan',
          line(36, (u) => {
            const t = (2 * u - 1) * length,
              v = sign * Math.cos(Math.PI * u) * r * 0.55
            return [ox + t * Math.cos(angle) - v * Math.sin(angle), oy + t * Math.sin(angle) + v * Math.cos(angle)]
          }),
          Math.min(18, r * 1.45),
        ),
      )
      for (const vert of [true, false]) test(ribbon(target, i, vert))
    }
    if (step || carried) {
      const ranked = [],
        gaps = []
      for (const p of rimsList) {
        for (let j = 0; j < p.length; j += 5) {
          const pts = edgePath(p, j, Math.min(45, p.length), 1.7)
          let value = 0
          for (const [x, y] of pts) {
            const i = idx(x, y)
            value += Math.max(0, (ink[i] || 0) - (target[i] || 0))
          }
          const inside = edgePath(p, j, Math.min(48, p.length), -1.45)
          let need = 0
          for (const [x, y] of inside) {
            const i = idx(x, y)
            need += (target[i] || 0) - (ink[i] || 0)
          }
          gaps.push({ p, j, need: need * (0.76 + random() * 0.48) })
          ranked.push({ p, j, value: value * (0.65 + random() * 0.7) })
        }
      }
      for (const { p, j } of gaps.sort((a, b) => b.need - a.need).slice(0, 3)) {
        const n = Math.min(p.length, 45 + Math.floor(random() * 74))
        const r = 1.52 + random() * 1.55
        test(fidelityStroke('curtain', edgePath(p, j, n, -0.76 * r), r))
      }
      for (const { p, j } of ranked.sort((a, b) => b.value - a.value).slice(0, 3)) {
        const n = Math.min(p.length, 30 + Math.floor(random() * 60)),
          r = 1.6 + random() * 2.2
        test(fidelityStroke('crescent', edgePath(p, j, n, r * 0.8), r))
        test(fidelityStroke('peel', edgePath(p, j, n, r), r))
        const [x, y] = edgePath(p, j, 12, 0)[11],
          [u, v] = edgePath(p, j, 12, 8)[11]
        test(
          fidelityStroke(
            'gather',
            [
              [u, v],
              [x, y],
            ],
            5 + random() * 3,
          ),
        )
        test(
          fidelityStroke(
            'lyre',
            edgePath(p, j, n, r * 0.73).map(([x, y], k) => [x, y, 0.27 + 0.8 * Math.sin((Math.PI * k) / n)]),
            r,
          ),
        )
        test(
          fidelityStroke(
            'ripple',
            edgePath(p, j, n, 1.9).map(([x, y], k) => [
              x + Math.sin(k * 0.28) * 0.85,
              y + Math.cos(k * 0.28) * 0.85,
            ]),
            2.1,
          ),
        )
        test(fidelityStroke('twist', edgePath(p, j, Math.min(n, 23), 1.5), 2.7))
      }
    }
    const winner = options.sort((a, b) => b.score - a.score)[0]
    if (!winner) break
    const samples = gestures([...marks, winner.stroke]).samples
    // Charge actual rack visits, travel and refills against the scene.
    const { end } = schedule(samples, 'sleeve', pourHeight)
    if (marks.length && end > seconds) break
    previous = samples.at(-1)!.attachment
    marks.push(winner.stroke)
    play(bed, winner.stroke)
  }
  return marks
}

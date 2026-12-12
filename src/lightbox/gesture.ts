import type { Stroke } from './sand.ts'

type Point = { x: number; y: number }
type Contact = Point & {
  r: number
  tool: Stroke['tool']
  t: number
  pressure: number
  palm: number
  start: boolean
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
const smooth = (u: number) => u * u * u * (10 + u * (6 * u - 15))

// Run a speed limit forwards and backwards along the contact path. Look
// several grains ahead so the hand brakes before a corner, not after it.
function timeStroke(path: Contact[], start: number, speed: number) {
  const end = path.length - 1
  if (end === start) return
  const velocity = new Float64Array(end - start + 1)
  const accel = 10500
  const cruise = 1050 * Math.sqrt(speed)
  for (let i = start + 1; i < end; i++) {
    const p = path[i]
    let a = i - 1,
      b = i + 1
    while (a > start && i - a < 24 && dist(path[a], p) < 19) a--
    while (b < end && b - i < 24 && dist(path[b], p) < 19) b++
    const left = path[a],
      right = path[b]
    const d1 = dist(left, p),
      d2 = dist(right, p)
    const dot = ((p.x - left.x) * (right.x - p.x) + (p.y - left.y) * (right.y - p.y)) / Math.max(1, d1 * d2)
    const curvature = Math.sqrt(Math.max(0, 2 - 2 * dot)) / Math.max(12, (d1 + d2) / 2)
    const limit = Math.sqrt(9800 / (0.003 + curvature))
    velocity[i - start] = Math.min(
      cruise,
      limit,
      Math.sqrt(velocity[i - start - 1] ** 2 + 2 * accel * dist(path[i - 1], p)),
    )
  }
  for (let i = end - 1; i > start; i--) {
    velocity[i - start] = Math.min(
      velocity[i - start],
      Math.sqrt(velocity[i - start + 1] ** 2 + 2 * accel * dist(path[i], path[i + 1])),
    )
  }
  for (let i = start + 1; i <= end; i++) {
    const d = dist(path[i - 1], path[i])
    const total = velocity[i - start] + velocity[i - start - 1]
    path[i].t = path[i - 1].t + (total > 0 ? (2 * d) / total : 2 * Math.sqrt(d / accel))
  }
}

function travel(a: Contact, b: Contact) {
  // Opening the fingers and moving the pad into the palm also takes time,
  // even when the two marks are at the same place on the glass.
  return 0.067 + 0.012 * Math.sqrt(dist(a, b)) + 0.00014 * dist(a, b) + 0.15 * Math.abs(b.palm - a.palm)
}

// Only the distance samples touch sand. Changing the timing or scrubbing
// across a lift never causes a second push or a streak between marks.
export function gestures(strokes: Stroke[]) {
  const samples: Contact[] = []
  for (const { points, radius, tool, speed = 1, pressure = 1 } of strokes) {
    if (!points.length) continue
    const palm = smooth(Math.min(1, Math.max(0, (radius - 22) / 56)))
    const [x, y, w = 1] = points[0]
    const start = samples.length
    const first = { x, y, r: radius * w, tool, pressure, palm, t: 0, start: true }
    const previous = samples.at(-1)
    if (previous) first.t = previous.t + travel(previous, first) + (previous.start ? 0.095 : 0.018)
    samples.push(first)
    // Retain the exact distance sampling of the editor, including
    // lighter touches that take twice as many passes over each patch.
    const spacing = pressure < 0.55 ? 0.145 : 0.29
    const pickup = pressure < 0.55 ? 1 - Math.sqrt(1 - pressure) : pressure
    let pending = 0
    for (let i = 1; i < points.length; i++) {
      const [ax, ay, a = 1] = points[i - 1],
        [bx, by, b = 1] = points[i]
      const len = Math.hypot(bx - ax, by - ay)
      while (pending < len) {
        const u = pending / len,
          r = radius * mix(a, b, u)
        if (pending > 0 || i > 1)
          samples.push({
            x: mix(ax, bx, u),
            y: mix(ay, by, u),
            r,
            tool,
            pressure: pickup,
            palm,
            t: 0,
            start: false,
          })
        pending += Math.max(1, r * spacing)
      }
      pending -= len
    }
    timeStroke(samples, start, speed)
  }
  const first = samples[0],
    last = samples[samples.length - 1]
  const intro = first ? 0.36 : 0
  const outro = 0.78
  const hold = 0.09
  const duration = intro + (last?.t ?? 0) + hold + outro + 1.65

  // Sample in absolute time so a seek and a continuous pass give the same
  // pose. Airborne reaches accelerate and settle along shallow curved arcs.
  function at(t: number) {
    if (t < 0 || t >= last.t) {
      const a = t < 0 ? first : last
      const u = t < 0 ? -t / intro : Math.max(0, t - last.t - hold) / outro
      const f = smooth(Math.min(1, Math.max(0, u)))
      return {
        x: mix(a.x, t < 0 ? a.x + 93 : 1300, f),
        y: mix(a.y, t < 0 ? a.y + 136 : Math.min(1980, a.y + 1070), f),
        palm: a.palm,
        lift: smooth(Math.min(1, u * 3)),
        load: a.pressure * (1 - smooth(Math.min(1, u * 3))),
      }
    }
    let lo = 0,
      hi = samples.length - 1
    while (hi - lo > 1) {
      const k = (lo + hi) >> 1
      if (samples[k].t <= t) lo = k
      else hi = k
    }
    const a = samples[lo],
      b = samples[hi]
    if (!b.start) {
      const f = (t - a.t) / (b.t - a.t)
      return {
        x: mix(a.x, b.x, f),
        y: mix(a.y, b.y, f),
        palm: a.palm,
        lift: 0,
        load: mix(a.pressure, b.pressure, f),
      }
    }
    const d = dist(a, b)
    const u = Math.max(0, 1 - (b.t - t) / travel(a, b))
    const f = smooth(u)
    const arc = 16 * u * u * (1 - u) * (1 - u)
    const lift = arc * Math.min(1, 0.22 + d / 440 + 0.34 * Math.abs(a.palm - b.palm))
    return {
      x: mix(a.x, b.x, f) + arc * (b.y - a.y) * 0.048,
      y: mix(a.y, b.y, f) - arc * (b.x - a.x) * 0.05,
      palm: mix(a.palm, b.palm, f),
      lift,
      load: mix(a.pressure, b.pressure, f) * (1 - arc),
    }
  }

  function pose(t: number) {
    if (!last || t >= last.t + hold + outro || t < -intro) return
    const pad = at(t)
    // The hand carries the centre of a group of marks. Small deviations
    // are taken up by the finger joints and wrist. The elbow moves slowest.
    let x = 0,
      y = 0,
      elbowX = 0,
      elbowY = 0,
      load = 0,
      grip = 0,
      weight = 0
    for (let i = -6; i <= 6; i++) {
      const w = (7 - Math.abs(i)) ** 2
      const p = at(t + i * 0.032)
      const q = at(t + i * 0.072 - 0.045)
      x += p.x * w
      y += p.y * w
      elbowX += q.x * w
      elbowY += q.y * w
      grip += p.palm * w
      load += p.load * w
      weight += w
    }
    const before = at(t - 0.09),
      after = at(t + 0.09)
    return {
      ...pad,
      load: load / weight,
      grip: grip / weight,
      dx: pad.x - x / weight,
      dy: pad.y - y / weight,
      vx: (after.x - before.x) / 180,
      vy: (after.y - before.y) / 180,
      elbowX: elbowX / weight,
      elbowY: elbowY / weight,
    }
  }
  // Derive contact sounds from the same samples as the sand. Short
  // attacks soften taps, and a brief decay lets the last grains settle.
  function scrapeGain(seconds: number) {
    const rate = 120
    const curve = new Float32Array(Math.round(seconds * rate) + 1)
    const index = (s: Contact) => Math.round(((s.t + intro) / duration) * (curve.length - 1))
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i]
      const end = index(s)
      const width = Math.min(1, Math.sqrt(s.r / 52))
      const level = (0.45 + 0.55 * width) * Math.sqrt(s.pressure)
      if (s.start) {
        curve[end] = level * 0.68
      } else {
        const prev = samples[i - 1]
        const speed = dist(prev, s) / Math.max(0.0001, s.t - prev.t)
        const gain = level * Math.min(1.15, 0.3 + Math.sqrt(speed / 1200))
        for (let j = index(prev); j <= end; j++) curve[j] = Math.max(curve[j], gain)
      }
    }
    for (let i = curve.length - 2; i >= 0; i--) curve[i] = Math.max(curve[i], curve[i + 1] * 0.49)
    for (let i = 1; i < curve.length; i++) curve[i] = Math.max(curve[i], curve[i - 1] * 0.83)
    return curve
  }
  return { samples, pose, duration, intro, scrapeGain }
}
export type Pose = NonNullable<ReturnType<ReturnType<typeof gestures>['pose']>>

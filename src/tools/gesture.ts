import { toolFor, type Tool } from './changer.ts'
import { gateTime } from './quill.ts'
import { streamFlow } from '../sand/mineral.ts'
import type { Tip } from '../sand/tips.ts'
import { width, type Stroke } from '../sand/sand.ts'
import { home, type Scoop } from './film.ts'

// Keep the direction of the grain contact independent of how much of
// the drawing is known. The tool always points back towards its home.
export function bearing(x: number, y: number) {
  return Math.atan2(home.x - 276 - x, Math.max(820, home.y + 60 - y))
}

type Point = { x: number; y: number }

export interface Pose extends Point {
  radius: number
  palm: number
  precision: number
  lift: number
  load: number
  grip: number
  hover: number
  follow: number[]
  dx: number
  dy: number
  vx: number
  vy: number
  elbowX: number
  elbowY: number
  // At full blend (x, y) locates the mouth of the cup on the glass.
  scoop?: Scoop
  serviceHeight?: number
  outlet?: number
  bladeAngle?: number
}

export type Contact = Point & {
  attachment: Tool
  material?: Stroke['material']
  action?: Stroke['action']
  clump?: boolean
  grip?: Stroke['grip']
  // Identifies the handful, so every frame of a throw shares its streaks.
  handful?: number
  gather?: boolean
  guided?: { open: number; close: number }
  resume?: number
  dose?: number
  tip: Tip
  heading: number
  r: number
  tool: Stroke['tool']
  t: number
  pressure: number
  palm: number
  start: boolean
  precision: number
  touch: number
  tangent?: Point
  hold?: number
  parkedAt?: number
  // Physical speed in tray pixels per second, before any film retiming.
  velocity?: number
  angle?: number
  lip?: boolean
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
const smooth = (u: number) => u * u * u * (10 + u * (6 * u - 15))

// Run a speed limit forwards and backwards along the contact path. Look
// several grains ahead so the hand brakes before a corner, not after it.
function timeStroke(path: Contact[], start: number, speed: number, agility: number, length: number, beats: number, pace?: number[]) {
  const end = path.length - 1
  if (end === start) return
  const velocity = new Float64Array(end - start + 1)
  const accel = 10500 * agility
  const cruise = Math.min(1050 * Math.sqrt(speed), beats ? length / beats / (4 * gateTime) : Infinity)
  let along = 0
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
    const limit = Math.sqrt(9800 * agility / (0.003 + curvature))
    const step = dist(path[i - 1], p)
    along += step
    velocity[i - start] = Math.min(
      pace && length ? cruise * profile(pace, along / length, 1) : cruise,
      limit,
      Math.sqrt(velocity[i - start - 1] ** 2 + 2 * accel * step),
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

function profile(values: number[] | undefined, progress: number, fallback: number) {
  if (!values?.length) return fallback
  const pos = progress * (values.length - 1)
  const i = Math.floor(pos)
  return mix(values[i], values[i + 1] ?? values[i], pos - i)
}

function travel(a: Contact, b: Contact) {
  // Opening the fingers and moving the pad into the palm also takes time,
  // even when the two marks are at the same place on the glass.
  return 0.067 + 0.012 * Math.sqrt(dist(a, b)) + 0.00014 * dist(a, b) + 0.235 * Math.abs(b.palm - a.palm)
}

// Only the contact path touches sand. Changing the timing or scrubbing
// across a lift never causes a second push or a streak between marks.
export const fallTime = 0.09
export function gestures(strokes: Stroke[]) {
  let dose = 0
  const samples: Contact[] = []
  for (const stroke of strokes) {
    const { points, radius, tool, action, material, clump, grip, tip = 'stylus', speed = 1, pressure = 1, expression, hold } = stroke
    if (!points.length) continue
    // Keep the shape of the contact fixed for a whole stroke.
    const palm = Number(radius >= (tool === 'palm' ? 28 : 40))
    const [x, y, w = 1] = points[0]
    const start = samples.length
    const attachment = toolFor({ action, clump, grip, tool, tip, radius })
    const first: Contact = {
      attachment,
      action,
      material,
      clump,
      ...(grip && { grip, handful: Math.round(7 * x + 131 * y) }),
      x,
      y,
      r: radius * w,
      tip,
      heading: 0,
      tool,
      pressure,
      palm,
      t: 0,
      start: true,
      precision: 0,
      touch: pressure,
    }
    const previous = samples.at(-1)
    if (previous)
      first.t =
        previous.t +
        (previous.hold ?? 0) +
        travel(previous, first) +
        (previous.start ? 0.095 : 0.018) +
        (previous.action === 'pour' ? fallTime : 0)
    samples.push(first)
    // Retain the exact distance sampling of the editor, including
    // lighter touches that take twice as many passes over each patch.
    const spacing = action ? 0.24 : expression ? 0.2 : pressure < 0.55 ? 0.145 : 0.29
    const pickup = !action && pressure < 0.55 ? 1 - Math.sqrt(1 - pressure) : pressure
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
            attachment,
            action,
            material,
            clump,
            ...(grip && { grip, handful: first.handful }),
            x: mix(ax, bx, u),
            y: mix(ay, by, u),
            r,
            tip,
            heading: 0,
            tool,
            pressure: pickup,
            touch: pressure,
            precision: 0,
            palm,
            t: 0,
            start: false,
          })
        // Resolve the pinched ends even when the belly spans a whole palm.
        const step = (tip === 'rake' ? Math.min(7, r) : r) * spacing
        // Keep the glass behind a thin lip clean right up to the lip.
        const most = expression?.aperture || expression?.pitch ? 2.5 : expression?.lip ? 5 : Infinity
        pending += Math.max(1, Math.min(most, step))
      }
      pending -= len
    }
    if ((action || expression) && points.length > 1) {
      const [x, y, weight = 1] = points.at(-1)!
      const prev = samples.at(-1)!
      if (Math.hypot(prev.x - x, prev.y - y) > 0.01)
        samples.push({ ...first, x, y, r: radius * weight, start: false })
    }
    // Plan an expressive mark on its own clock. Converting an image in
    // batches must produce exactly the same velocities as a full replay.
    const offset = expression ? first.t : 0
    if (expression) first.t = 0
    const end = samples.length - 1
    if (hold && hold > 0) samples[end].hold = hold
    let pathLength = 0
    if (expression) {
      for (let i = start + 1; i <= end; i++) pathLength += dist(samples[i - 1], samples[i])
    }
    // Fit whole beats to the path. Allow the gate to open, close and
    // stay dry between drops, even at the smallest contact width.
    const beats = expression?.pitch && pathLength
      ? Math.max(1, Math.round(pathLength / Math.max(32, radius * expression.pitch))) : 0
    timeStroke(samples, start, speed, grip ? 1.6 : 1, pathLength, beats, expression?.pace)
    let along = 0
    let wristDelay = 0
    // Continue the trailing direction briefly after lifting, and line
    // up the pad with the next mark before landing. Taps have no tangent.
    if (end > start) {
      function tangent(index: number, step: number) {
        const p = samples[index]
        let i = index
        while (i + step >= start && i + step <= end && dist(p, samples[i]) < 25) i += step
        const factor = step / Math.max(24, dist(samples[i], p))
        return { x: (samples[i].x - p.x) * factor, y: (samples[i].y - p.y) * factor }
      }
      first.tangent = tangent(start, 1)
      samples[end].tangent = tangent(end, -1)
    }
    for (let i = start; i < samples.length; i++) {
      const point = samples[i]
      let bladeAxis: number | undefined
      if (expression) {
        if (i !== start) along += dist(samples[i - 1], point)
        // A tap has no room for two tapers. Leave a small pinch of sand.
        const pinch = (expression.aperture || expression.pitch) && end - start < 2
        const u = pinch ? 0.5 : pathLength ? along / pathLength : 0
        point.pressure = Math.max(0, Math.min(1, profile(expression.pressure, u, pressure)))
        if (expression.aperture) {
          const opening = profile(expression.aperture, u, 1)
          point.r = Math.min(point.r, Math.max(4, pathLength / 4)) * opening
          if (!opening) point.pressure = 0
        }
        if (beats && !pinch) {
          const phase = u * beats
          const beat = Math.floor(phase)
          // Close completely for half a beat. A repeating three-beat
          // accent keeps the smaller drops distinct from the downbeat.
          const pulse = Math.max(0, -Math.cos(phase * 2 * Math.PI))
          point.r *= Math.sqrt(pulse) * [1, 0.62, 0.8][beat % 3]
          point.pressure *= pulse
        }
        if (expression.gather) point.gather = true
        if (expression.lip) point.lip = true
        if (expression.angle?.length) bladeAxis = profile(expression.angle, u, 0)
      }
      point.touch = (expression ? point.pressure : pressure) * (grip === 'stream' ? 1 : 0.4 + 0.6 * Math.min(1, point.r / radius))
      if (action === 'pour') {
        const length = i === start ? point.r * 0.92 : dist(samples[i - 1], point)
        dose += point.touch * point.r * length * (grip === 'stream' ? streamFlow : 1)
      }
      if (dose) point.dose = dose
      // Use the incoming tangent so extending a live stroke cannot change
      // earlier pushes. For a symmetric rake the shortest turn is modulo pi.
      const a = samples[Math.max(start, i - 1)]
      const b = i === start && i < end ? samples[i + 1] : point
      const across = tip === 'rake' || tool === 'blend' || (tool === 'palm' && expression)
      const angle = across && bladeAxis !== undefined
        ? bladeAxis - Math.PI / 2
        : Math.atan2(b.y - a.y, b.x - a.x) + (expression?.skew ?? 0)
      const turn = across ? Math.PI : 2 * Math.PI
      point.heading = i === start ? angle : angle + turn * Math.round((a.heading - angle) / turn)
      if (across && !expression && i > start) {
        // The wrist of a plain mark comes round over a short way, so the
        // tool trails a sharp bend. It slows down to stay under two turns
        // a second. The mark on the glass does not depend on the speed.
        const reach = dist(a, point) / Math.max(8, 0.35 * point.r)
        point.heading = a.heading + Math.max(-reach, Math.min(reach, point.heading - a.heading))
        point.t += wristDelay
        const wait = Math.max(0, Math.abs(point.heading - a.heading) / (4 * Math.PI) - (point.t - a.t))
        point.t += wait
        wristDelay += wait
      }
      if (expression) point.angle = point.heading + Math.PI / 2
      if (expression) {
        // Limit the spindle to one full turn per second. A tight corner
        // slows the reach, and that slower contact also drives the sand.
        point.t += wristDelay
        if (across && i > start) {
          const rotation = Math.abs(point.heading - a.heading) / (2 * Math.PI)
          const wait = Math.max(0, a.t + rotation - point.t)
          point.t += wait
          wristDelay += wait
        }
        const dt = point.t - a.t
        point.velocity = dt > 0 ? dist(a, point) / dt : 0
      }
    }
    // Small taps and short hatching strokes need a steeper index.
    const span = samples[end].t - first.t
    const precision = (1 - palm) / (1 + (span / 0.32) ** 2)
    for (let i = start; i <= end; i++) {
      samples[i].precision = precision
      samples[i].t += offset
    }
  }
  const first = samples[0],
    last = samples[samples.length - 1]
  const intro = first ? 0.36 : 0
  const outro = 0.78
  const hold = 0.09
  const duration = intro + (last?.t ?? 0) + hold + outro + 1.65 + (last?.hold ?? 0)

  // Sample in absolute time so a seek and a continuous pass give the same
  // pose. Airborne reaches accelerate and settle along shallow curved arcs.
  function at(t: number) {
    if (t < 0 || t >= last.t) {
      const a = t < 0 ? first : last
      const u = t < 0 ? -t / intro : Math.max(0, t - last.t - hold) / outro
      const f = smooth(Math.min(1, Math.max(0, u)))
      return {
        bladeAngle: a.tool === 'palm' ? a.angle : undefined,
        outlet: a.action === 'pour' ? 1 - f : 0,
        x: mix(a.x, t < 0 ? a.x + 93 : width + 40, f),
        y: mix(a.y, t < 0 ? a.y + 136 : Math.min(home.y + 110, a.y + 1070), f),
        palm: a.palm,
        precision: a.precision,
        radius: a.r,
        lift: smooth(Math.min(1, u * 3)),
        load: a.touch * (1 - smooth(Math.min(1, u * 3))),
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
      const begin = b.resume ?? a.t
      const f = Math.max(0, (t - begin) / (b.t - begin))
      return {
        bladeAngle: a.tool === 'palm' && a.angle !== undefined && b.angle !== undefined ? mix(a.angle, b.angle, f) : undefined,
        outlet: Number(a.action === 'pour'),
        x: mix(a.x, b.x, f),
        y: mix(a.y, b.y, f),
        palm: a.palm,
        precision: a.precision,
        radius: mix(a.r, b.r, f),
        lift: 0,
        load: mix(a.touch, b.touch, f),
      }
    }
    const d = dist(a, b)
    const u = Math.max(0, 1 - (b.t - t) / travel(a, b))
    const f = smooth(u)
    // Lift early, travel, then lower the finger. A nearby second tap
    // only clears the surface by a few millimetres.
    const arc = smooth(Math.min(1, u / 0.43)) * smooth(Math.min(1, (1 - u) / 0.52))
    const lift = arc * Math.min(1, 0.13 + d / 510 + 0.29 * Math.abs(a.palm - b.palm))
    const bend = 16 * u * u * (1 - u) * (1 - u)
    const lead = bend * Math.min(38, 3 + 0.135 * d)
    const carry = (axis: 'x' | 'y') => lead * ((1 - u) * (a.tangent?.[axis] ?? 0) - u * (b.tangent?.[axis] ?? 0))
    const from = a.tool === 'palm' ? a.angle : undefined
    const to = b.tool === 'palm' ? b.angle : undefined
    const turn = (to ?? 0) - (from ?? 0)
    return {
      bladeAngle: from !== undefined && to !== undefined
        ? from + f * (turn - Math.PI * Math.round(turn / Math.PI)) : from ?? to,
      outlet: mix(Number(a.action === 'pour'), Number(b.action === 'pour'), f),
      x: mix(a.x, b.x, f) + bend * (b.y - a.y) * 0.076 + carry('x'),
      y: mix(a.y, b.y, f) - bend * (b.x - a.x) * 0.069 + carry('y'),
      palm: mix(a.palm, b.palm, f),
      precision: mix(a.precision, b.precision, f),
      radius: mix(a.r, b.r, f),
      lift,
      load: mix(a.touch, b.touch, f) * (1 - arc),
    }
  }

  function pose(t: number): Pose | undefined {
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
      precision = 0,
      hover = 0,
      radius = 0,
      weight = 0
    for (let i = -12; i <= 12; i++) {
      const w = Math.exp((-i * i) / 35)
      const p = at(t + i * 0.036)
      const q = at(t + i * 0.073 - 0.046)
      x += p.x * w
      y += p.y * w
      elbowX += q.x * w
      elbowY += q.y * w
      // Grip anticipates landing. Pressure comes on just after contact.
      grip += at(t + i * 0.017 + 0.012).palm * w
      precision += p.precision * w
      hover += p.lift * w
      radius += p.radius * w
      load += at(t + i * 0.014 - 0.012).load * w
      weight += w
    }
    const before = at(t - 0.135),
      after = at(t + 0.135)
    // The thumb opens before a change of grip. The ring and little
    // fingers follow it with progressively longer delays.
    const release = (offset: number) => {
      const a = at(t + offset)
      return 0.63 * a.palm + 0.37 * a.lift
    }
    const follow = [0.064, 0.016, -0.013, -0.037].map(release)
    return {
      ...pad,
      follow,
      radius: radius / weight,
      precision: precision / weight,
      hover: hover / weight,
      load: load / weight,
      grip: grip / weight,
      dx: pad.x - x / weight,
      dy: pad.y - y / weight,
      vx: (after.x - before.x) / 270,
      vy: (after.y - before.y) / 270,
      elbowX: elbowX / weight,
      elbowY: elbowY / weight,
    }
  }
  return { samples, pose, duration, intro }
}

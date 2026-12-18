import { PerspectiveCamera, Ray, Vector3 } from 'three'
import { aim, inFrame, required, views, type View } from './camera.ts'
import type { Orientation } from './delivery.ts'
import { wheelOffset } from '../tools/dispenser.ts'
import { left, scale, top } from '../tools/film.ts'
import { fallTime } from '../tools/gesture.ts'
import { clamp, type PivotPath, type Spindle } from '../robot/pivot.ts'
import { flight } from '../tools/quill.ts'
import { width, height } from '../sand/sand.ts'
import { working, type Work } from '../story/actionCut.ts'

type Spot = ReturnType<typeof sample>
const cm = 10 * scale
const fps = 30
// Leave room for the full collar in front of the 62px elbow drum.
const elbowClearance = 62 + 41
const angles = {
  Deposit: [15, 20, 25],
  'Fine line': [20, 26, 32],
  Cleanup: [40, 48, 56],
  Carve: [30, 37, 44],
  'Tool lock': [22, 28, 34],
}
const outlet = (p: Spindle, wheel: boolean) => p.x + (wheel ? wheelOffset * p.nozzle : 0)
const centre = (x: number, y: number) => ({ x: (x - width / 2) / cm, y: (height / 2 - y) / cm })
function sample(path: PivotPath, t: number) {
  const wheel = path.head === 'wheel'
  const p = path.pose(t)
  // The grain on the glass was released at an earlier wrist position.
  const previous = p.nozzle ? path.spindle(t - (wheel ? fallTime : flight)) : p
  const hit = previous.flow ? previous : p
  const x = outlet(p, wheel)
  // Match the telescoping platform and forearm in the pivot rig. Test
  // the actual sight line, since a joint can hide an in-frame nozzle.
  const rise = Math.max(0, p.z + (p.extension ?? 0) - 42)
  const wrist = new Vector3(left + p.x, -top - p.y, 142 + rise)
  const elbow = new Vector3(left + p.ex, -top - p.ey, 142 + rise)
  const cap = new Vector3(elbow.x, elbow.y, 232 + rise)
  const tip = new Vector3(left + x, -top - p.y, p.z)
  return { x, y: p.y, z: p.z, r: p.r, active: working(p), hitX: outlet(hit, wheel), hitY: hit.y,
    wrist, elbow, cap, tip }
}
// The fastest a close-up pans, in centimetres per screen second.
export const glide = 7
function smooth(values: number[], radius: number) {
  const sums = [0]
  for (const value of values) sums.push(sums.at(-1)! + value)
  return values.map((_, i) => {
    const a = Math.max(0, i - radius), b = Math.min(values.length, i + radius + 1)
    return (sums[b] - sums[a]) / (b - a)
  })
}
// Follow the work, not each stroke. Average the nozzle and the grains it
// drops over about two seconds, and slow the pan until it glides.
function track(points: Spot[], frame: number) {
  const xs = points.map(p => centre((p.x + p.hitX) / 2, 0).x),
    ys = points.map(p => centre(0, (p.y + p.hitY) / 2).y)
  let radius = Math.round(0.9 / frame)
  for (;;) {
    const x = smooth(smooth(xs, radius), radius), y = smooth(smooth(ys, radius), radius)
    const fast = x.some((v, i) => i && Math.hypot(v - x[i - 1], y[i] - y[i - 1]) > glide * frame)
    if (!fast || radius >= points.length) return x.map((v, i) => ({ x: v, y: y[i] }))
    radius = Math.ceil(radius * 1.4)
  }
}
// The distance that keeps the stream, the glass it lands on, the tool
// collar and the newly uncovered edge in the frame.
function fit(v: View, p: Spot, orientation: Orientation) {
  const pad = clamp(p.r / cm, 1.1, 4.5)
  return Math.max(
    required(v, p.hitX, p.hitY, 0, pad, orientation),
    required(v, p.x, p.y, p.z + 52, 0.92, orientation),
  )
}
// A close-up that glides with the work at one height, angle and distance.
// Back to back with another close-up, it looks from a clearly new side.
export function workView(
  path: PivotPath,
  kind: Work,
  from: number,
  to: number,
  orientation: Orientation,
  spin: number,
  rate = 1,
  avoid?: number,
) {
  const wheel = path.head === 'wheel'
  // Sample at screen cadence. A re-timed marker can span the entire
  // film, so bound the cost.
  const n = Math.min(1800, Math.max(1, Math.ceil((to - from) * rate * fps)))
  const step = (to - from) / n
  const points = Array.from({ length: n + 1 }, (_, i) => sample(path, Math.min(to, from + i * step)))
  const lock = kind === 'Tool lock',
    pour = kind === 'Deposit' || kind === 'Fine line'
  const centres = track(points, Math.max(step * rate, 1 / fps))
  // Frame most of a fine line, and let a broad sweep pass through the
  // frame, as a hand does under a close lens.
  const share = kind === 'Tool lock' ? 1 : kind === 'Deposit' || kind === 'Cleanup' ? 0.45 : 0.8
  // Judge each angle on a bounded set of moments where the tool works.
  const live = points.flatMap((p, i) => p.active ? [i] : [])
  const chosen = live.length ? live : points.map((_, i) => i)
  const work = chosen.filter((_, k) => k % Math.ceil(chosen.length / 160) === 0)
  const z = lock ? 3.4 : pour ? (wheel ? 2.5 : 1.3) : 0.9
  const camera = new PerspectiveCamera()
  const sight = new Ray(camera.position)
  const candidates = []
  for (const tilt of angles[kind])
    for (const azimuth of [-42, -25, -12, 12, 25, 42]) {
      const orbit = spin + azimuth
      const pitch = (tilt * Math.PI) / 180,
        yaw = (orbit * Math.PI) / 180
      const c = Math.cos(yaw),
        s = Math.sin(yaw)
      const v = { ...views.crane, ...centres[0], tilt, orbit, z, stop: lock ? 8 : 6.3, distance: 25 }
      const fits = chosen.map(i => fit({ ...v, ...centres[i] }, points[i], orientation)).sort((a, b) => a - b)
      v.distance = Math.max(v.distance, fits[Math.floor(share * (fits.length - 1))])
      // Orthogonal views separate the fresh trail from the cylinder. Look
      // across travel, avoid reversing screen direction, keep the lens on
      // the exposed side of the wrist. Check sight lines over the near rim.
      let side = 0,
        total = 0,
        reversed = 0,
        blocked = 0,
        split = 0,
        projection = 0
      for (let i = 0; i < work.length; i++) {
        const p = points[work[i]],
          q = points[work[Math.max(0, i - 1)]]
        aim(camera, { ...v, ...centres[work[i]] }, orientation)
        const dx = p.x - q.x,
          dy = p.y - q.y
        const length = Math.hypot(dx, dy)
        if (length < 100) {
          const screen = dx * c - dy * s
          side += Math.abs(screen)
          total += length
          const forward = spin ? -dy : dx
          if (screen * forward < 0) reversed += Math.abs(forward)
        }
        // Test the sensor crop. A detail can exclude the face, but avoid
        // resting an edge of the picture across the eyes.
        const visorX = p.x - (wheel && pour ? wheelOffset : 0)
        const face = inFrame(camera, visorX, p.y, 294)
        if (face) {
          const edge = inFrame(camera, visorX, p.y, 344)
          const radius = Math.abs(face[1] - (edge?.[1] ?? face[1])) + 0.04
          if (Math.abs(face[1]) < radius && face[0] > -0.1 && face[0] < 1.1) split++
        }
        const base = inFrame(camera, p.x, p.y)
        const top = inFrame(camera, p.x, p.y, p.z)
        if (base && top && pour) {
          const gap = Math.hypot((base[0] - top[0]) * camera.aspect, base[1] - top[1])
          projection += (gap * 25 * cm) / (Math.max(1, p.z) * camera.projectionMatrix.elements[5] * 0.5)
        } else if (base) {
          const u = inFrame(camera, p.x + cm, p.y),
            b = inFrame(camera, p.x, p.y + cm)
          if (!u || !b) continue
          const area =
            camera.aspect * Math.abs((u[0] - base[0]) * (b[1] - base[1]) - (u[1] - base[1]) * (b[0] - base[0]))
          projection += (Math.sqrt(area) * 50) / camera.projectionMatrix.elements[5]
        }
        if (!lock) {
          const edge = Math.min((c > 0 ? height - p.y : -p.y) / c, (s > 0 ? width - p.x : -p.x) / s)
          sight.lookAt(p.tip)
          if (edge * Math.tan(pitch) < 10 ||
              sight.distanceSqToSegment(p.elbow, p.cap) < elbowClearance ** 2 ||
              sight.distanceSqToSegment(p.wrist, p.elbow) < 40 ** 2) blocked++
        }
      }
      // Projected vertical stream length vs projected area of cleared glass.
      const size = 25 / v.distance
      const visibility = pour ? Math.cos(pitch) : lock ? 1 : Math.sin(pitch)
      const direction = (side - 1.5 * reversed) / Math.max(1, total)
      const preference = Number(wheel ? azimuth < 0 : azimuth > 0)
      const turn = avoid === undefined ? 180 : Math.abs(((orbit - avoid + 540) % 360) - 180)
      const score =
        -Number(turn < 30) +
        0.3 * visibility +
        0.17 * size +
        (0.3 * projection) / work.length +
        0.18 * direction +
        0.05 * preference -
        (2 * blocked + 0.55 * split) / work.length
      candidates.push({ v, score, blocked })
    }
  const clear = candidates.filter(x => !x.blocked)
  const { v } = (clear.length ? clear : candidates).sort((a, b) => b.score - a.score)[0]
  return Object.assign((t: number) => {
    const u = clamp((t - from) / (to - from || 1)) * n
    const i = Math.min(n - 1, Math.floor(u)), a = centres[i], b = centres[Math.min(n, i + 1)]
    return { ...v, x: a.x + (b.x - a.x) * (u - i), y: a.y + (b.y - a.y) * (u - i) }
  }, { orbit: v.orbit })
}

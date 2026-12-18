import type { Story, Marker, Move } from '../story/story.ts'
import { dock, exchangeAt } from '../tools/changer.ts'
import { bowlView, cinematicTake, cinematicViews, pourTake, type CameraSubject, type ShotCue } from './cinematic.ts'
import { fitHead, required, standOff, travel, turn, views, viewsFor, type Axis, type View } from './camera.ts'
import type { Orientation } from './delivery.ts'
import { scale } from '../tools/film.ts'
import { clamp, ease, mix, type Clock, type Elbow, type PivotPath, type Spindle } from '../robot/pivot.ts'
import { height, width } from '../sand/sand.ts'

export const trackingViews = { film: 'Draw and reveal', follow: 'Follow the tip' }
export const automaticViews = { ...trackingViews, ...cinematicViews }
export type AutomaticView = keyof typeof automaticViews
const cm = 10 * scale
const frames = 1200

// Smooth in both directions on the natural path. Scrubbing backwards
// produces the same camera as playing the film from the beginning.
function averaged(values: number[], radius: number) {
  const weights = Array.from({ length: 2 * radius + 1 }, (_, i) => Math.exp(-4 * ((i - radius) / radius) ** 2))
  const total = weights.reduce((a, b) => a + b)
  return values.map((_, index) => {
    let sum = 0
    for (let i = 0; i < weights.length; i++) sum += weights[i] * values[clamp(index + i - radius, 0, frames)]
    return sum / total
  })
}

export function inspectView(p: Spindle): View {
  return {
    ...views.crane,
    orbit: -32,
    tilt: 34,
    distance: p.changer ? 42 : 54,
    stop: 4.3,
    x: (p.x - width / 2) / cm,
    y: (height / 2 - p.y) / cm,
    z: p.changer ? 3.5 + (p.z * 0.42) / cm : 5.2 + (p.nozzle * p.z) / cm,
  }
}

// Cut on the raised approach and hold the camera still while the jaws
// close. A wide exchange keeps both sockets in shot.
export function rackView(clock: Clock, time: number): View | undefined {
  if (!clock.toolPlan) return
  const t = time - clock.firstContact
  const change = exchangeAt(clock.toolPlan, t)
  if (!change) return
  const { stops, from, to } = change.event
  const approach = stops.find((s) => s.phase === 'Approach')
  // A chapter break can park the current tool without visiting the rack.
  if (!approach || (from?.parkedAt !== undefined && t < from.parkedAt + (from.hold ?? 0))) return
  const departure = stops.at(-3)!
  if (t > departure.t + 0.11) return
  const supplies = bowlView(change.event, t)
  if (supplies) return supplies
  if (t < approach.t - 0.11) return
  const a = dock((from ?? to)!.attachment),
    b = dock((to ?? from)!.attachment)
  return {
    ...views.crane,
    orbit: 16,
    tilt: 23,
    stop: 8,
    distance: Math.max(37, (Math.abs(b.x - a.x) + 196) / (0.36 * cm)),
    x: ((a.x + b.x) / 2 - width / 2) / cm,
    y: (height / 2 - a.y) / cm,
    z: 3.8,
  }
}

export type Take = ((progress: number) => View) & {
  shots?: ShotCue[]
  generated?: Marker[]
  continuous?: boolean
  glassFocus?: (p: number) => boolean
  // Uninterrupted views of the emerging silhouette, in screen seconds.
  outlines?: { from: number; to: number }[]
}

export function framing(
  path: PivotPath,
  clock: Clock,
  mode: AutomaticView,
  elbow: Elbow,
  move: Move,
  seconds: number,
  subject: CameraSubject = 'pivot',
  story?: Story,
  orientation: Orientation = 'portrait',
  axis: Axis = 'across',
): Take {
  const box = path.bounds()
  if (mode === 'film' || mode === 'follow')
    return trackingTake(path, clock, box, mode === 'follow', elbow, move, seconds, orientation, axis)

  // Story frames the pickup and pour separately. The tracking views share an opening.
  const opening = clock.lead && mode !== 'story' ? trackingTake(path, clock, box, false, elbow, move, seconds, orientation, axis) : undefined
  if (!box && mode !== 'story')
    return opening ? pourTake(clock, move, seconds, opening, orientation) : () => viewsFor(orientation, axis).crane
  return cinematicTake(path, clock, box ?? { x0: 0, x1: width, y0: 0, y1: height }, mode, elbow, move, seconds, subject, opening, story, orientation, axis)
}

function trackingTake(
  path: PivotPath,
  clock: Clock,
  box: ReturnType<PivotPath['bounds']>,
  follow: boolean,
  elbow: Elbow,
  move: Move,
  seconds: number,
  orientation: Orientation,
  axis: Axis,
) {
  const { duration, firstContact, lead } = clock
  const poses = Array.from({ length: frames + 1 }, (_, i) => path.spindle((duration * i) / frames))
  const pourOnly = !box
  const span = path.lastContact - firstContact
  const bend = elbow === 'right' ? 1 : -1
  const close = !!box && Math.max(width / 2 - box.x0, box.x1 - width / 2) < 414
  const windowSize = follow ? (close ? 12 : 30) : close ? 44 : 62
  const xs = averaged(
    poses.map((p) => (p.x - width / 2) / cm),
    windowSize,
  )
  const ys = averaged(
    poses.map((p) => (height / 2 - p.y) / cm),
    windowSize,
  )
  const extra: number[] = []
  const keys = poses.map((tip, i) => {
    const progress = i / frames,
      t = progress * duration
    const p = clamp((t - firstContact) / (duration - firstContact))
    const opening = ease(p, 0, 0.225),
      reveal = ease(t, firstContact + span * 0.803, path.parked)
    // Glide from the bowl to a wide shot of the falling sand, then pick
    // up the first cut. A pour-only clip ends on a clear view of the tray.
    const pickup = lead ? 1 - ease(t, 0.99, 2.38) : 0
    const preparing = pourOnly ? 1 : lead ? 1 - ease(t, lead - 0.92, lead) : 0
    const track = follow
      ? 1
      : mix(mix(close ? 0.86 : 0.82, close ? 0 : 0.37, opening) * (1 - reveal), 0.19 + 0.73 * pickup, preparing)
    const wide = close ? 112 : 122
    const distance = standOff(follow
      ? 65
      : mix(mix(mix(52, wide, opening), close ? 104 : 159, reveal), mix(154, 85, pickup), preparing), orientation)
    const tilt = follow ? 47 : mix(mix(mix(39, 58, opening), 82, reveal), mix(54, 41, pickup), preparing)
    // A drawing laid along the tray is filmed from its right end. The
    // opening and the pour face the tray square, then come round to the
    // working angle as the drawing gets under way.
    const orbit = turn(axis) + (follow
      ? -12
      : bend * mix(mix(mix(0, close ? -17 : -11, opening), 0, reveal), 0, preparing))
    const offset = pourOnly ? 0 : 2.3 * opening * (1 - reveal) * bend
    const raw: View = {
      ...views.crane,
      orbit,
      tilt,
      distance,
      x: track * xs[i] + offset,
      y: track * ys[i] + (1 - track) * (1.6 + reveal),
      z: mix(follow ? 3 : 3.1 * (1 - reveal), 6, preparing),
      stop: mix(4, 6.3, ease(distance, 60, 146)),
    }
    const view = travel(raw, move, seconds * progress, progress)
    let minimum = fitHead(view, tip, path.head, path.scout, orientation)
    // A push or orbit can clip the finished drawing even with a perfectly
    // framed spindle. Leave room for all four corners as the tip parks.
    if (box && !follow && reveal > 0) {
      let entire = 0
      for (const x of [box.x0, box.x1])
        for (const y of [box.y0, box.y1]) {
          entire = Math.max(entire, required(view, x, y, 0, 0.9, orientation))
        }
      minimum = Math.max(minimum, mix(view.distance, entire, reveal))
    }
    extra.push(Math.max(0, minimum - view.distance))
    return view
  })

  // Widen in advance of a long traverse. The neighbourhood maximum
  // bounds the subsequent smoothing, even on a single fast frame.
  const reach = follow ? 30 : 42
  const limits = extra.map((amount, i) => {
    for (let j = Math.max(0, i - reach); j <= Math.min(frames, i + reach); j++) amount = Math.max(amount, extra[j])
    return amount
  })
  const zoom = averaged(limits, reach)
  for (const [i, key] of keys.entries()) key.distance += zoom[i]
  return (progress: number): View => {
    const frame = clamp(progress) * frames,
      i = Math.min(frames - 1, Math.floor(frame))
    const a = keys[i],
      b = keys[i + 1],
      result = { ...a }
    for (const key of Object.keys(a) as (keyof View)[]) result[key] = mix(a[key], b[key], frame - i)
    return result
  }
}

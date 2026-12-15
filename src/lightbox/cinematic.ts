import { fitHead, gate, required, standOff, travel, turn, views, viewsFor, type Axis, type Move, type View } from './camera.ts'
import type { Orientation } from './delivery.ts'
import { scale } from './film.ts'
import { preparation, release, spoutAt, streamDuration } from './prelude.ts'
import { turntable } from './reservoir.ts'
import { dock, type Exchange } from './changer.ts'
import { cues, direct, type Story, type Cue, type Subject } from './story.ts'
import { clamp, ease, mix, visorHeight, type Clock, type Elbow, type PivotPath } from './pivot.ts'
import { height, width } from './sand.ts'

export const cinematicViews = {
  story: 'Story cut',
  arm: 'Arm study',
  detail: 'Sand detail',
}
type CinematicView = keyof typeof cinematicViews
export type CameraSubject = 'pivot' | 'bridge' | 'sand'
export type ShotCue = Cue

const compositions = {
  side: { tilt: 27, z: 3, distance: 56, stop: 6.3, angles: [42, 58] },
  arm: { tilt: 29, z: 5, distance: 70, stop: 5.6, angles: [39, 55, 68] },
  detail: { tilt: 18, z: 4, distance: 40, stop: 4, angles: [12, 32, 52, 64] },
  context: { tilt: 50, z: 2, distance: 82, stop: 8, angles: [12, 28] },
}
// Keep the focus near the grains as the camera moves with the nozzle.
const closeUp = { tilt: 30, distance: 28, lens: 50, stop: 5, z: 0.4, roll: 0 }
// The fastest the close-up camera may travel, in cm per second, before
// the sand streams past too quickly to read. Faster inserts keep the
// ordinary Detail framing.
const followLimit = 25
type Shot = keyof typeof compositions
type Bounds = NonNullable<ReturnType<PivotPath['bounds']>>
const cm = 10 * scale
const panHz = 30

// Show the turntable in one composition. Keep the camera on the
// sockets until the new cartridge has cleared its seat.
export function bowlView(event: Exchange, time: number): View | undefined {
  const dip = event.stops.findIndex(s => s.phase === 'Dip')
  if (dip < 0) return
  const spin = event.stops.findIndex(s => s.phase === 'Rotate')
  const reveal = event.stops[spin > 0 && spin < dip ? spin - 1 : dip - 1].t
  if (event.stops.some(s => s.phase === 'Lock') && time < reveal - 0.22) return
  const { x, y } = turntable
  return {
    ...views.crane, orbit: -8, tilt: 52, stop: 11, distance: 78, lens: 43,
    x: (x - width / 2) / cm, y: (height / 2 - y) / cm, z: 3.2,
  }
}

// Two passes of a centred moving average. Keep the filter in screen seconds,
// even for a multi-minute path condensed to a ten-second film. At a cut the
// camera only knows the marks in its own shot.
function smooth(values: number[], radius: number) {
  const sums = [0]
  for (const value of values) sums.push(sums.at(-1)! + value)
  return values.map((_, i) => {
    const a = Math.max(0, i - radius)
    const b = Math.min(values.length, i + radius + 1)
    return (sums[b] - sums[a]) / (b - a)
  })
}

function pan(values: number[], radius: number) {
  // A rapid traverse can still drag the camera across the tray. Lengthen
  // the averaging window until this axis moves at most 8 cm per second.
  let keys = smooth(smooth(values, radius), radius)
  while (keys.some((v, i) => i && Math.abs(v - keys[i - 1]) * panHz > 8)) {
    radius = Math.ceil(radius * 1.5)
    keys = smooth(smooth(values, radius), radius)
  }
  return (u: number) => {
    const frame = clamp(u) * (keys.length - 1)
    const i = Math.min(keys.length - 2, Math.floor(frame))
    return mix(keys[i], keys[i + 1], frame - i)
  }
}

// Look along the long sweeps so they travel into the picture. Average
// the spout path on the physical pour clock to suppress individual pulses.
export function pourTake(clock: Clock, move: Move, seconds: number, wide: (progress: number) => View, orientation: Orientation = 'portrait') {
  const finish = clock.lead - preparation + release + streamDuration + 0.16
  const start = release / clock.duration
  const end = finish / clock.duration
  const at = (progress: number) => {
    if (progress < start || progress >= end) return wide(progress)
    const time = progress * clock.duration
    const t = clock.pourTime?.(time) ?? time
    let x = 0,
      y = 0
    for (let i = -8; i <= 8; i++) {
      const p = spoutAt(t + i * 0.025)
      x += p.x
      y += p.y
    }
    const view = {
      ...views.crane,
      orbit: 78,
      tilt: 12,
      distance: 54,
      stop: 8,
      x: (x / 17 - width / 2) / cm,
      y: (height / 2 - y / 17) / cm,
      z: 5,
    }
    // Allow a push while keeping the stream inside the square centre crop.
    const camera = travel(view, move, seconds * progress, progress)
    camera.distance = Math.max(orientation === 'landscape' ? 44 : 49, camera.distance)
    return camera
  }
  const shots: Cue[] = [
    { name: 'Pickup', start: 0, end: start },
    { name: 'Pour', start, end },
    { name: 'Reveal', start: end, end: 1 },
  ]
  return Object.assign(at, { shots })
}

// Frame a photo's subject as tightly as it fits, without showing the table
// past the glass. A subject too large for that is cropped around its key
// detail, so a vertical film ends on a face rather than a wide shot.
export function frameSubject({ body, key }: Subject, base: View, spin: number, orientation: Orientation): View {
  const { across, up } = gate(orientation)
  const reach = (half: number, side: number) => (half * base.lens) / (side * 0.94)
  // With the drawing along the tray, the picture's width runs down the glass.
  const [halfX, halfY] = [width / cm / 2, height / cm / 2]
  const [gx, gy] = spin ? [up, across] : [across, up]
  // A centimetre inside the rim, which the tilted view stretches at the top.
  const cover = Math.min(reach(halfX - 1, gx), reach(halfY - 1.5, gy))
  const centre = (b: number[]) => ({ x: (b[0] + b[2] - width) / (2 * cm), y: (height - b[1] - b[3]) / (2 * cm) })
  let aim = centre(body)
  const corners = [[body[0], body[1]], [body[2], body[1]], [body[0], body[3]], [body[2], body[3]]]
  let distance = Math.max(...corners.map(([x, y]) => required({ ...base, ...aim }, x, y, 0, 1.5, orientation)))
  if (distance > cover) {
    distance = cover
    aim = centre(key)
  }
  // Never closer than a close-up of half the glass. A lone figure keeps
  // more of its setting: the fox needs some of its moon.
  const lone = body.every((v, i) => v === key[i])
  distance = Math.max(distance, (lone ? 0.75 : 0.5) * cover)
  // Keep the whole frame on the glass.
  const spanX = (distance * gx * 0.94) / base.lens + 1,
    spanY = (distance * gy * 0.94) / base.lens + 1.5
  return {
    ...base,
    distance,
    x: clamp(aim.x, -Math.max(0, halfX - spanX), Math.max(0, halfX - spanX)),
    y: clamp(aim.y, -Math.max(0, halfY - spanY), Math.max(0, halfY - spanY)),
  }
}

export function cinematicTake(
  path: PivotPath,
  clock: Clock,
  box: Bounds,
  mode: CinematicView,
  elbow: Elbow,
  move: Move,
  seconds: number,
  subject: CameraSubject,
  opening?: (progress: number) => View,
  story?: Story,
  orientation: Orientation = 'portrait',
  axis: Axis = 'across',
) {
  const { duration, firstContact } = clock
  const presets = viewsFor(orientation, axis)
  // A drawing laid along the tray is filmed from its right end.
  const spin = turn(axis)
  const rate = seconds / duration
  const bend = elbow === 'right' ? -1 : 1
  const pivot = subject === 'pivot'
  const centreX = (box.x0 + box.x1 - width) / (2 * cm)
  const centreY = (height - box.y0 - box.y1) / (2 * cm)

  function compose(kind: Shot, start: number, end: number, motion = move) {
    const arm = pivot && kind === 'arm'
    const detail = kind === 'detail'
    const context = kind === 'context'
    const length = end - start
    const screen = length * rate
    const count = Math.max(1, Math.ceil(screen * panHz))
    const poses = Array.from({ length: count + 1 }, (_, i) => path.pose(start + (length * i) / count))
    // Frame both bearings for the arm shot. On the bridge or bare glass,
    // keep the view on the work instead of aiming at an invisible elbow.
    const joint = arm ? 0.4 : 0
    const radius = detail ? 32 : 46
    const x = pan(
      poses.map((p) => (mix(p.x, p.ex, joint) - width / 2) / cm),
      radius,
    )
    const y = pan(
      poses.map((p) => (height / 2 - mix(p.y, p.ey, joint)) / cm),
      radius,
    )
    const { angles, ...settings } = compositions[kind]
    const base = { ...views.crane, ...settings, distance: standOff(settings.distance, orientation), z: pivot ? settings.z : 0 }
    const at = (u: number, orbit: number) => {
      const progress = (start + u * length) / duration
      return travel(
        {
          ...base,
          orbit,
          x: mix(x(u), centreX, context ? 0.32 : 0),
          y: mix(y(u), centreY, context ? 0.32 : 0),
        },
        motion,
        seconds * progress,
        progress,
      )
    }

    // Choose one angle and one camera distance for the whole shot. Check
    // the natural path too, so even very fast time-lapses include the lifts
    // and corners between screen frames. Never zoom in and out per stroke.
    // Face the exposed spring from the opposite side to the feed tube.
    const side = detail && pivot && (mode !== 'story' || path.scout) ? (path.head === 'wheel' ? -1 : 1) : bend
    // A steep side view projects the hopper rim onto the visor even
    // when they clear each other in 3D. Keep both silhouettes on detail cuts.
    const orbits = detail && pivot && path.scout ? [8, 18] : angles
    const candidates = orbits.map((a) => ({ orbit: spin + a * side, widen: 1 }))
    const steps = Math.max(count, Math.ceil(length * 50))
    for (let i = 0; i <= steps; i++) {
      const u = i / steps
      const p = path.pose(start + length * u)
      const margin = Math.max(p.r / cm, subject === 'bridge' ? 5 : 2.5)
      for (const candidate of candidates) {
        const v = at(u, candidate.orbit)
        let distance = required(v, p.x, p.y, 0, margin, orientation)
        if (pivot) distance = Math.max(distance, fitHead(v, p, path.head, path.scout, orientation))
        if (arm) distance = Math.max(distance, required(v, p.ex, p.ey, 258 + p.z, 3, orientation))
        candidate.widen = Math.max(candidate.widen, distance / v.distance)
      }
    }
    const best = candidates.reduce((a, b) => (a.widen <= b.widen ? a : b))
    return (progress: number) => {
      const view = at(clamp((progress * duration - start) / length), best.orbit)
      view.distance *= best.widen
      return view
    }
  }

  // Smooth in screen time so the camera can glide across quick strokes.
  function follow(start: number, end: number, speed: number, push: boolean): ((progress: number) => View) | undefined {
    const portrait = pivot && path.scout
    const length = end - start
    const count = Math.max(2, Math.ceil((length * rate * panHz) / speed))
    const poses = Array.from({ length: count + 1 }, (_, i) => path.pose(start + (length * i) / count))
    // Keep the angle the Detail framing found clear of the arm.
    const orbit = compose('detail', start, end, 'still')((start + end) / 2 / duration).orbit
    const at = (u: number, keys: number[]) => {
      const f = clamp(u) * (keys.length - 1)
      const i = Math.min(keys.length - 2, Math.floor(f))
      return mix(keys[i], keys[i + 1], f - i)
    }
    // Check between frames on accelerated films, as in compose().
    const steps = Math.max(count, Math.ceil(length * 50))
    // Start with a half-second of motion on either side of the tip.
    // Track tighter only when quick strokes would leave the frame.
    for (const window of [16, 10, 6, 3]) {
      const xs = smooth(smooth(poses.map((p) => (p.x - width / 2) / cm), window), window)
      const ys = smooth(smooth(poses.map((p) => (height / 2 - p.y) / cm), window), window)
      // Judge the pace at the 90th percentile, so one quick hop between
      // strokes does not rule out the shot.
      const speeds = xs.slice(1).map((x, i) => Math.hypot(x - xs[i], ys[i + 1] - ys[i]) * panHz).sort((a, b) => a - b)
      if ((speeds[Math.floor(0.9 * (speeds.length - 1))] ?? 0) > followLimit) return
      // Put the focal plane halfway between the eyes and the sand.
      const view = (u: number) => ({
        ...views.crane, ...closeUp, orbit, x: at(u, xs), y: at(u, ys),
        z: portrait ? 7 : pivot ? closeUp.z : 0,
        stop: portrait ? 11 : closeUp.stop,
      })
      // One distance for the whole cut that keeps the tip and the sand it
      // touches in frame.
      let widen = 1
      for (let i = 0; i <= steps; i++) {
        const u = i / steps
        const v = view(u), p = steps === count ? poses[i] : path.pose(start + u * length)
        const margin = Math.max(p.r / cm, 1.2)
        // Let the hopper leave the frame while protecting Mica's face and ears.
        if (portrait) widen = Math.max(widen, required(v, p.x, p.y, visorHeight + 50 + p.z, 3.8, orientation) / v.distance)
        widen = Math.max(
          widen,
          required(v, p.x, p.y, 0, margin, orientation) / v.distance,
          required(v, p.x, p.y, 70 + p.z, 1, orientation) / v.distance,
        )
      }
      if (widen > (portrait ? 2.65 : 2)) continue
      return (progress: number) => {
        const u = (progress * duration - start) / length
        const v = view(u)
        // Ease toward the fitted distance without cropping the contact point.
        v.distance *= widen * (push ? 1 + 0.08 * (1 - ease(u)) : 1)
        return v
      }
    }
  }

  // Cut on the final lift and let the arm fold away in the wide view.
  const reveal = { ...views.crane, orbit: spin, x: centreX, y: centreY, distance: 74, stop: 16 }
  for (const x of [box.x0, box.x1])
    for (const y of [box.y0, box.y1]) reveal.distance = Math.max(reveal.distance, required(reveal, x, y, 0, 1.8, orientation))

  // A photo's reveal pushes in from the whole drawing to its subject.
  const close = story?.subject && frameSubject(story.subject, reveal, spin, orientation)
  const push = (start: number) => {
    const from = start + 0.5 / seconds,
      to = Math.min(1, from + 3.2 / seconds)
    return (p: number) => {
      const u = ease(p, from, to)
      const view = { ...reveal }
      for (const key of Object.keys(view) as (keyof View)[]) view[key] = mix(reveal[key], close![key], u)
      return view
    }
  }

  const generated =
    mode === 'story'
      ? direct(path, clock, seconds, pivot, story?.attention, story?.variation)
      : [
          ...(opening
            ? [
                { name: 'Pickup' as const, start: 0 },
                { name: 'Pour' as const, start: release / duration },
              ]
            : []),
          {
            name: mode === 'arm' ? (pivot ? ('Arm' as const) : ('Side' as const)) : ('Detail' as const),
            start: opening ? firstContact / duration : 0,
          },
          { name: 'Reveal' as const, start: path.lifted / duration },
        ]
  const shots = cues(mode === 'story' && story?.markers ? story.markers : generated)
  const cameras = shots.map(({ name, start, end, move: movement, tool, zoom, stop, orbit, speed }) => {
    const motion = movement ?? move
    const a = start * duration,
      b = end * duration
    let camera: (progress: number) => View
    if (name === 'Pour' && opening) camera = pourTake(clock, motion, seconds, opening, orientation)
    else if (name === 'Pickup' && opening) camera = opening
    else if (name === 'Tool' && tool) {
      const target = dock(tool)
      const event = clock.toolPlan?.exchanges.find(
        (e) => e.to?.attachment === tool && firstContact + e.end >= a && firstContact + e.start <= b,
      )
      const from = event?.from ? dock(event.from.attachment) : target
      const view = {
        ...views.crane,
        orbit: 12,
        tilt: 24,
        stop: 8,
        z: pivot && path.scout ? 6.2 : 4.5,
        distance: Math.max(pivot && path.scout ? 46 : 39, (Math.abs(target.x - from.x) + 220) / (0.36 * cm)),
        x: ((target.x + from.x) / 2 - width / 2) / cm,
        y: (height / 2 - target.y) / cm,
      }
      camera = (p) => {
        const supplies = event && bowlView(event, p * duration - firstContact)
        return travel(supplies ?? view, motion, seconds * p, p)
      }
    } else if (name === 'Reveal' && end < 1 && !story?.markers) {
      // Keep the whole evolving picture in view during a chapter break.
      // Only the closing shot pushes in on the final photo's subject.
      camera = () => presets.crane
    } else if (name === 'Reveal' && close) {
      const framing = push(start)
      camera = (p) => travel(framing(p), movement ?? 'still', seconds * p, p)
    } else if (name === 'Above' || name === 'Low' || name === 'Reveal') {
      const fixed = name === 'Above' ? presets.crane : name === 'Low' ? presets.low : reveal
      camera = (p) => travel(fixed, movement ?? 'still', seconds * p, p)
    } else {
      const kind = name === 'Detail' ? 'detail' : name === 'Wide' ? 'context' : name === 'Side' ? 'side' : 'arm'
      camera = (kind === 'detail' && mode === 'story' && follow(a, b, speed ?? 1, movement !== 'still')) || compose(kind, a, b, motion)
    }
    return (p: number) => {
      const view = camera(p)
      return {
        ...view,
        distance: view.distance / clamp(zoom ?? 1, 0.5, 2),
        orbit: view.orbit + (orbit ?? 0),
        stop: stop || view.stop,
      }
    }
  })
  const take = (progress: number) => {
    const i = shots.findIndex((s) => progress < s.end || s.end === 1)
    const view = cameras[i](progress)
    const { start, end, blend, speed = 1 } = shots[i]
    if (i && blend && progress < start + (blend * speed) / seconds) {
      const prev = cameras[i - 1](start - 1e-8)
      const u = ease(progress, start, Math.min(end, start + (blend * speed) / seconds))
      for (const key of Object.keys(view) as (keyof View)[]) view[key] = mix(prev[key], view[key], u)
    }
    return view
  }
  return Object.assign(take, { shots, generated })
}

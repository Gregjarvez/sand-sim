import { fitHead, gate, required, standOff, travel, turn, views, viewsFor, type Axis, type View } from './camera.ts'
import type { Orientation } from './delivery.ts'
import { scale } from '../tools/film.ts'
import { preparation, release, spoutAt, streamDuration } from '../tools/prelude.ts'
import { turntable } from '../tools/reservoir.ts'
import { dock, type Exchange } from '../tools/changer.ts'
import { cues, direct, followsStory, glide, type Story, type Marker, type Cue, type Move, type Subject } from '../story/story.ts'
import { clamp, ease, mix, visorHeight, type Clock, type Elbow, type PivotPath } from '../robot/pivot.ts'
import { isWork } from '../story/actionCut.ts'
import { scoutPerformance } from '../robot/scout.ts'
import { hopperAt } from '../robot/hopper.ts'
import { portrait } from './portrait.ts'
import { workView } from './workCamera.ts'
import { storyCamera } from './storyCamera.ts'
import { height, width } from '../sand/sand.ts'

export const cinematicViews = {
  story: 'Story cut',
  arm: 'Arm study',
  detail: 'Sand detail',
}
type CinematicView = keyof typeof cinematicViews
export type CameraSubject = 'pivot' | 'bridge' | 'sand'
export type ShotCue = Cue

const compositions = {
  pickup: { tilt: 36, z: 6, distance: 78, stop: 8, angles: [13] },
  pour: { tilt: 12, z: 5, distance: 54, stop: 8, angles: [90] },
  side: { tilt: 27, z: 3, distance: 56, stop: 6.3, angles: [42, 58] },
  arm: { tilt: 29, z: 5, distance: 70, stop: 5.6, angles: [39, 55, 68] },
  detail: { tilt: 18, z: 4, distance: 40, stop: 4, angles: [12, 32, 52, 64] },
  // A wide shot shows the whole table square on. A slight angle only
  // makes the tray look crooked.
  context: { tilt: 50, z: 2, distance: 82, stop: 8, angles: [0] },
}
// Keep the focus near the grains as the camera moves with the nozzle.
const closeUp = { tilt: 30, distance: 28, lens: 50, stop: 5, z: 0.4, roll: 0 }
// The fastest the close-up camera may travel, in cm per second, before
// the sand streams past too quickly to read. Faster inserts keep the
// ordinary Detail framing.
const followLimit = 34
type Shot = keyof typeof compositions
// A camera move and the part of the film it plays over.
type Motion = { move: Move; from: number; to: number; amount: number }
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

  const whole: Motion = { move, from: 0, to: 1, amount: 1 }
  const still: Motion = { ...whole, move: 'still' }
  // A shot's own move plays out within that shot. Below five seconds on
  // screen it covers less ground, so a short insert keeps the same pace.
  function motionOf({ move, start, end, speed = 1 }: Cue): Motion | undefined {
    return move && { move, from: start, to: end, amount: Math.min(1, ((end - start) * seconds) / speed / 5) }
  }
  function carry(view: View, { move, from, to, amount }: Motion, p: number) {
    return travel(view, move, seconds * p, (p - from) / (to - from), amount)
  }

  function compose(kind: Shot, start: number, end: number, motion = whole) {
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
    const storyShot = mode === 'story'
    const insert = storyShot && detail
    const pouring = kind === 'pour'
    const portrait = insert && pivot && path.scout
    // Let the tool move within the frame. Centre the shot on the extent
    // of its work, so dwelling at one end cannot pull the other out of view.
    function target(values: number[], centre: number) {
      if (!storyShot) return pan(values, radius)
      if (context) return () => centre
      let lo = Infinity, hi = -Infinity
      for (const value of values) {
        lo = Math.min(lo, value)
        hi = Math.max(hi, value)
      }
      return () => (lo + hi) / 2
    }
    const x = target(poses.map(p => (mix(p.x, p.ex, joint) - width / 2) / cm), centreX)
    const y = target(poses.map(p => (height / 2 - mix(p.y, p.ey, joint)) / cm), centreY)
    const { angles, ...settings } = compositions[kind]
    const base = insert
      ? { ...views.crane, ...closeUp, z: portrait ? 7 : pivot ? closeUp.z : 0, stop: portrait ? 11 : closeUp.stop }
      : { ...views.crane, ...settings, distance: standOff(settings.distance, orientation), z: pivot ? settings.z : 0 }
    const at = (u: number, orbit: number) => {
      const progress = (start + u * length) / duration
      return carry({ ...base, orbit, x: x(u), y: y(u) }, motion, progress)
    }

    // Choose one angle and one camera distance for the whole shot. Check
    // the natural path too, so even very fast time-lapses include the lifts
    // and corners between screen frames. Never zoom in and out per stroke.
    // Face the exposed spring from the opposite side to the feed tube.
    const side = detail && pivot && (mode !== 'story' || path.scout) ? -hopperAt(path.pose(start)).side : bend
    // A steep side view projects the hopper rim onto the visor even
    // when they clear each other in 3D. Keep both silhouettes on detail cuts.
    const orbits = detail && (insert || (pivot && path.scout)) ? [8, 18] : angles
    const candidates = orbits.map((a) => ({ orbit: pouring ? a : spin + a * side, widen: 1 }))
    const steps = Math.max(count, Math.ceil(length * 50))
    for (let i = 0; i <= steps; i++) {
      const u = i / steps
      const p = path.pose(start + length * u)
      const margin = Math.max(p.r / cm, subject === 'bridge' ? 5 : insert ? 1.2 : 2.5)
      for (const candidate of candidates) {
        const v = at(u, candidate.orbit)
        let distance = required(v, p.x, p.y, 0, margin, orientation)
        if (context && (!i || motion.move !== 'still')) {
          // Keep the emerging drawing as a reference across wide shots.
          for (const x of [box.x0, box.x1])
            for (const y of [box.y0, box.y1]) distance = Math.max(distance, required(v, x, y, 0, 1.8, orientation))
        }
        if (pouring) {
          // Look down the length of each sweep. Protect the falling
          // stream from nozzle to sand.
          distance = Math.max(distance, required(v, p.x, p.y, p.z + 25, 2.5, orientation))
        } else if (insert) {
          // The hopper may leave a close-up. Keep the tip, face and ears.
          distance = Math.max(distance, required(v, p.x, p.y, 70 + p.z, 1, orientation))
          if (portrait) distance = Math.max(distance, required(v, p.x, p.y, visorHeight + 50 + p.z, 3.8, orientation))
        } else if (pivot) distance = Math.max(distance, fitHead(v, p, path.head, path.scout, orientation))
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

  function workAngle(name: Marker['name']) {
    return name === 'Detail' ? 'detail' : name === 'Wide' ? 'context' : name === 'Side' ? 'side' : 'arm'
  }

  // Smooth tracking nozzle close-up in screen time so the camera glides right
  // beside the tip and falling/carved sand grains while keeping Mica's face clear.
  function follow(start: number, end: number, speed: number, push: boolean): ((progress: number) => View) | undefined {
    const portrait = pivot && path.scout
    const length = end - start
    const count = Math.max(2, Math.ceil((length * rate * panHz) / speed))
    const poses = Array.from({ length: count + 1 }, (_, i) => path.pose(start + (length * i) / count))
    // Keep the angle the Detail framing found clear of the arm and hopper.
    const orbit = compose('detail', start, end, still)((start + end) / 2 / duration).orbit
    const at = (u: number, keys: number[]) => {
      const f = clamp(u) * (keys.length - 1)
      const i = Math.min(keys.length - 2, Math.floor(f))
      return mix(keys[i], keys[i + 1], f - i)
    }
    const steps = Math.max(count, Math.ceil(length * 50))
    for (const window of [16, 10, 6, 3]) {
      const xs = smooth(smooth(poses.map((p) => (p.x - width / 2) / cm), window), window)
      const ys = smooth(smooth(poses.map((p) => (height / 2 - p.y) / cm), window), window)
      const speeds = xs.slice(1).map((x, i) => Math.hypot(x - xs[i], ys[i + 1] - ys[i]) * panHz).sort((a, b) => a - b)
      if ((speeds[Math.floor(0.9 * (speeds.length - 1))] ?? 0) > followLimit) return
      const view = (u: number) => ({
        ...views.crane,
        ...closeUp,
        orbit,
        x: at(u, xs),
        y: at(u, ys),
        z: portrait ? 6.2 : pivot ? closeUp.z : 0,
        stop: portrait ? 7.1 : closeUp.stop,
      })
      let widen = 1
      for (let i = 0; i <= steps; i++) {
        const u = i / steps
        const v = view(u), p = steps === count ? poses[i] : path.pose(start + u * length)
        const margin = Math.max(p.r / cm, 1.2)
        // Let the hopper leave the frame while protecting the nozzle tip, grains and Mica's face.
        if (portrait) widen = Math.max(widen, required(v, p.x, p.y, visorHeight + 50 + p.z, 3.8, orientation) / v.distance)
        widen = Math.max(
          widen,
          required(v, p.x, p.y, 0, margin, orientation) / v.distance,
          required(v, p.x, p.y, 70 + p.z, 1, orientation) / v.distance,
        )
      }
      const limit = portrait ? (orientation === 'landscape' ? 3.2 : 2.65) : 2.2
      if (widen > limit) continue
      return (progress: number) => {
        const u = (progress * duration - start) / length
        const v = view(u)
        v.distance *= widen * (push ? 1 + 0.08 * (1 - ease(u)) : 1)
        return v
      }
    }
  }

  // Fit the marks once for the entire film. The machine can leave the
  // picture without pulling the camera away from the drawing.
  function fitDrawing(view: View, margin: number) {
    let distance = view.distance
    for (const x of [box.x0, box.x1])
      for (const y of [box.y0, box.y1])
        distance = Math.max(distance, required(view, x, y, 0, margin, orientation))
    return { ...view, distance }
  }
  const centre = { ...views.crane, orbit: spin, x: centreX, y: centreY, stop: 16 }
  const artwork = fitDrawing({ ...centre, tilt: 80, distance: 44 }, 0.7)
  // A requested move gets one extra allowance for its whole length, so
  // corners stay visible without the camera breathing between strokes.
  function keepDrawing(view: View, motion: Motion) {
    if (motion.move === 'still') return () => view
    const { from, to } = motion
    let widen = 1
    const steps = Math.max(1, Math.ceil(seconds * (to - from) * panHz))
    for (let i = 0; i <= steps; i++) {
      const v = carry(view, motion, mix(from, to, i / steps))
      widen = Math.max(widen, fitDrawing(v, 0.7).distance / v.distance)
    }
    const base = { ...view, distance: view.distance * widen }
    return (p: number) => carry(base, motion, p)
  }
  const artworkAt = keepDrawing(artwork, whole)
  function coversRack(event: Exchange) {
    if (!event.from || !event.to) return false
    const sockets = [dock(event.from.attachment), dock(event.to.attachment)]
    const stops = event.stops.filter(s => s.phase === 'Release' || s.phase === 'Lock')
    return stops.length === 2 && stops.every(stop => {
      const view = artworkAt((firstContact + stop.t) / duration)
      // Leave room around both sockets and the wrist above them. On the
      // wheel head the pouring socket and spindle are offset.
      return sockets.every(p => required(view, p.x, p.y, 96, 2, orientation) <= view.distance) &&
        required(view, stop.x, stop.y, 246, 1.8, orientation) <= view.distance
    })
  }

  // Hold the same frame as the arm clears. Keep the original crane
  // angle on other camera modes and older, explicitly edited tracks.
  const holdArtwork = mode === 'story' && (!story?.markers || story.markers.some(m => m.name === 'Artwork'))
  const reveal = holdArtwork ? artwork : fitDrawing({ ...centre, distance: 74 }, 1.8)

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

  const generated: Marker[] =
    mode === 'story'
      ? direct(path, clock, seconds, pivot, story?.attention, story?.variation, coversRack)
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
  // Keep Artwork, Reveal and smooth Tool transitions on the art-first Story boom,
  // while Pickup, low Pour streams and up-close tracking Detail shots use their
  // dedicated nozzle cameras.
  if (mode === 'story')
    for (const marker of generated)
      if (!marker.insert && !['Pickup', 'Pour', 'Detail'].includes(marker.name)) marker.continuous = true
  const shots = cues(mode === 'story' && story?.markers ? story.markers : generated)
  const continuous = mode === 'story' && shots.some(followsStory)
    ? storyCamera(path, clock, seconds, shots, artwork, box, orientation, pivot) : undefined
  let performance: ReturnType<typeof scoutPerformance> | undefined
  // The angle of the close-up just before, when it cuts straight to the next.
  let previous: { end: number; orbit: number } | undefined
  const cameras = shots.map(shot => {
    const { name, start, end, move: movement, tool, zoom, stop, orbit } = shot
    const own = motionOf(shot)
    const motion = own ?? whole
    const a = start * duration,
      b = end * duration
    let camera: (progress: number) => View
    if (continuous && followsStory(shot)) {
      camera = (p) => {
        const view = travel(continuous(p), move, seconds * p, p)
        if (move === 'still') return view
        // Leave enough room for a requested push or arc at the reveal.
        const u = ease(p, Math.max(0, path.lifted / duration - 2 / seconds), 1)
        view.distance = mix(view.distance, fitDrawing(view, 0.7).distance, u)
        return view
      }
    } else if (name === 'Mica') {
      if (pivot && path.scout) {
        performance ??= scoutPerformance(path, clock)
        const kind = shot.insert && !isWork(shot.insert) ? shot.insert : 'Mica looks'
        const followFace = portrait(path, performance.at, kind, a, b, orientation)
        camera = p => carry(followFace(p * duration), own ?? still, p)
      } else camera = continuous ?? artworkAt
    } else if (pivot && shot.insert && isWork(shot.insert)) {
      const follow = workView(path, shot.insert, a, b, orientation, spin, rate,
        previous?.end === start ? previous.orbit : undefined)
      previous = { end, orbit: follow.orbit }
      camera = p => carry(follow(p * duration), own ?? still, p)
    } else if (mode === 'story' && clock.lead && (name === 'Pickup' || name === 'Pour')) {
      camera = compose(name === 'Pickup' ? 'pickup' : 'pour', a, b, motion)
    } else if (name === 'Pour' && opening) camera = pourTake(clock, motion.move, seconds, opening, orientation)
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
        return carry(supplies ?? view, motion, p)
      }
    } else if (name === 'Reveal' && holdArtwork && movement === undefined) {
      const held = artworkAt(start)
      camera = () => held
    } else if (name === 'Artwork' ||
      (name === 'Reveal' && holdArtwork && (end < 1 || !close || movement !== 'push'))) {
      camera = own ? keepDrawing(artwork, own) : artworkAt
    } else if (name === 'Reveal' && close && (!holdArtwork || movement === 'push')) {
      const framing = push(start)
      // The subject framing already pushes in.
      camera = (p) => carry(framing(p), movement === 'push' ? still : own ?? still, p)
    } else if (name === 'Reveal') {
      camera = keepDrawing(reveal, own ?? still)
    } else if (name === 'Above' || name === 'Low') {
      const fixed = name === 'Above' ? presets.crane : presets.low
      camera = (p) => carry(fixed, own ?? still, p)
    } else {
      const kind = workAngle(name)
      camera = (kind === 'detail' && mode === 'story' && follow(a, b, shot.speed ?? 1, movement !== 'still')) || compose(kind, a, b, motion)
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
    const { start, end, speed = 1 } = shots[i]
    const blend = glide(shots[i])
    // After a cut-out passage the next shot starts clean.
    if (i && blend && !shots[i - 1].out && progress < start + (blend * speed) / seconds) {
      const prev = cameras[i - 1](start - 1e-8)
      const u = ease(progress, start, Math.min(end, start + (blend * speed) / seconds))
      for (const key of Object.keys(view) as (keyof View)[]) view[key] = mix(prev[key], view[key], u)
    }
    return view
  }
  return Object.assign(take, { shots, generated, continuous: !!continuous })
}

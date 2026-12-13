import { fitHead, required, travel, views, type Move, type View } from './camera.ts'
import { scale } from './film.ts'
import { clamp, mix, type Clock, type Elbow, type PivotPath } from './pivot.ts'
import { height, width } from './sand.ts'

export const cinematicViews = {
  story: 'Story cut',
  arm: 'Arm study',
  detail: 'Sand detail',
}
type CinematicView = keyof typeof cinematicViews
export type CameraSubject = 'pivot' | 'bridge' | 'sand'
export type ShotCue = { name: string; start: number; end: number }

const compositions = {
  arm: { tilt: 29, z: 5, distance: 70, stop: 5.6, angles: [39, 55, 68] },
  detail: { tilt: 18, z: 4, distance: 40, stop: 4, angles: [12, 32, 52, 64] },
  context: { tilt: 49, z: 2, distance: 108, stop: 8, angles: [12] },
}
type Shot = keyof typeof compositions
type Bounds = NonNullable<ReturnType<PivotPath['bounds']>>
const cm = 10 * scale
const panHz = 30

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

// Look for a sustained run of nearby marks for the insert. A long lifted
// reach or a sweep across the whole pane is better seen in the wider shots.
function insert(path: PivotPath, start: number, span: number, length: number) {
  let best = Infinity
  let cut = start
  for (let i = 0; i <= 16; i++) {
    const t = start + 0.24 * span + ((0.46 * span - length) * i) / 16
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity
    for (let j = 0; j <= 60; j++) {
      const p = path.spindle(t + (length * j) / 60)
      x0 = Math.min(x0, p.x)
      y0 = Math.min(y0, p.y)
      x1 = Math.max(x1, p.x)
      y1 = Math.max(y1, p.y)
    }
    const spread = Math.hypot(x1 - x0, y1 - y0)
    if (spread < best) {
      best = spread
      cut = t
    }
  }
  return cut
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
) {
  const { duration, firstContact } = clock
  const rate = seconds / duration
  const span = path.lastContact - firstContact
  const bend = elbow === 'right' ? -1 : 1
  const pivot = subject === 'pivot'
  const centreX = (box.x0 + box.x1 - width) / (2 * cm)
  const centreY = (height - box.y0 - box.y1) / (2 * cm)

  function compose(kind: Shot, start: number, end: number) {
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
    const base = { ...views.crane, ...settings, z: pivot ? settings.z : 0 }
    const at = (u: number, orbit: number) => {
      const progress = (start + u * length) / duration
      return travel(
        {
          ...base,
          orbit,
          x: mix(x(u), centreX, context ? 0.55 : 0),
          y: mix(y(u), centreY, context ? 0.55 : 0),
        },
        move,
        seconds * progress,
        progress,
      )
    }

    // Choose one angle and one camera distance for the whole shot. Check
    // the natural path too, so even very fast time-lapses include the lifts
    // and corners between screen frames. Never zoom in and out per stroke.
    // Face the exposed spring from the opposite side to the feed tube.
    const side = detail && pivot ? (path.head === 'wheel' ? -1 : 1) : bend
    const candidates = angles.map((a) => ({ orbit: a * side, widen: 1 }))
    const steps = Math.max(count, Math.ceil(length * 50))
    for (let i = 0; i <= steps; i++) {
      const u = i / steps
      const p = path.pose(start + length * u)
      const margin = Math.max(p.r / cm, subject === 'bridge' ? 5 : 2.5)
      for (const candidate of candidates) {
        const v = at(u, candidate.orbit)
        let distance = required(v, p.x, p.y, 0, margin)
        if (pivot) distance = Math.max(distance, fitHead(v, p, path.head))
        if (arm) distance = Math.max(distance, required(v, p.ex, p.ey, 258 + p.z, 3))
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

  // Cut on the final lift and let the arm fold away in the wide view.
  const reveal = { ...views.crane, x: centreX, y: centreY, distance: 74, stop: 16 }
  for (const x of [box.x0, box.x1])
    for (const y of [box.y0, box.y1]) reveal.distance = Math.max(reveal.distance, required(reveal, x, y, 0, 1.8))

  // The same cut list drives playback, export and the shot buttons.
  const shots: (ShotCue & { at: (progress: number) => View })[] = []
  const add = (name: string, end: number, at: (progress: number) => View) => {
    shots.push({ name, start: shots.at(-1)?.end ?? 0, end: end / duration, at })
  }
  if (opening) add('Pour', firstContact, opening)
  function draw(kind: Shot, end: number) {
    const start = (shots.at(-1)?.end ?? 0) * duration
    const name = kind === 'arm' ? (pivot ? 'Arm' : 'Side') : kind === 'detail' ? 'Detail' : 'Wide'
    add(name, end, compose(kind, start, end))
  }
  if (mode === 'story' && span * rate >= 8) {
    const length = Math.min(0.22 * span, 2.7 / rate)
    const cut = insert(path, firstContact, span, length)
    draw('arm', cut)
    draw('detail', cut + length)
    draw('context', path.lifted)
  } else {
    draw(mode === 'story' ? 'detail' : mode, path.lifted)
  }
  add('Reveal', duration, () => ({ ...reveal }))
  const take = (progress: number) => (shots.find((s) => progress < s.end) ?? shots.at(-1)!).at(progress)
  return Object.assign(take, { shots: shots.map(({ name, start, end }) => ({ name, start, end })) })
}

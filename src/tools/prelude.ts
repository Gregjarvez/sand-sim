import type { ToolPlan } from './changer.ts'
import type { DialPlan } from './dial.ts'
import { bowl, home, left, scale, top, type FilmScore, type Material, type Scoop } from './film.ts'
import type { gestures, Pose } from './gesture.ts'
import { width, height } from '../sand/sand.ts'

type Motion = ReturnType<typeof gestures>
type Preparation = Pose & { scoop: Scoop }
const mix = (a: number, b: number, f: number) => a + (b - a) * f
const clamp = (x: number) => Math.max(0, Math.min(1, x))
function ease(t: number, begin: number, end: number) {
  const u = clamp((t - begin) / (end - begin))
  return u * u * u * (10 + u * (6 * u - 15))
}

// The artist carries one cupped handful across the tray in overlapping arcs.
// These are the centres of the fans on the glass, in actual glass pixels.
// More knots at the turns keep the wrist moving while the forearm reverses.
const path = [
  [107, 74],
  [595, 63],
  [1073, 79],
  [1183, 149],
  [989, 231],
  [523, 274],
  [185, 251],
  [100, 324],
  [362, 414],
  [782, 433],
  [1122, 414],
  [1216, 512],
  [918, 590],
  [471, 622],
  [180, 618],
  [121, 711],
  [389, 807],
  [832, 823],
  [1163, 815],
  [1273, 856],
]
export const pickupEnd = 1.36
export const release = 1.91
export const streamDuration = 4.61
const finish = release + streamDuration
export const preparation = finish + 1.07

function fan(u: number) {
  const n = path.length - 1
  const t = n * clamp(u)
  const i = Math.min(n - 1, Math.floor(t))
  const a = path[Math.max(0, i - 1)],
    b = path[i],
    c = path[i + 1],
    d = path[Math.min(n, i + 2)]
  const k = t - i
  function axis(j: number) {
    const v = 0.5 * (c[j] - a[j])
    const w = 0.5 * (d[j] - b[j])
    return b[j] + k * (v + k * (3 * (c[j] - b[j]) - 2 * v - w + k * (v + w + 2 * (b[j] - c[j]))))
  }
  return { x: axis(0), y: axis(1) }
}

// The aperture stays ahead of the stream in the overhead projection. The
// wrist rises during the wide throws and rolls back as the fingers empty.
export function stream(u: number) {
  const wrist = fan(u)
  const phase = 9.8 * Math.PI * u
  const z = 216 + 41 * Math.sin(phase - 0.4) + 15 * Math.sin(17 * u) - 23 * u
  // Throw across the palm. The gap between the stream and the hand
  // remains visible from overhead even on a fast rightward sweep.
  const reach = (gap: number, distance: number) => distance * Math.tanh(Math.max(0, gap - 18) / distance)
  const x = wrist.x + reach(width - wrist.x, 100 + 32 * Math.cos(phase + 0.8))
  const y = wrist.y + reach(height - wrist.y, 122 + 28 * Math.sin(phase))
  const fall = Math.sqrt((2 * z) / (9810 * scale))
  // Grains inherit some lateral wrist speed after leaving the fingers.
  const centre = fan(u + (0.51 * fall) / streamDuration)
  // A changing pinch breaks the release up into overlapping ribbons.
  const pulse = Math.sin(92 * u + 1.4 * Math.sin(22 * u)) + 0.6 * Math.sin(179 * u + 7 * u * u)
  centre.x += 8 * pulse + 5 * Math.sin(55 * u)
  centre.y += 10 * Math.cos(60 * u - 0.7) + 5 * Math.sin(124 * u)
  const flow =
    ease(u, 0, 0.021) *
    (1 - ease(u, 0.968, 1)) *
    (0.76 + 0.081 * Math.sin(phase + 1.9) + 0.113 * pulse + 0.036 * Math.sin(247 * u))
  return { x, y, z, centre, fall, flow }
}

// Where the spout stands as it releases the sand that will land in the
// middle of the fan one fall later, at a time on the film's clock.
export function spoutAt(t: number) {
  const u = (t - release) / streamDuration
  return stream(clamp(u - stream(clamp(u)).fall / streamDuration)).centre
}

const dish = { x: bowl.x - left, y: bowl.y - top }
const here = stream(0)
const end = stream(1)
const startTangent = stream(0.001)
const endTangent = stream(0.999)

export function scooped(t: number) {
  return ease(t, 0.91, pickupEnd)
}

// The last third of the bowl motion happens after pickup as the loose
// bank slips back into the hollow.
export function bowlProgress(t: number) {
  return (2 * scooped(t) + ease(t, pickupEnd, 1.98)) / 3
}

function lifting(t: number) {
  return 1 - 0.98 * ease(t, 0.705, 1.02) * (1 - ease(t, 1.15, 1.55))
}

function handPath(t: number, target: Pose) {
  if (t < 0.91) {
    const u = ease(t, 0, 0.91)
    const arc = 4 * u * (1 - u)
    return {
      x: mix(home.x + 43, dish.x - 46, u) - 128 * arc,
      y: mix(height + 80, dish.y + 23, u) + 57 * arc,
    }
  }
  if (t < release) {
    const close = scooped(t)
    const u = ease(t, 1.17, release)
    // Match the velocity of the first and last throws when entering and
    // leaving the sweep. A stop at either join reads as a dropped frame.
    const lead = (u ** 3 * (t - release)) / (0.001 * streamDuration)
    return {
      x: mix(dish.x - 46 + close * 51, here.x, u) + lead * (startTangent.x - here.x),
      y: mix(dish.y + 23, here.y, u) + lead * (startTangent.y - here.y) + 29 * Math.sin(Math.PI * u),
    }
  }
  if (t <= finish) return stream((t - release) / streamDuration)
  const u = ease(t, finish, preparation)
  const arc = 4 * u * (1 - u)
  const carry = ((1 - u) ** 3 * (t - finish)) / (0.001 * streamDuration)
  return {
    x: mix(end.x, target.x, u) + carry * (end.x - endTangent.x) + 50 * arc,
    y: mix(end.y, target.y, u) + carry * (end.y - endTangent.y) - 34 * arc,
  }
}

function pickup(t: number, target: Pose): Preparation {
  const p = handPath(t, target)
  const previous = handPath(t - 0.065, target)
  const next = handPath(t + 0.065, target)
  const elbow = handPath(t - 0.081, target)
  const u = clamp((t - release) / streamDuration)
  const lift = lifting(t)
  const close = scooped(t)
  const throwAt = stream(u)
  const speed = Math.hypot(next.x - previous.x, next.y - previous.y) / 130
  const opening = clamp(throwAt.flow * (0.36 + 0.64 * speed))
  const tip =
    ease(t, release - 0.23, release + 0.18) * (1 - ease(t, finish - 0.05, finish + 0.4)) * (0.58 + 0.42 * opening)
  // Tuck the fingertips inside the rim, close around the sand and only
  // unseal the pinch once the last throw is underway.
  const curl =
    0.11 +
    0.24 * (1 - close) * ease(t, 0.42, 0.86) +
    close * (0.86 - 0.09 * u - 0.145 * tip * opening) -
    0.45 * ease(t, finish - 0.18, finish + 0.06)
  const clearance = 48 * ease(t, 1.15, 1.55) * (1 - ease(t, 1.55, release))
  const open = ease(t, finish + 0.04, preparation - 0.04)
  const fade = (v: number, goal: number) => mix(v, goal, open)
  const rest = ease(t, preparation - 0.16, preparation)
  return {
    ...target,
    x: p.x,
    y: p.y,
    vx: mix((next.x - previous.x) / 130, target.vx, rest),
    vy: mix((next.y - previous.y) / 130, target.vy, rest),
    dx: fade(p.x - (previous.x + next.x) / 2, target.dx),
    dy: fade(p.y - (previous.y + next.y) / 2, target.dy),
    elbowX: mix(elbow.x, target.elbowX, rest),
    elbowY: mix(elbow.y, target.elbowY, rest),
    grip: fade(0.53, target.grip),
    palm: fade(0.45, target.palm),
    follow: target.follow.map((goal) => fade(0.6 - curl * 0.35, goal)),
    precision: fade(0, target.precision),
    radius: fade(46, target.radius),
    lift: fade(lift, target.lift),
    hover: fade(lift, target.hover),
    load: fade((1 - lift) * 0.82, target.load),
    scoop: {
      blend: 1 - open,
      tip,
      curl,
      gather: ease(t, 0.31, 0.74) * (1 - ease(t, 1.15, 1.61)),
      bowl: bowlProgress(t),
      height: (mix(78, throwAt.z, lift) + clearance) / scale,
    },
  }
}

export function pickupLoad(t: number) {
  // The fingertips are inside the sand for only part of the wrist dip.
  const pressure = ease(t, 0.9, 1.015) * (1 - ease(t, 1.19, 1.32))
  return pressure * (0.37 + 0.61 * Math.sin(Math.PI * scooped(t)))
}

// A pour-only clip can be made from Fresh sand. Its hand lifts out of
// frame where a drawing would otherwise make its first approach.
const leave = {
  x: home.x + 93,
  y: height + 220,
  palm: 0,
  precision: 0,
  radius: 14,
  lift: 1,
  load: 0,
  follow: [0.4, 0.42, 0.35, 0.3],
  hover: 1,
  grip: 0,
  dx: 0,
  dy: 0,
  vx: 0,
  vy: 0,
  elbowX: home.x + 93,
  elbowY: height + 220,
}

// Seconds the arm takes to fold back behind the rack after its last stop.
export const retreatTime = 1.4

export function timeline(
  motion: Motion,
  withPour: boolean,
  pivot = false,
  feed = 1,
  toolPlan?: ToolPlan,
  // A visit to the lightbox's knobs after the drawing, in seconds from
  // the first contact, and the time it adds to the film.
  dial?: DialPlan,
  extra = 0,
  // Visits that turn only the GLOW knob, at the opening and the reveal.
  glow: DialPlan[] = [],
) {
  // Change the length of the sweep while preserving pickup, settling,
  // and the complete drawing. All pour consumers share the same clock.
  const rate = pivot && withPour ? Math.max(0.5, Math.min(1.5, feed)) : 1
  const shift = streamDuration / rate - streamDuration
  const lead = withPour ? preparation + shift : 0
  function pourTime(t: number) {
    if (rate === 1 || t <= release) return t
    return t < finish + shift ? release + (t - release) * rate : t - shift
  }
  const startsAtBowl = toolPlan?.bridge && toolPlan.exchanges[0] && !toolPlan.exchanges[0].from
  const firstContact = lead + (pivot || startsAtBowl ? 0 : motion.intro)
  const target = motion.pose(-motion.intro) ?? leave
  // The rack sequence includes the final return. Leave a short still hold,
  // after the arm has folded back behind the rack.
  const span = motion.samples.at(-1)?.t ?? 0
  const away = pivot && toolPlan && !toolPlan.bridge ? retreatTime : 0
  const drawing = toolPlan ? toolPlan.end + 1.6 + away : pivot ? Math.max(span + 1.6, span / 0.864) : motion.duration
  // Unscheduled motion already includes its final hold in motion.duration.
  const hold = toolPlan || pivot ? motion.samples.at(-1)?.hold ?? 0 : 0
  const duration = lead + (motion.samples.length ? drawing + hold + extra : 1)
  function pose(t: number): Pose | undefined {
    if (t < 0) return
    if (t < lead) return pickup(t, target)
    if (toolPlan?.bridge) {
      const visit = toolPlan.at(t - firstContact)
      if (visit) {
        const { x, y, z, nozzle } = visit.pose
        const contact = visit.pose.phase === 'Lower' ? visit.event.to : visit.event.from
        return {
          ...leave, x, y, outlet: nozzle, serviceHeight: z,
          bladeAngle: contact?.tool === 'palm' ? contact.angle : undefined,
          lift: visit.event.from?.hold ? Math.min(1, z / 46) : leave.lift,
        }
      }
    }
    return motion.pose(t - lead - (startsAtBowl ? 0 : motion.intro))
  }
  function score(material: Material, prelude: FilmScore['prelude']): FilmScore {
    return {
      material,
      refills: toolPlan?.tank.visits,
      clicks: dial?.clicks.length || glow.some(v => v.clicks.length)
        ? [...(toolPlan?.clicks ?? []), ...(dial?.clicks ?? []), ...glow.flatMap(v => v.clicks)].sort((a, b) => a - b)
        : toolPlan?.clicks,
      duration,
      firstContact,
      samples: motion.samples,
      prelude: withPour ? (t) => prelude(pourTime(t)) : () => ({ scoop: 0, flow: 0, impact: 0 }),
    }
  }
  return { duration, firstContact, lead, pourTime, pose, score, toolPlan, dial, glow }
}

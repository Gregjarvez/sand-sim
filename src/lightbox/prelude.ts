import { bowl, type FilmScore, type Material, type Scoop } from './film.ts'
import type { gestures, Pose } from './gesture.ts'
import { width, height } from './sand.ts'

type Motion = ReturnType<typeof gestures>
type Preparation = Pose & { scoop: Scoop }
const mix = (a: number, b: number, f: number) => a + (b - a) * f
const clamp = (x: number) => Math.max(0, Math.min(1, x))
function ease(t: number, begin: number, end: number) {
  const u = clamp((t - begin) / (end - begin))
  return u * u * u * (10 + u * (6 * u - 15))
}

// The artist carries one cupped handful down the tray in overlapping arcs.
// These are the centres of the fans on the glass, in actual glass pixels.
// More knots at the turns keep the wrist moving while the forearm reverses.
const path = [
  [121, 140],
  [404, 93],
  [729, 116],
  [804, 220],
  [672, 340],
  [355, 403],
  [126, 369],
  [68, 477],
  [246, 609],
  [531, 638],
  [762, 610],
  [826, 754],
  [624, 868],
  [320, 916],
  [122, 909],
  [82, 1046],
  [264, 1188],
  [565, 1211],
  [790, 1199],
  [838, 1270],
]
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
  const z = 190 + 23 * Math.sin(phase - 0.4) + 13 * Math.sin(17 * u) - 24 * u
  const x = wrist.x + 81 + 13 * Math.cos(phase + 0.8)
  const y = wrist.y + 61 + 9 * Math.sin(phase)
  // At the scale of the rig one millimetre is 2.2 pixels.
  const fall = Math.sqrt((2 * z) / (9810 * 2.2))
  // Grains inherit some lateral wrist speed after leaving the fingers.
  const centre = fan(u + (0.56 * fall) / streamDuration)
  const flow =
    ease(u, 0, 0.045) *
    (1 - ease(u, 0.928, 1)) *
    (0.81 + 0.115 * Math.sin(phase + 1.9) + 0.041 * Math.sin(113 * u) + 0.031 * Math.sin(259 * u))
  return { x, y, z, centre, fall, flow }
}

const dish = { x: bowl.x - (1080 - width) / 2, y: bowl.y - (1920 - height) / 2 }
const here = stream(0)
const end = stream(1)
const startTangent = stream(0.001)
const endTangent = stream(0.999)

export function scooped(t: number) {
  return ease(t, 0.91, 1.36)
}

function lifting(t: number) {
  return 1 - 0.98 * ease(t, 0.58, 0.96) * (1 - ease(t, 1.15, 1.57))
}

function handPath(t: number, target: Pose) {
  if (t < 0.91) {
    const u = ease(t, 0, 0.91)
    const arc = 4 * u * (1 - u)
    return {
      x: mix(1200, dish.x - 29, u) - 128 * arc,
      y: mix(1440, dish.y - 19, u) + 57 * arc,
    }
  }
  if (t < release) {
    const close = scooped(t)
    const u = ease(t, 1.17, release)
    // Match the velocity of the first and last throws when entering and
    // leaving the sweep. A stop at either join reads as a dropped frame.
    const lead = (u ** 3 * (t - release)) / (0.001 * streamDuration)
    return {
      x: mix(dish.x - 29 + close * 51, here.x, u) + lead * (startTangent.x - here.x),
      y: mix(dish.y - 19 + close * 49, here.y, u) + lead * (startTangent.y - here.y) + 29 * Math.sin(Math.PI * u),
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
  const tip =
    ease(t, release - 0.23, release + 0.18) *
    (1 - ease(t, finish - 0.05, finish + 0.4)) *
    (0.85 + 0.15 * stream(u).flow)
  const curl = 0.11 + close * (0.86 - 0.35 * u - 0.17 * tip) - 0.29 * ease(t, finish - 0.03, finish + 0.26)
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
    scoop: { blend: 1 - open, tip, curl },
  }
}

const silent = { scoop: 0, flow: 0, impact: 0 }
function activity(t: number) {
  if (t < 0.75 || t > finish + 0.25) return silent
  const scoop = (1 - lifting(t)) * (0.37 + 0.61 * Math.sin(Math.PI * scooped(t)))
  const u = (t - release) / streamDuration
  const flow = stream(u).flow
  const impact = stream(u - stream(clamp(u)).fall / streamDuration).flow
  return { scoop, flow, impact }
}

// A pour-only clip can be made from Fresh sand. Its hand lifts out of
// frame where a drawing would otherwise make its first approach.
const leave = {
  x: 1250,
  y: 1630,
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
  elbowX: 1250,
  elbowY: 1630,
}

export function timeline(motion: Motion, withPour: boolean) {
  const lead = withPour ? preparation : 0
  const firstContact = lead + motion.intro
  const target = motion.pose(-motion.intro) ?? leave
  const duration = lead + (motion.samples.length ? motion.duration : 1)
  function pose(t: number): Pose | undefined {
    if (t < 0) return
    if (t < lead) return pickup(t, target)
    return motion.pose(t - lead - motion.intro)
  }
  function score(material: Material): FilmScore {
    return {
      material,
      duration,
      firstContact,
      samples: motion.samples,
      prelude: withPour ? activity : () => silent,
    }
  }
  return { duration, firstContact, lead, pose, score }
}

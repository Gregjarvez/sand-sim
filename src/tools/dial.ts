import { backlight, defaultHue, defaultTint, type Backlight } from '../sand/backlight.ts'
import { height, width } from '../sand/sand.ts'

// The lightbox's control deck sits in front of the near rail, to the right
// of the middle, within reach of the pivot arm. Positions are the centres
// of the knobs in glass pixels, y down.
export const deck = { x0: width - 520, x1: width + 51, y0: height + 51, y1: height + 186, top: 22 }
export const knobs = {
  hue: { x: width - 168, y: height + 118, radius: 34, height: 26 },
  tint: { x: width - 330, y: height + 118, radius: 24, height: 22 },
  // Local light, between the power switch and the tint knob. Shown and
  // visited only when local light is on.
  glow: { x: width - 405, y: height + 118, radius: 19, height: 20 },
} as const
export type Knob = keyof typeof knobs
// The knob turns 300° from end stop to end stop.
export const sweep = (300 * Math.PI) / 180
export const knobAngle = {
  hue: (hue: number) => (hue / 360) * sweep,
  tint: (tint: number) => (tint / 100) * sweep,
  glow: (glow: number) => glow * sweep,
}

export type Light = { hue: number; tint: number }
export const opening: Light = { hue: defaultHue, tint: defaultTint }
export const cues = { none: 'Hold this light', opening: 'Dial it in before drawing', reveal: 'Dial it in at the reveal' } as const
export type Cue = keyof typeof cues

type Point = { x: number; y: number; z: number }
export type DialPose = Point & {
  lock: number
  phase: 'Approach' | 'Seat' | 'Lock' | 'Turn' | 'Release' | 'Lift' | 'Park'
  // Which knob the chuck holds and how far through its turn it is.
  knob?: Knob
  turn: number
}
type Stop = DialPose & { t: number }

// Wrist heights. The open jaws straddle the knob's coupling and stop just
// over its cap.
const seat = (name: Knob) => deck.top + knobs[name].height - 20.5,
  above = 96
const flight = (a: Point, b: Point) => 0.24 + Math.hypot(a.x - b.x, a.y - b.y) / 1350
export const turnTime = { hue: 1.9, tint: 1.2, glow: 1.8 }

// The visit runs the same way whichever colour is chosen, so the film's
// length never depends on the dial. Times are seconds from `start`.
export function dialVisit(start: number, park: Point, robot = true, names: Knob[] = ['hue', 'tint']) {
  const stops: Stop[] = []
  let t = start
  let lock = 0
  let knob: Knob | undefined
  let turn = 0
  const stop = (at: Point, dt: number, phase: Stop['phase']) => {
    t += dt
    stops.push({ x: at.x, y: at.y, z: at.z, t, phase, lock, knob, turn })
  }
  const clicks: number[] = []
  const turns: { knob: Knob; start: number; end: number }[] = []
  stop(park, 0, 'Lift')
  stop({ ...park, z: above }, 0.25, 'Lift')
  for (const name of names) {
    const k = knobs[name]
    const over = { x: k.x, y: k.y, z: above },
      seated = { x: k.x, y: k.y, z: seat(name) }
    knob = undefined
    turn = 0
    stop(over, flight(stops.at(-1)!, over), 'Approach')
    stop(seated, 0.34, 'Seat')
    knob = name
    lock = 1
    stop(seated, 0.2, 'Lock')
    clicks.push(t)
    turns.push({ knob: name, start: t, end: t + turnTime[name] })
    turn = 1
    stop(seated, turnTime[name], 'Turn')
    lock = 0
    stop(seated, 0.18, 'Release')
    clicks.push(t)
    stop(over, 0.26, 'Lift')
  }
  knob = undefined
  turn = 0
  stop({ ...park, z: above }, flight(stops.at(-1)!, park), 'Park')
  stop(park, 0.28, 'Park')
  // Without a machine on the table the knobs are motorised and turn on
  // their own at the same moments.
  return { start, end: t, stops: robot ? stops : [], clicks: robot ? clicks : [], turns }
}
export type DialPlan = ReturnType<typeof dialVisit>

const smooth = (u: number) => u * u * u * (10 + u * (6 * u - 15))

// Where the wrist is during the visit, evaluated without state so that a
// seek lands on the same pose as playback.
export function dialAt(plan: DialPlan, t: number): DialPose | undefined {
  const { stops } = plan
  if (!stops.length || t < plan.start || t > plan.end) return
  const next = stops.findIndex((s) => s.t > t)
  const i = next < 0 ? stops.length - 1 : Math.max(1, next)
  const a = stops[i - 1],
    b = stops[i]
  const f = smooth(Math.min(1, Math.max(0, (t - a.t) / Math.max(1e-6, b.t - a.t))))
  const mix = (x: number, y: number) => x + (y - x) * f
  return {
    x: mix(a.x, b.x),
    y: mix(a.y, b.y),
    z: mix(a.z, b.z),
    lock: mix(a.lock, b.lock),
    phase: b.phase,
    knob: b.phase === 'Turn' || b.phase === 'Release' ? b.knob : a.knob,
    turn: b.phase === 'Turn' ? f : b.knob ? 1 : 0,
  }
}

// The light the knobs set at a moment of the film. Before the visit the
// table opens in warm white; each knob sweeps its value through the turn.
export function lightAt(plan: DialPlan | undefined, t: number, target: Light): Light {
  if (!plan) return target
  const progress = (knob: Knob) => {
    const turn = plan.turns.find((x) => x.knob === knob)!
    return smooth(Math.min(1, Math.max(0, (t - turn.start) / (turn.end - turn.start))))
  }
  const h = progress('hue'),
    s = progress('tint')
  return {
    hue: opening.hue + (target.hue - opening.hue) * h,
    tint: opening.tint + (target.tint - opening.tint) * s,
  }
}

// Where the GLOW knob stands: low at the opening, at its working mark
// after the first visit and fully up after the second, each eased over
// its turn. The knob value runs from 0 to 1 over the knob's sweep.
export const glowMarks = [0.15, 0.55, 0.9]
export function glowKnob(visits: DialPlan[], t: number) {
  let value = glowMarks[0],
    step = 0
  for (const visit of visits)
    for (const turn of visit.turns) {
      if (turn.knob !== 'glow') continue
      const u = smooth(Math.min(1, Math.max(0, (t - turn.start) / (turn.end - turn.start))))
      value += (glowMarks[Math.min(glowMarks.length - 1, ++step)] - glowMarks[step - 1]) * u
    }
  return value
}

// Reuse the target's own lamp colour whenever the light has settled, so
// the sand is only relit while a knob is actually turning.
export function lampAt(plan: DialPlan | undefined, t: number, target: Light, lamp: Backlight): Backlight {
  if (!plan || t >= plan.turns.at(-1)!.end) return lamp
  const light = lightAt(plan, t, target)
  if (t <= plan.turns[0].start) return openingLamp
  return backlight(Math.round(light.hue * 4) / 4, Math.round(light.tint * 4) / 4)
}
const openingLamp = backlight(opening.hue, opening.tint)

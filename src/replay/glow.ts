import { glowKnob, glowMarks, type DialPlan } from '../tools/dial.ts'
import { evenLight, type GlowField, type Pool } from '../sand/localLight.ts'
import { width } from '../sand/sand.ts'

// Local light under and over the glass, as on a zoned LED panel behind a
// diffuser. Every change is a soft Gaussian pool or the level of the whole
// table, eased over seconds, so nothing ever traces the drawing's outlines.
export const sources = {
  off: 'Even light',
  glass: 'Under-glass glow',
  lamp: 'Mica’s work lamp',
  both: 'Glow and lamp',
} as const
export type GlowSource = keyof typeof sources
export type GlowSettings = {
  source: GlowSource
  // 0 to 1. The default 0.4 keeps every change within about 20%.
  strength: number
  // Pool width at half height, as a share of the tray's width.
  pool: number
}
export const defaultGlow: GlowSettings = { source: 'off', strength: 0.4, pool: 0.2 }

type Box = number[]
export type GlowFilm = {
  duration: number
  firstContact: number
  // The final lift, when the reveal begins.
  lifted: number
  // The GLOW turns, in seconds from the first contact.
  visits: DialPlan[]
  // Where sand is going down at a film time, if anywhere, and how surely:
  // the weight fades the pool in and out instead of switching it.
  tool: (time: number) => { x: number; y: number; weight?: number } | undefined
  // When drawing starts: the first falling sand or the first contact.
  start: number
  subject?: { body: Box; key: Box }
  // When the held-back detail starts to land.
  keyStart?: number
}

export { evenLight, type GlowField, type Pool }
const none: Pool = [0, 0, 1, 0]
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const ease = (t: number, a: number, b: number) => {
  const u = clamp((t - a) / (b - a))
  return u * u * (3 - 2 * u)
}
const centre = (b: Box) => [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2]

// The light at a moment of the film. Fades last 1 to 2.5 seconds.
export function glowField(settings: GlowSettings, film: GlowFilm, time: number): GlowField {
  const { source, strength: s, pool } = settings
  if (source === 'off' || s <= 0) return evenLight
  const glass = source === 'glass' || source === 'both',
    lamp = source === 'lamp' || source === 'both'
  // How far the knob has come from its opening mark to its working mark,
  // and from there to the reveal.
  const knob = glowKnob(film.visits, time - film.firstContact)
  const up = clamp((knob - glowMarks[0]) / (glowMarks[1] - glowMarks[0]))
  const turn = film.visits.at(-1)?.turns.find(t => t.knob === 'glow')
  const second = film.visits.length > 1 && turn ? film.firstContact + turn.start : Infinity
  // The swell behind the subject takes about two seconds from the turn.
  const swell = ease(time, second, second + 2.2)
  const dim = 1 - 0.35 * s
  const settle = ease(time, film.duration - 2.5, film.duration)
  let level = (dim + (1 - dim) * up) * (1 - 0.4 * s * swell)
  level += (dim - level) * settle
  const fade = 1 - settle
  // The pool behind the tool, between the first sand and the last lift.
  const working = ease(time, film.start, film.start + 1) * (1 - ease(time, film.lifted, film.lifted + 1.2))
  const sigma = (pool * width) / 2.355
  let trail = none
  let work = none
  if (working > 0) {
    let x = 0,
      y = 0,
      n = 0,
      sure = 0
    for (let k = 1; k <= 5; k++) {
      const p = film.tool(time - 0.12 * k)
      if (!p) continue
      x += p.x
      y += p.y
      n++
      sure += (p.weight ?? 1) / 5
    }
    if (n && glass) trail = [x / n, y / n, sigma, 0.4 * s * working * fade * sure]
    const here = film.tool(time)
    if (here && lamp) work = [here.x, here.y, 0.6 * sigma, 0.9 * s * working * fade * (here.weight ?? 1)]
  }
  let behind = none,
    hold = none
  if (glass && film.subject) {
    const { body, key } = film.subject
    const [bx, by] = centre(body),
      [kx, ky] = centre(key)
    // Wider than the subject, so its edges never show as a halo.
    const reach = 0.42 * Math.max(body[2] - body[0], body[3] - body[1])
    behind = [bx, by, reach * (0.8 + 0.25 * swell), 1.1 * s * swell * fade]
    // At most a tenth darker, released over two seconds as it lands.
    const release = film.keyStart === undefined ? 1 : ease(time, film.keyStart, film.keyStart + 2)
    const depth = Math.min(0.1, 0.25 * s) * (1 - release)
    if (depth > 0) hold = [kx, ky, 0.5 * Math.max(key[2] - key[0], key[3] - key[1]), -depth]
  }
  return { level, pools: [trail, behind, hold], lamp: work }
}

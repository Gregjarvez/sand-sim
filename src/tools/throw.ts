import { fallTime, type Contact } from './gesture.ts'
import { scale } from './film.ts'
import { flight } from './quill.ts'

// The outlet of an open pour, as far above the glass as sand falls in time.
export const pourHeight = 0.5 * 9810 * scale * fallTime ** 2

// Sand leaves the outlet with the speed of the arm and keeps it through
// the fall. It lands still moving, slides across the polished glass and
// slows under a steady rolling friction, in pixels per second squared.
export const friction = 3800

// Where and when a dose meets the glass. It has `lag` seconds before the
// outlet passes its resting place, and `run` seconds to slide there.
// `vx` and `vy` are the speed that it kept from the arm on the way down.
export type Landing = { at: number; x: number; y: number; lag: number; run: number; fall?: number; vx?: number; vy?: number }

// The marks say where the sand must come to rest. Work back to the throw
// that carries it there: the gate leads the mark on a straight pass, and
// waits for the arm at a start or a corner, where nothing can be thrown.
export function landings(samples: Contact[]): (Landing | undefined)[] {
  let opened = 0,
    first = 0,
    straight = 0,
    k = 0,
    last = 0
  return samples.map((s, i) => {
    if (s.action !== 'pour') return
    const fall = s.guided ? flight : fallTime
    if (s.start || s.resume !== undefined) {
      opened = last = s.resume ?? s.t
      first = straight = k = i
    }
    const from = (j: number) => (j > first || !samples[j].start ? { ...samples[j - 1], t: j > first ? samples[j - 1].t : opened } : samples[j])
    while (straight < i && Math.cos(s.heading - samples[straight].heading) < 0.9) straight++
    const before = from(i)
    const speed = s.t > before.t ? Math.hypot(s.x - before.x, s.y - before.y) / (s.t - before.t) : 0
    const turned = straight > first ? samples[straight].t : opened
    const at = (last = Math.max(last, turned + fall, s.t - speed / (2 * friction)))

    // Follow the dose from the moving outlet down to the glass.
    const release = at - fall
    while (k < i && samples[k].t < release) k++
    const a = from(k),
      b = samples[k]
    const dt = b.t - a.t
    const vx = dt > 0 ? (b.x - a.x) / dt : 0,
      vy = dt > 0 ? (b.y - a.y) / dt : 0
    const v = Math.hypot(vx, vy)
    let x = a.x + vx * (release - a.t + fall),
      y = a.y + vy * (release - a.t + fall)
    // A braking arm can throw a little past the mark. Friction only ever
    // slows a grain, so never let one slide back.
    const ahead = v && ((s.x - x) * vx + (s.y - y) * vy) / v
    if (ahead < 0) {
      x += (ahead * vx) / v
      y += (ahead * vy) / v
    }
    const run = v && Math.min(0.45, (2 * Math.hypot(s.x - x, s.y - y)) / v)
    return { at, x, y, lag: Math.min(0.24, Math.max(0, s.t - at)), run, fall, vx, vy }
  })
}

import type { Scene } from './composition.ts'
import type { FilmScore } from './film.ts'
import type { Contact } from './gesture.ts'
import { clamp, mix, type Clock, type PivotPath } from './pivot.ts'

// A detailed picture takes the arm about twenty minutes. A film of several
// plays the drawing as a time-lapse and its pauses in real time, so each
// scene fits a chosen length without losing a single mark.
export const sceneLengths = [15, 30, 60, 120]
export const defaultSceneLength = 30

type Timed = Scene & { from: number; until: number; reveal: number }
const least = 5
const bins = 48

// Maps the machine's own clock to the screen. Both run from 0 to 1.
export function filmPace(scenes: Timed[], samples: Contact[], firstContact: number, duration: number, length: number) {
  if (!scenes.length || !samples.length) return
  // The opening runs in real time up to the first contact.
  const opening = firstContact + samples[0].t
  const source = [0, opening], screen = [0, opening]
  const add = (span: number, seconds: number) => {
    if (span <= 0) return
    source.push(source.at(-1)! + span)
    screen.push(screen.at(-1)! + seconds)
  }
  let k = 1
  for (const { from, until } of scenes) {
    const start = source.at(-1)!
    const step = (from * duration - start) / bins
    if (step > 0) {
      // Broad pours and sweeps change the picture most, so they get more of
      // the scene than the fine marks, which far outnumber them.
      const weights = Array<number>(bins).fill(0)
      for (; k < samples.length && firstContact + samples[k].t <= from * duration; k++) {
        const bin = clamp(Math.floor((firstContact + samples[k].t - start) / step), 0, bins - 1)
        weights[bin] += (samples[k].t - samples[k - 1].t) * Math.sqrt(samples[k].r)
      }
      const floor = weights.reduce((a, b) => a + b) / bins / 4 || 1
      let left = Math.max(least, length - (until - from) * duration)
      // Nothing plays slower than the arm drew it. Share what that frees.
      const spans = Array<number>(bins).fill(0)
      let open = weights.map((_, i) => i)
      while (open.length && left > 1e-9) {
        const total = open.reduce((sum, i) => sum + Math.max(floor, weights[i]), 0)
        const full = open.filter(i => (left * Math.max(floor, weights[i])) / total >= step)
        if (!full.length) {
          for (const i of open) spans[i] = (left * Math.max(floor, weights[i])) / total
          break
        }
        for (const i of full) spans[i] = step
        left -= full.length * step
        open = open.filter(i => !spans[i])
      }
      for (const span of spans) add(step, Math.max(span, step * 1e-4))
    }
    add(until * duration - source.at(-1)!, until * duration - source.at(-1)!)
  }
  add(duration - source.at(-1)!, duration - source.at(-1)!)
  const seconds = screen.at(-1)!
  // Short drawings already fit.
  if (seconds > duration - 0.01) return
  function map(a: number[], b: number[], value: number) {
    if (value <= 0) return 0
    if (value >= a.at(-1)!) return b.at(-1)!
    let lo = 0, hi = a.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (a[mid] <= value) lo = mid
      else hi = mid
    }
    return mix(b[lo], b[hi], (value - a[lo]) / (a[hi] - a[lo]))
  }
  const toScreen = (p: number) => p >= 1 ? 1 : map(source, screen, p * duration) / seconds
  const toSource = (p: number) => p >= 1 ? 1 : map(screen, source, p * seconds) / duration
  const at = (time: number) => map(source, screen, time)
  type Span = { start: number; end?: number }
  const convert = (to: (p: number) => number) => <T extends Span>(cue: T): T =>
    ({ ...cue, start: to(cue.start), ...(cue.end !== undefined && { end: to(cue.end) }) })
  return {
    seconds, toScreen, toSource,
    onScreen: convert(toScreen),
    onSource: convert(toSource),
    scenes: scenes.map(s => ({ ...s, from: toScreen(s.from), until: toScreen(s.until) })),
    // The machine as a camera sees it on the screen clock.
    path: (path: PivotPath): PivotPath => ({
      ...path,
      pose: (t, lift) => path.pose(toSource(t / seconds) * duration, lift),
      spindle: t => path.spindle(toSource(t / seconds) * duration),
      rests: path.rests.map(at),
      lastContact: at(path.lastContact),
      lifted: at(path.lifted),
      approval: at(path.approval),
      parked: at(path.parked),
    }),
    clock(clock: Clock): Clock {
      const first = at(clock.firstContact)
      const local = (t: number) => at(clock.firstContact + t) - first
      const contact = (c?: Contact) => c && (c.parkedAt === undefined ? c : { ...c, parkedAt: local(c.parkedAt) })
      const plan = clock.toolPlan
      return {
        ...clock, duration: seconds, firstContact: first, lead: at(clock.lead),
        toolPlan: plan && {
          ...plan, end: local(plan.end),
          exchanges: plan.exchanges.map(e => ({
            ...e, start: local(e.start), cleared: local(e.cleared), end: local(e.end),
            from: contact(e.from), to: contact(e.to), stops: e.stops.map(s => ({ ...s, t: local(s.t) })),
          })),
        },
      }
    },
    // Enough of the score to place and describe shots in screen time.
    score(score: FilmScore): FilmScore {
      const first = at(score.firstContact)
      const every = Math.ceil(score.samples.length / 47)
      const last = score.samples.length - 1
      return {
        ...score, duration: seconds, firstContact: first,
        samples: score.samples.filter((_, i) => i % every === 0 || i === last)
          .map(s => ({ ...s, t: at(score.firstContact + s.t) - first })),
      }
    },
  }
}
export type Pace = ReturnType<typeof filmPace>

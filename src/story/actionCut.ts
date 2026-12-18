import type { Tool } from '../tools/changer.ts'
import { scale } from '../tools/film.ts'
import type { Clock, PivotPath, Spindle } from '../robot/pivot.ts'
import { randomSource, width } from '../sand/sand.ts'
import type { Marker } from './story.ts'

export const inserts = {
  'Tool lock': 'Tool',
  Deposit: 'Detail',
  'Fine line': 'Detail',
  Cleanup: 'Detail',
  Carve: 'Detail',
  'Mica wakes': 'Mica',
  'Mica looks': 'Mica',
  'Mica smiles': 'Mica',
} as const
type Insert = keyof typeof inserts
export type Portrait = Extract<Insert, `Mica ${string}`>
export type Work = Exclude<Insert, Portrait>
type Cut = { from: number; to: number; insert: Insert; tool?: Tool }
export function isWork(insert: Insert): insert is Work {
  return inserts[insert] !== 'Mica'
}
export const working = (p: Spindle) => !!p.flow || (!p.nozzle && !!p.pressure && p.z <= 0.03)

// How much faster than life the film plays a bed being laid.
export const preparing = 2

// Passes that lay a bed of sand right across the tray: preparation, not
// detail. The film may hurry through them on the whole drawing.
export function preparation(path: PivotPath, clock: Clock) {
  const { firstContact } = clock
  const exchanges = clock.toolPlan?.exchanges ?? []
  return exchanges.flatMap((event, i) => {
    if (!event.to || detail(event.to.attachment) !== 'Deposit') return []
    const begin = firstContact + event.end
    const finish = exchanges[i + 1] ? firstContact + exchanges[i + 1].start : path.lastContact
    let left = Infinity, right = -Infinity
    for (let t = begin; t < finish; t += 0.1) {
      const p = path.spindle(t)
      if (!working(p)) continue
      left = Math.min(left, p.x)
      right = Math.max(right, p.x)
    }
    return right - left >= 0.75 * width ? [{ begin, finish }] : []
  })
}

export function hasChapters(markers: Marker[]) {
  return markers.some((s, i) => s.name === 'Reveal' && i < markers.length - 1)
}

export function detail(tool: Tool): Exclude<Work, 'Tool lock'> {
  if (tool === 'suction') return 'Cleanup'
  if (tool === 'diffuser' || tool === 'gravel') return 'Deposit'
  if (tool === 'precision' || tool === 'micro') return 'Fine line'
  return 'Carve'
}

// Pacing of the coverage, in screen seconds. A close-up stays with the
// work long enough to read, and after a run of them the film returns to
// the whole drawing so the viewer knows where the mark sits.
const pace = {
  close: { Deposit: 4.4, Cleanup: 4.4, 'Fine line': 5.8, Carve: 5.4 } satisfies Record<Exclude<Work, 'Tool lock'>, number>,
  shortest: 2,
  brief: 1.2,
  longest: 8,
  run: 13,
  wide: 3,
  // The longest the viewer goes without the whole drawing.
  away: 9,
  join: 0.6,
  // The tool leaves the work when it travels this many centimetres dry
  // for longer than a traverse, or pauses.
  traverse: 0.7,
  reach: 8,
  pause: 2.5,
  // The least contact a close-up of separate marks shows.
  wet: 0.35,
}

// Sample the real tool path at screen cadence and cover the pass with
// close-ups that open as the tool lands and cut as it lifts. A dry
// traverse goes back to the drawing, and so does every long run of
// close-ups. Two close-ups in a row cut from one angle to another. A pass
// opens on the drawing when the viewer has not seen it for a while.
function passage(
  plan: { path: PivotPath; rate: number; focus: (p: Spindle) => number; variation: number; seen: number },
  tool: Tool,
  begin: number,
  finish: number,
  earliest: number,
  prepare = false,
): Cut[] {
  const { path, rate, focus, variation } = plan
  const hz = 30 * rate
  const first = Math.max(begin, earliest)
  if (finish <= first) return []
  const count = Math.ceil((finish - first) * hz)
  const spots = Array.from({ length: count + 1 }, (_, i) => path.spindle(first + i / hz))
  const active = spots.map(working)
  const time = (i: number) => Math.min(finish, first + i / hz)
  const frames = (seconds: number) => Math.round(seconds * 30)
  // A gate pulsing mid-sweep draws one dotted line. Only a longer dry
  // swing splits the work into separate bursts.
  const flowing = active.slice()
  for (let i = 0, last = -1; i <= count; i++) {
    if (!active[i]) continue
    if (last >= 0 && i - last <= frames(pace.traverse)) flowing.fill(true, last, i)
    last = i
  }
  const wet = (a: number, b: number) => flowing.slice(a, b).filter(Boolean).length / Math.max(1, b - a)
  const random = randomSource(Math.imul(variation + 1, 2654435761) ^ Math.round(begin * 1000))
  const jitter = () => variation ? random() - 0.5 : 0
  const insert = detail(tool)
  const landing = (i: number) => {
    while (i <= count && !active[i]) i++
    return i
  }
  // Where the tool next leaves the work: it lifts and travels away, or
  // pauses. A gate closing mid-sweep keeps the same close-up.
  const far = pace.reach * 10 * scale
  function dry(i: number) {
    for (let run = 0; i <= count; i++) {
      run = active[i] ? 0 : run + 1
      if (!run) continue
      const lift = spots[i - run + 1], p = spots[i]
      if (run > frames(pace.pause) || (run > frames(pace.traverse) && Math.hypot(p.x - lift.x, p.y - lift.y) > far))
        return i - run + 1
    }
    return count + 1
  }
  // A short pass is one close-up, if there is enough work to read.
  if ((finish - first) * rate < pace.shortest) {
    const from = Math.max(begin, time(landing(0)) - 0.12 / rate)
    return active.some(Boolean) && (finish + 0.2 - from) * rate >= pace.brief ? [{ insert, from, to: finish + 0.2, tool }] : []
  }
  const cuts: Cut[] = []
  const establish = (first - plan.seen) * rate > pace.away ? frames(pace.wide) : 0
  // The drawing stays on screen between close-ups. Only a stretch long
  // enough to read counts as seeing it.
  const rest = (from: number, to: number) => {
    to = Math.min(to, count)
    if (to - from >= frames(pace.wide) * 0.8) plan.seen = time(to)
  }
  let i = landing(establish), run = 0, joined = false, covered = 0
  rest(0, i)
  while (i <= count) {
    // A hop between small marks stays in one close-up until it can be read.
    let stop = dry(i)
    // Not when the tool mostly swings with its valve shut.
    for (let next = landing(stop); stop - i < frames(pace.shortest) && next <= count &&
      next - stop <= frames(pace.pause) && wet(i, dry(next)) >= pace.wet; next = landing(stop)) stop = dry(next)
    // A valve that opens only in short bursts gets a look at each burst.
    if (wet(i, stop) < pace.wet) {
      stop = i
      while (stop <= count && flowing[stop]) stop++
    }
    if (stop - i < frames(pace.shortest)) {
      // A lone burst between long swings, as on an orbit with its valve
      // mostly shut: a brief look centred on the sand, never on the dry nozzle.
      const pad = Math.max(0.45, (pace.brief - (stop - i) / 30) / 2) / rate
      const from = Math.max(begin, cuts.at(-1)?.to ?? begin, time(i) - pad)
      const to = Math.min(finish + 0.2, time(stop) + pad)
      const centred = from - (time(i) - pad) < 0.15 / rate
      if (centred && (to - from) * rate >= pace.brief) {
        cuts.push({ insert, from, to, tool })
        covered = stop
        i = landing(stop + frames(pace.wide * (1 + 0.3 * jitter())))
      } else i = landing(stop)
      rest(covered, i)
      run = 0
      joined = false
      continue
    }
    // An unhurried shot, longer on the subject, that ends as the tool lifts.
    const target = frames(pace.close[insert] * (0.95 + 0.25 * focus(spots[i]) + 0.3 * jitter()))
    let end = Math.min(stop, i + target)
    if (stop > end && stop - end < frames(pace.shortest) && stop - i <= frames(pace.longest)) end = stop
    else if (stop > end) {
      let merit = -Infinity
      const aim = end
      for (let j = Math.max(i + frames(pace.shortest), aim - frames(1.2)); j <= Math.min(stop, aim + frames(1.2)); j++) {
        const value = Number(active[j - 1] && !active[j]) - (0.6 * Math.abs(j - aim)) / frames(1.2)
        if (value > merit) { merit = value; end = j }
      }
    }
    const from = joined ? cuts.at(-1)!.to : Math.max(begin, time(i) - 0.12 / rate)
    // At the end of the pass, stay until the grains have landed.
    cuts.push({ insert, from, to: end > count ? finish + 0.2 : time(end), tool })
    // Show the bed being laid once, then let the drawing take the rest.
    if (prepare) {
      if ((finish - cuts.at(-1)!.to) * rate / preparing >= pace.wide * 0.8) plan.seen = finish
      return cuts
    }
    covered = end
    run += (end - i) / 30
    // Cut straight to another angle while the work carries on, and follow
    // a hop to the next mark. After a long run or a pause, hold the drawing
    // long enough to read it.
    const next = landing(end)
    joined = run < pace.run && next <= count && next - end <= frames(next < stop ? pace.join : pace.pause)
    if (joined) i = next
    else {
      i = landing(end + frames(pace.wide * (1 + 0.3 * jitter())))
      rest(end, i)
      run = 0
    }
  }
  return cuts
}

export function actionCut(
  base: Marker[],
  path: PivotPath,
  clock: Clock,
  rate: number,
  focus: (p: Spindle) => number,
  variation: number,
) {
  const { firstContact, duration } = clock
  const exchanges = clock.toolPlan!.exchanges
  const plan = { path, rate, focus, variation, seen: firstContact }
  const beds = preparation(path, clock)
  const cuts: Cut[] = []
  const firstLock = exchanges[0].stops.find(s => s.phase === 'Lock')
  if (firstLock) {
    const at = firstContact + firstLock.t
    const from = Math.max(firstContact, at - 0.56)
    const start = firstContact + exchanges[0].start
    if (path.scout && (from - start) * rate > 0.45) cuts.push({ insert: 'Mica wakes', from: start, to: from })
    cuts.push({ insert: 'Tool lock', from, to: at + 0.42, tool: exchanges[0].to?.attachment })
  }
  for (const [i, event] of exchanges.entries()) {
    if (!event.to) continue
    const tool = event.to.attachment
    const begin = firstContact + event.end
    const finish = exchanges[i + 1] ? firstContact + exchanges[i + 1].start : path.lastContact
    const last = cuts.at(-1)
    const earliest = last ? last.to + 2.3 / rate : firstContact
    // A quick swap can stay on the drawing. That counts as seeing it.
    const under = base.findLast(m => m.start * duration < begin)
    const shown = Math.max(under ? under.start * duration : begin, last?.to ?? firstContact)
    if ((under?.name === 'Artwork' || under?.name === 'Reveal') && (begin - shown) * rate >= pace.wide * 0.8)
      plan.seen = begin
    cuts.push(...passage(plan, tool, begin, finish, earliest, beds.some(b => b.begin === begin)))
  }
  if (path.scout) {
    // Photograph the existing reactions only in gaps, after the sand has settled.
    const tail = cuts.at(-1)?.to ?? 0
    let next = firstContact + 6 / rate
    for (const event of exchanges) {
      const lock = event.stops.find(s => s.phase === 'Lock')
      if (!lock || !event.from || !event.to) continue
      const ready = event.from.parkedAt === undefined ? event.cleared : event.from.parkedAt + (event.from.hold ?? 0)
      const time = firstContact + lock.t
      const from = time - 1.06,
        to = time + 0.41
      if (
        from < next ||
        to > path.lifted - 5 / rate ||
        from < firstContact + ready ||
        cuts.some(e => e.from < to + 0.65 / rate && e.to > from - 0.65 / rate)
      )
        continue
      cuts.push({ insert: 'Mica looks', from, to })
      next = to + 18 / rate
    }
    const from = tail >= path.lastContact + 0.14 ? tail : Math.max(tail, path.lifted)
    const to = Math.min(path.approval + 1.1, duration - 2 / rate)
    if ((to - from) * rate > 0.9) cuts.push({ insert: 'Mica smiles', from, to })
  }

  // Keep the prepared-bed opening, chapter holds and the reveal. Resume
  // the underlying boom at the end of each insert, even across a tool swap.
  const result: Marker[] = []
  let i = 0
  function resume(until: number) {
    while (i < base.length && base[i].start < until) result.push(base[i++])
  }
  cuts.sort((a, b) => a.from - b.from)
  for (const [index, { from, to, insert, tool }] of cuts.entries()) {
    resume(from / duration)
    result.push({ start: from / duration, name: inserts[insert], insert, tool })
    while (i < base.length && base[i].start <= to / duration) i++
    if (to >= duration || cuts[index + 1]?.from === to) continue
    // A lock can end a few frames before the rack marker does. The two
    // context views share a boom, so keep just one editable boundary.
    const next = base[i]
    const imminent = next && (next.start * duration - to) * rate < 0.4
    const underlying = imminent && next.name !== 'Tool' ? base[i++] : base[i - 1]
    result.push({ ...underlying, start: to / duration })
  }
  resume(1)
  // A flash of the drawing between two shots reads as a glitch. The rack
  // takes it, or a close-up waits for the tool or watches it leave. Mica's
  // portraits keep their moment.
  const flash = 1.6 / rate / duration
  const rack = (shot: Marker) => shot.name === 'Tool' && !shot.insert
  const close = (shot: Marker) => shot.name === 'Detail' && !!shot.insert
  for (let k = result.length - 2; k > 0; k--) {
    const shot = result[k], before = result[k - 1], after = result[k + 1]
    if (shot.name !== 'Artwork' || after.start - shot.start >= flash) continue
    if (rack(after) || (!rack(before) && close(after))) after.start = shot.start
    else if (!rack(before) && !close(before)) continue
    result.splice(k, 1)
  }
  return result
}

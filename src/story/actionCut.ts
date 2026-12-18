import type { Tool } from '../tools/changer.ts'
import { scale } from '../tools/film.ts'
import type { Clock, PivotPath, Spindle } from '../robot/pivot.ts'
import { randomSource } from '../sand/sand.ts'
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

export function hasChapters(markers: Marker[]) {
  return markers.some((s, i) => s.name === 'Reveal' && i < markers.length - 1)
}

export function detail(tool: Tool): Work {
  if (tool === 'suction') return 'Cleanup'
  if (tool === 'diffuser' || tool === 'gravel') return 'Deposit'
  if (tool === 'precision' || tool === 'micro') return 'Fine line'
  return 'Carve'
}

// Sample the real tool path at screen cadence. On multi-scene boards a
// single attachment can stay on the arm for a minute. Score successive
// stretches independently so the best mark doesn't monopolise the pass.
function passage(
  plan: { path: PivotPath; rate: number; focus: (p: Spindle) => number; variation: number; linked: boolean },
  tool: Tool,
  begin: number,
  finish: number,
  earliest: number,
): Cut[] {
  const { path, rate, focus, variation, linked } = plan
  const hz = 30 * rate
  if ((finish - begin) * rate < 0.55 || finish < earliest) return []
  const count = Math.ceil((finish - begin) * hz)
  const samples = Array.from({ length: count }, (_, i) => {
    const p = path.spindle(begin + i / hz)
    return { x: p.x, y: p.y, active: working(p), focus: focus(p) }
  })
  const random = randomSource(Math.imul(variation, 2654435761) ^ Math.round(begin * 1000))
  const insert = detail(tool)
  // Short handles keep fast lateral travel out of the static lens fit.
  const { lead, tail, frames, lengthWeight, spreadWeight } = linked
    ? { lead: 0.07, tail: 0.1, frames: 25, lengthWeight: 0.7, spreadWeight: 0.037 }
    : { lead: 0.16, tail: 0.24, frames: 33, lengthWeight: 0.42, spreadWeight: 0.026 }
  const minimum = Math.min(count, frames)
  const threshold = insert === 'Fine line' ? 0.2 : 0.38
  function strongest(start: number, end: number, brief = false) {
    let best: { merit: number; from: number; to: number } | undefined
    for (let i = start; i < end; i += brief ? 1 : 3) {
      const from = begin + i / hz - lead
      if (from < earliest || !samples[i].active) continue
      let work = 0,
        interest = 0,
        left = Infinity,
        right = -Infinity,
        top = Infinity,
        bottom = -Infinity
      for (let j = i; j < Math.min(count, i + (brief ? 30 : 96)); j++) {
        const p = samples[j]
        work += Number(p.active)
        interest += p.focus
        left = Math.min(left, p.x)
        right = Math.max(right, p.x)
        top = Math.min(top, p.y)
        bottom = Math.max(bottom, p.y)
        const n = j - i + 1
        if (n < (brief ? 8 : minimum) || !p.active) continue
        // A fine nozzle makes clusters of dots. Require visible flow and
        // bound both ends by contact, even when the gate pulses between them.
        if (brief && (work < 6 || work / n < 0.5)) continue
        if (!brief && work / n < 0.54 && !(linked && work >= 9 && work / n >= threshold)) continue
        const spread = Math.hypot(right - left, bottom - top) / (10 * scale)
        const landed = !samples[i - 1]?.active
        const settled = !samples[j + 1]?.active
        const merit =
          work / n +
          Math.min(n / 75, 1) * lengthWeight -
          spreadWeight * spread +
          0.13 * Number(landed) +
          0.13 * Number(settled) +
          interest / n +
          (variation ? random() * 0.25 : 0)
        if (!best || merit > best.merit) best = { merit, from, to: Math.min(begin + j / hz + tail, finish + 0.2) }
      }
    }
    return best
  }

  // Rank starts about six seconds at a time. Let the work cross a
  // window boundary and keep at least three seconds of context after it.
  const windows = linked ? Math.max(1, Math.round(count / (30 * 6))) : 1
  const cuts: Cut[] = []
  for (let w = 0; w < windows; w++) {
    const start = Math.floor(count * w / windows), end = Math.floor(count * (w + 1) / windows)
    // A variable-flow orbit can cross unchanged sand with its valve shut.
    // Try a shorter burst bounded by real contacts before staying wide.
    const best = strongest(start, end) ?? (linked && strongest(start, end, true))
    if (best) {
      cuts.push({ insert, from: best.from, to: best.to, tool })
      earliest = best.to + 3 / rate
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
  const plan = { path, rate, focus, variation, linked: hasChapters(base) }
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
    // A long opening sweep and tiny outlines can share a nozzle. Give
    // the sweep a chance at a full close-up before scoring the finer work.
    const opening = !plan.linked && i === 0 && event.to.grip === 'stream' && event.to.r === 0
    const next = opening ? path.samples.find(s => s.start && s.t > event.end) : undefined
    const select = (end: number) => passage(plan, tool, begin, end, earliest)
    const sweep = next && select(Math.min(finish, firstContact + next.t))
    cuts.push(...(sweep?.length ? sweep : select(finish)))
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
  return result
}

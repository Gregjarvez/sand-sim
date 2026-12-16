import type { Film, Frame } from '../ai/review.ts'
import { underInterface } from '../ai/review.ts'

type Span = { from: number; to: number }
type Shot = Film['shots'][number]
export type Box = [number, number, number, number]
export type Measurement = Pick<Frame, 'drawing' | 'pip'> & {
  eyes?: Box
  change: number
  contrast?: number
}
export type Finding = Span & {
  time: number
  title: string
  reason: string
  evidence?: number[]
  box?: Box
  protected?: 'Shot' | 'Hold'
}
const mid = (s: Span) => (s.from + s.to) / 2
const overlaps = (a: Span, b: Span) => a.from < b.to && b.from < a.to
const percent = (n: number) => Math.round(100 * n) + '%'
const intentional = (s: Shot) => s.name === 'Mica' || s.name === 'Reveal'
const around = (s: Shot) => [s.from - 0.04, mid(s), s.to + 0.04]

// All intervals use the film clock, including time added by acting beats.
export function reviewPlan(film: Film) {
  const shots = film.shots.length ? film.shots : [{ name: 'Film', from: 0, to: film.runtime }]
  const holds = [...film.beats, ...(film.holds ?? []), ...(film.outlines ?? [])]
  const protectedTime = (span: Span) => holds.some(h => overlaps(span, h))
  const end = Math.max(0, film.runtime - 0.05)
  const times = new Set([end, ...holds.map(mid)])
  const passages = shots.map(shot => {
    const t = mid(shot), length = shot.to - shot.from
    times.add(t)
    const cuts = !shot.continuous && !intentional(shot) && !protectedTime(shot) && length < 0.7 &&
      shot.from >= 0.04 && shot.to <= film.runtime - 0.04 ? around(shot) : []
    for (const time of cuts) times.add(time)
    if (length >= 1.8 && !intentional(shot)) {
      const count = Math.ceil(length / 0.5)
      for (let i = 0; i <= count; i++) times.add(shot.from + 0.02 + i * (length - 0.04) / count)
    }
    return { shot, t, cuts }
  })
  return { film, passages, protectedTime, end, times: [...times].sort((a, b) => a - b) }
}

// Keep one previous luma plane regardless of film length. The scanner also
// calls difference directly for the three frames straddling a short insert.
export function luma(data: Uint8ClampedArray) {
  const pixels = new Uint8Array(data.length / 4)
  for (let i = 0; i < pixels.length; i++)
    pixels[i] = Math.round(0.2126 * data[i * 4] + 0.7152 * data[i * 4 + 1] + 0.0722 * data[i * 4 + 2])
  return pixels
}

export function difference(a: Uint8Array, b: Uint8Array) {
  let sum = 0
  for (let i = 0; i < a.length; i++) sum += Math.abs(a[i] - b[i])
  return sum / a.length / 255
}

export function contrast(pixels: Uint8Array, width: number, box: Box) {
  const bins = new Uint32Array(256)
  let count = 0
  for (let y = Math.max(0, Math.floor(box[1] * pixels.length / width)); y < Math.min(1, box[3]) * pixels.length / width; y++)
    for (let x = Math.max(0, Math.floor(box[0] * width)); x < Math.min(1, box[2]) * width; x++) {
      bins[pixels[y * width + x]]++
      count++
    }
  if (count <= 250) return
  function quantile(p: number) {
    let n = 0
    for (let i = 0; i < bins.length; i++) {
      n += bins[i]
      if (n >= p * count) return i
    }
    return 255
  }
  return quantile(0.95) - quantile(0.05)
}

export function diagnose(
  { film, passages, times, end, protectedTime }: ReturnType<typeof reviewPlan>,
  samples: Map<number, Measurement>,
  jumps: Map<number, number>,
  { vertical, scout }: { vertical: boolean; scout: boolean },
) {
  const rows: Finding[] = []
  if (vertical && film.firstSand > 2) rows.push({
    from: 0, to: film.firstSand, time: film.firstSand, title: 'Late first contact',
    reason: 'Sand reaches the glass ' + film.firstSand.toFixed(2) + 's into the opening. Check the first two seconds on a phone.',
  })
  let index = 0
  for (const { shot, t, cuts } of passages) {
    const { from, to, name, label } = shot
    const sample = samples.get(t)!
    const add = (title: string, reason: string, box?: Box) => rows.push({ from, to, time: t, title, reason, box })
    const jump = jumps.get(t) ?? 0
    if (cuts.length && jump > 0.1) rows.push({
      from, to, time: t, evidence: cuts, title: 'Abrupt cutaway',
      reason: (to - from).toFixed(2) + 's on ' + (label ?? name) + '. Average brightness changes by at least ' +
        percent(jump) + ' at both cuts. Check whether the insert interrupts the gesture.',
    })
    if (name === 'Mica' && scout) {
      const { pip, eyes } = sample
      if (!pip || (eyes && (eyes[0] < 0 || eyes[1] < 0 || eyes[2] > 1 || eyes[3] > 1)))
        add('Visor cropped', 'The projected eye area extends outside the delivery frame.', eyes)
      else if (pip.width < 0.07)
        add('Small portrait', 'Mica fills only ' + percent(pip.width) + ' of the frame width.', eyes)
      else if (vertical && underInterface(pip.x, pip.y))
        add('Visor under controls', 'The caption or playback controls may cover Mica on a phone.', eyes)
    }
    if (name === 'Reveal' && sample.contrast !== undefined && sample.contrast < 24)
      add('Low contrast', 'The middle 90% of drawing brightness spans just ' + sample.contrast +
        ' of 255 levels. Below 24, sand and glass can blend together.', sample.drawing?.box)
    if (intentional(shot)) {
      rows.push({ from, to, time: t, title: label ?? name, protected: 'Shot',
        reason: name === 'Mica' ? 'A portrait gives Mica time to react. The stillness check skips it.'
          : 'The drawing can rest during the reveal. The scan still checks contrast.' })
      continue
    }
    // A hold between samples also breaks a still run, even if no sample lands in it.
    while (index < times.length && times[index] < from) index++
    let start = index
    for (; index < times.length && times[index] < to; index++) {
      const next = times[index + 1]
      if (next < to && samples.get(next)!.change < 0.003 && !protectedTime({ from: times[index], to: next })) continue
      const span = times[index] - times[start]
      if (span >= 1.75 && index - start >= 4) {
        const time = times[Math.floor((start + index) / 2)]
        rows.push({ from: times[start], to: times[index], time, title: 'Little movement',
          evidence: [times[start], time, times[index]],
          reason: (index - start + 1) + ' samples across ' + span.toFixed(2) +
            's each change by less than 0.30%. Check whether the pause belongs here.' })
      }
      start = index + 1
    }
  }
  for (const hold of film.holds ?? []) rows.push({ ...hold, protected: 'Hold', time: mid(hold),
    reason: 'Mica parks between scenes. The stillness check skips this planned hold.' })
  for (const outline of film.outlines ?? []) rows.push({
    ...outline, time: mid(outline), title: 'Silhouette', protected: 'Shot',
    reason: 'New edges and contrast have held long enough to see the shape. The camera widens before the final detail.',
  })
  if (!film.holds?.length) {
    for (const { shot, t } of passages) {
      if (shot.name !== 'Detail' || film.outlines?.some(o => o.from <= t && t < o.to)) continue
      rows.push({ from: shot.from, to: shot.to, time: t, title: shot.label ?? 'Detail', protected: 'Shot',
        reason: 'This close-up shows the working end of the tool. The full drawing only needs to fit in the reveal.' })
    }
  }
  const last = samples.get(end)!
  if (last.drawing && last.drawing.visible < 0.92) rows.push({
    from: end, to: film.runtime, time: end, title: 'Drawing cropped', box: last.drawing.box,
    reason: 'The last frame includes ' + percent(last.drawing.visible) + ' of sampled points across the drawing bounds.',
  })
  if (!rows.length) rows.push({
    from: Math.max(0, film.runtime - 1), to: film.runtime, time: end, title: 'Final frame', protected: 'Shot',
    reason: 'Check the last frame in the selected delivery crop.',
  })
  return rows.sort((a, b) => a.time - b.time)
}

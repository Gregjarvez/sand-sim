import { maxBeats, sliceBeats, type Beat } from '../robot/acting.ts'
import { clamp } from '../robot/pivot.ts'
import { cues, type Angle, type Cue, type Marker } from './story.ts'

// Edits to the film's cut. Each takes a list of markers and returns a new
// one, so both timelines share the same undo and the same rules.
export const kinds = { art: 'Artwork', detail: 'Close-ups', tool: 'Tool', mica: 'Mica', reveal: 'Reveals' } as const
export type Kind = keyof typeof kinds
export function kindOf(name: Angle): Kind {
  if (name === 'Detail') return 'detail'
  if (name === 'Mica') return 'mica'
  if (name === 'Reveal') return 'reveal'
  return name === 'Tool' || name === 'Arm' || name === 'Pickup' || name === 'Pour' ? 'tool' : 'art'
}
export const labelOf = (shot: Marker): string => shot.insert ?? shot.name

const bare = (shot: Marker & { end?: number }): Marker => {
  const marker = { ...shot }
  delete marker.end
  return marker
}
const endOf = (markers: Marker[], i: number) => markers[i + 1]?.start ?? 1

// Carry beats from one stretch of film to another, at the same moments.
function place(beats: Beat[] | undefined, from: [number, number], to: [number, number]) {
  return beats?.map(b => ({ ...b, at: 100 * (from[0] + (from[1] - from[0]) * b.at / 100 - to[0]) / (to[1] - to[0]) }))
    .filter(b => b.at >= 0 && b.at < 100)
}

export function split(markers: Marker[], at: number, gap: number) {
  const list = markers.map(bare)
  const i = list.findLastIndex(m => m.start <= at)
  const shot = list[i], end = endOf(list, i)
  if (!shot || at - shot.start < gap || end - at < gap) return
  const fraction = (at - shot.start) / (end - shot.start)
  const next: Marker = { ...shot, start: at, acting: sliceBeats(shot.acting, fraction, 1) }
  // The second half carries straight on from the first.
  delete next.blend
  delete next.rejoin
  list[i] = { ...shot, acting: sliceBeats(shot.acting, 0, fraction) }
  list.splice(i + 1, 0, next)
  return list
}

// The shot before a removed one runs on. The first gives way to the second.
export function merge(markers: Marker[], chosen: Iterable<number>) {
  const list = cues(markers)
  const gone = new Set(chosen)
  const keep = list.filter((_, i) => !gone.has(i))
  if (!keep.length || keep.length === list.length) return
  const starts = keep.map((shot, i) => i ? shot.start : 0)
  return keep.map((shot, i) => {
    const span: [number, number] = [starts[i], starts[i + 1] ?? 1]
    const next = bare({ ...shot, start: span[0] })
    const beats = place(shot.acting, [shot.start, shot.end], span) ?? []
    // Mica keeps reacting where there is room for it.
    for (const other of list) {
      if (other === shot || keep.includes(other) || other.start < span[0] || other.start >= span[1]) continue
      for (const beat of place(other.acting, [other.start, other.end], span) ?? [])
        if (beats.length < maxBeats && !beats.some(b => b.at === beat.at)) beats.push(beat)
    }
    next.acting = beats.length ? beats.sort((a, b) => a.at - b.at) : undefined
    return next
  })
}

// Merge one shot back, a run into its first shot, or every second one.
export function mergeChosen(markers: Marker[], chosen: number[]) {
  const sorted = [...chosen].sort((a, b) => a - b)
  const run = sorted.length > 1 && sorted.every((n, i) => !i || n === sorted[i - 1] + 1)
  return merge(markers, run ? sorted.slice(1) : sorted)
}
export const thinOut = (markers: Marker[], chosen: number[]) =>
  merge(markers, [...chosen].sort((a, b) => a - b).filter((n, i) => i % 2 && n))

export function bounds(markers: Marker[], i: number, gap: number): [number, number] {
  const before = markers[i - 1].start, end = endOf(markers, i)
  const room = Math.min(gap, (end - before) / 3)
  return [before + room, end - room]
}
export function retime(markers: Marker[], i: number, at: number, gap: number) {
  const list = markers.map(bare)
  list[i].start = clamp(at, ...bounds(markers, i, gap))
  return list
}

export function change(markers: Marker[], chosen: Iterable<number>, patch: Partial<Marker>) {
  const set = new Set(chosen)
  return markers.map((m, i) => set.has(i) ? { ...bare(m), ...patch } : bare(m))
}
// A passage that is cut out stays in the cut, so it can be put back.
export function cutOut(markers: Marker[], chosen: Iterable<number>, out: boolean) {
  const list = change(markers, chosen, { out: out || undefined })
  if (list.some(m => !m.out)) return list
}

const fields = ['name', 'insert', 'pip', 'move', 'zoom', 'orbit', 'stop', 'blend', 'rejoin', 'continuous',
  'speed', 'volume', 'hue', 'brightness', 'out'] as const
const same = (a: Marker, b: Marker) => fields.every(k => a[k] === b[k]) &&
  JSON.stringify(a.acting ?? []) === JSON.stringify(b.acting ?? [])

export type Change = { at: number; kind: 'changed' | 'moved' | 'added' | 'merged' | 'out'; now?: Marker; was?: Marker
  // How many shots in a row are out.
  count?: number
  undo: () => Marker[] }
// What separates this cut from the automatic one. Each entry can be undone
// by itself, in any order.
// Cuts this close together in the film count as one.
export function changes(markers: Marker[], generated: Marker[], apart = 1e-9): Change[] {
  const close = (a: number, b: number) => Math.abs(a - b) < apart
  const result: Change[] = []
  const current = markers.map(bare)
  const order = (list: Marker[]) => list.sort((a, b) => a.start - b.start)
  const put = (was: Marker, now?: Marker) => () => {
    const list = order([...current.filter(m => m !== now && !close(m.start, was.start)), { ...was }])
    list[0] = { ...list[0], start: 0 }
    return list
  }
  let i = 0, j = 0
  while (i < current.length || j < generated.length) {
    const now = current[i], was = generated[j]
    if (now && was && close(now.start, was.start)) {
      if (!same(now, was)) result.push({ at: now.start, kind: 'changed', now, was, undo: put(was, now) })
      i++
      j++
      continue
    }
    // Everything up to the next shared cut was moved, added or merged.
    let a = i, b = j
    while (a < current.length && b < generated.length && !close(current[a].start, generated[b].start))
      if (current[a].start < generated[b].start) a++
      else b++
    if (a === current.length || b === generated.length) { a = current.length; b = generated.length }
    const left = generated.slice(j, b)
    for (const now of current.slice(i, a)) {
      const k = left.findIndex(m => m.name === now.name && m.insert === now.insert)
      const was = k < 0 ? undefined : left.splice(k, 1)[0]
      if (was) result.push({ at: now.start, kind: 'moved', now, was, undo: put({ ...now, start: was.start }, now) })
      else result.push({ at: now.start, kind: 'added', now, undo: () => merge(current, [current.indexOf(now)]) ?? current })
    }
    for (const was of left) result.push({ at: was.start, kind: 'merged', was, undo: put(was) })
    i = a
    j = b
  }
  // Shots left out together are one change.
  const list: Change[] = []
  for (const item of result.sort((a, b) => a.at - b.at)) {
    const { now, was } = item, last = list.at(-1)
    if (item.kind !== 'changed' || !now?.out || !was || !same({ ...now, out: undefined }, was)) list.push(item)
    else {
      const i = current.indexOf(now)
      if (last?.kind === 'out' && last.now === current[i - last.count!]) last.count!++
      else {
        const run: Change = { at: item.at, kind: 'out', now, count: 1,
          undo: () => current.map((m, k) => k >= i && k < i + run.count! ? { ...m, out: undefined } : m) }
        list.push(run)
      }
    }
  }
  return list
}

// The shots whose middle lies in a scene.
export const shotsIn = (shots: Cue[], from: number, until: number) =>
  shots.flatMap((s, i) => (s.start + s.end) / 2 >= from && (s.start + s.end) / 2 < until ? [i] : [])

export type Contacts = { duration: number; firstContact: number; samples: { t: number }[] }
// Keep cuts on the same contact when the machine, the opening or a hold
// changes the gaps between strokes. Find the surrounding samples on the
// original clock. A pause that changes length stretches evenly, or keeps its
// start, or keeps both ends and gives way in the middle.
type Pause = 'stretch' | 'start' | 'ends'
export function contactMap(before: Contacts, after: Contacts, { pour = false, pause = 'stretch' as Pause } = {}) {
  return (progress: number) => {
    const time = progress * before.duration
    const t = time - before.firstContact
    // Adding or removing the pour shifts the pickup without stretching it.
    if (t < 0 && pour) return Math.max(0, after.firstContact + t) / after.duration
    if (t < 0) return time / before.firstContact * after.firstContact / after.duration
    let lo = 0, hi = before.samples.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (before.samples[mid].t <= t) lo = mid + 1
      else hi = mid
    }
    const a = before.samples[lo - 1]?.t ?? 0
    const b = before.samples[lo]?.t ?? before.duration - before.firstContact
    const from = after.samples[lo - 1]?.t ?? 0
    const to = after.samples[lo]?.t ?? after.duration - after.firstContact
    const past = Math.max(0, t - a), room = to - from
    const on = pause === 'stretch' ? past / Math.max(0.000001, b - a) * room
      : pause === 'start' ? Math.min(past, room)
        : past < (b - a) / 2 ? Math.min(past, room / 2) : Math.max(room / 2, room - (b - t))
    return (after.firstContact + from + on) / after.duration
  }
}

// Move every cut. One that lands on the cut before it has no shot left.
export const moveCuts = (markers: Marker[], to: (progress: number) => number) =>
  markers.reduce<Marker[]>((list, marker, i) => {
    const start = i ? to(marker.start) : 0
    return i && (start <= list[list.length - 1].start || start >= 1) ? list : [...list, { ...marker, start }]
  }, [])

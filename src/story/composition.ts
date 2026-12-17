import type { Subject } from './story.ts'
import type { Stroke } from '../sand/sand.ts'
import type { Contact } from '../tools/gesture.ts'

// A scene ends on a real stroke. Its timing follows refills, tool changes
// and machine settings. No extra bed, bitmap or scene clock is required.
// The first stroke names the film and the library composition it came from.
export type SceneBrief = { required: string; unwanted?: string }
type Mark = Stroke & { brief?: SceneBrief; scene?: string; sceneSubject?: Subject; composition?: string; board?: string }
export type Scene = { title: string; end: number; hold: number }
export function scenes(strokes: Mark[]): Scene[] {
  const result: Scene[] = []
  strokes.forEach(({ scene, hold }, end) => {
    if (strokes[end].points.length && typeof scene === 'string' && scene.trim()) result.push({ title: scene, end, hold: hold ?? 2 })
  })
  return result
}

export function compositionTitle(strokes: Mark[]) {
  return strokes[0]?.composition
}

export const compositionId = (strokes: Mark[]) => strokes[0]?.board

// Give a finished film its library id and current titles and holds. The
// strokes stay the same, so renaming a scene never needs a new drawing.
export function labelFilm(strokes: Mark[], id: string | undefined, name: string, parts: { title: string; hold: number; prompt?: string }[] = []): Stroke[] {
  let result: Mark[] = strokes.slice()
  if (!result.length) return result
  const list = scenes(strokes)
  if (list.length === parts.length)
    list.forEach(({ end }, i) => {
      const { title, hold, prompt } = parts[i]
      result = finishScene(result, title, hold, end)
      if (prompt !== undefined) result[end].brief = prompt.trim() ? { required: prompt.trim() } : undefined
    })
  result[0] = { ...result[0], composition: name.trim().slice(0, 48) || 'My composition', board: id }
  return result
}

// Tells whether a cut belongs to these marks.
export const filmPrint = (strokes: Stroke[]) =>
  strokes.length + '.' + strokes.reduce((n, s) => n + s.points.length, 0)

export const holdsOf = (strokes: Mark[]) => scenes(strokes).map(scene => scene.hold)
export const withHolds = (strokes: Mark[], holds: number[]): Stroke[] => scenes(strokes).reduce<Stroke[]>(
  (result, { title, end }, i) => holds[i] ? finishScene(result, title, holds[i], end) : result, strokes)

export function finishScene(strokes: Mark[], title: string, hold = 3, end = strokes.length - 1, name = 'My composition', brief?: SceneBrief): Stroke[] {
  if (!strokes[end]?.points.length) return strokes
  const next = strokes.slice()
  next[0] = { ...next[0], composition: compositionTitle(next) ?? name }
  next[end] = { ...next[end], scene: title.trim().slice(0, 48) || 'Untitled', hold: Math.max(1, Math.min(12, hold)) }
  if (brief) next[end].brief = brief
  return next
}

export function appendScene(previous: Stroke[], marks: Stroke[], title?: string) {
  if (!marks.length) return previous
  const list = scenes(previous)
  const current = previous.length && list.at(-1)?.end !== previous.length - 1
    ? finishScene(previous, 'Scene ' + (list.length + 1)) : previous
  return finishScene(current.concat(marks), title ?? 'Scene ' + (scenes(current).length + 1))
}

export function compose(name: string, parts: { title: string; strokes: Stroke[]; subject?: Subject; brief?: SceneBrief }[]) {
  let result: Mark[] = []
  for (const part of parts) {
    if (!part.strokes.length) continue
    result = finishScene(result.concat(part.strokes), part.title, 4, result.length + part.strokes.length - 1, name, part.brief)
    if (part.subject) result[result.length - 1].sceneSubject = part.subject
  }
  return result
}

export function sceneTimes(strokes: Mark[], samples: Contact[], first: number, duration: number) {
  const list = scenes(strokes)
  if (!list.length) return []
  const ends: number[] = []
  for (let i = 0; i < samples.length; i++)
    if (!samples[i + 1] || samples[i + 1].start) ends.push(i)
  let index = -1
  const byStroke = strokes.map(s => s.points.length ? ends[++index] : -1)
  return list.map(scene => {
    const i = byStroke[scene.end]
    const last = samples[i]
    const next = samples[i + 1]
    const until = next ? first + next.t : duration
    const from = Math.min(until, first + (last.parkedAt ?? (last.t + 0.35)))
    const reveal = next ? Math.min(until, from + scene.hold / 2) / duration : 1
    return { ...scene, brief: strokes[scene.end].brief, subject: strokes[scene.end].sceneSubject, from: from / duration, until: until / duration, reveal }
  })
}

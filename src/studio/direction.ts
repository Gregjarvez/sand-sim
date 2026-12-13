import type { FilmScore } from '../lightbox/film.ts'
import { height, width } from '../lightbox/sand.ts'
import type { Cue, Marker } from '../lightbox/story.ts'
import type { Answer, Region } from './contract.ts'

export function emphasis(x: number, y: number, region: Region) {
  const distance = Math.hypot(x - (width * region.x) / 100, y - (height * region.y) / 100)
  return Math.max(0, 1 - distance / ((region.radius * width) / 100))
}

// Describe contacts in the same units the model uses for its inserts.
// Bound the context even for photographs with hundreds of thousands of samples.
export function describe(score: FilmScore, shots: Cue[] | undefined, position: number) {
  const { samples, duration, firstContact } = score
  const first = samples[0]?.t ?? 0,
    last = samples.at(-1)?.t ?? first
  const percent = (time: number) =>
    Math.round(((time - firstContact - first) / Math.max(0.001, last - first)) * 1000) / 10
  const actions = []
  for (let i = 0; i < samples.length; i += Math.ceil(samples.length / 48)) {
    const p = samples[i]
    actions.push([
      percent(p.t + firstContact),
      p.attachment,
      Math.round((100 * p.x) / width),
      Math.round((100 * p.y) / height),
    ])
  }
  return {
    durationSeconds: +duration.toFixed(2),
    playheadPercent: percent(position * duration),
    drawingSeconds: +(last - first).toFixed(2),
    actionColumns: ['drawing percent', 'tool', 'x percent', 'y percent'],
    actions,
    cuts: shots
      ?.filter((_, i) => i % Math.ceil(shots.length / 60) === 0)
      .map((s) => [percent(s.start * duration), s.name, s.tool, s.zoom, s.move, s.speed]),
  }
}

const colours = { amber: 35, blue: 195, violet: 285, rose: 350 }
const protectedShots = new Set(['Tool', 'Pickup', 'Pour', 'Reveal'])

// Fit proposed inserts inside real work intervals. Preserve the original
// edit outside each insert, including its settings when the shot resumes.
export function directShots(score: FilmScore, shots: Cue[], edits: Answer['shots']): Marker[] | undefined {
  const { duration, firstContact, samples } = score
  if (!samples.length || !edits.length) return
  const first = (firstContact + samples[0].t) / duration
  const last = (firstContact + samples.at(-1)!.t) / duration
  const windows = shots.filter((s) => !protectedShots.has(s.name) && s.end > first && s.start <= last)
  if (!windows.length) return
  const list: Marker[] = []
  let changed = false
  for (const cue of shots) {
    const original: Marker & { end?: number } = { ...cue }
    delete original.end
    const inserts = edits
      .filter((edit) => {
        const at = first + ((last - first) * edit.at) / 100
        const next = windows.find((s) => at < s.end) ?? windows.at(-1)
        return next === cue
      })
      .sort((a, b) => a.at - b.at)
    let cursor = cue.start
    const gap = 0.45 / duration
    for (const edit of inserts) {
      const length = Math.min(edit.seconds, edit.angle === 'Detail' ? 2.6 : 6) / duration
      let start = Math.max(cursor, Math.min(first + ((last - first) * edit.at) / 100, cue.end - length))
      if (cue.end - start < gap) continue
      if (start - cursor < gap) start = cursor
      if (start > cursor)
        list.push({ ...original, start: cursor, blend: cursor === cue.start ? original.blend : 0 })
      list.push({
        ...original,
        start,
        name: edit.angle,
        zoom: edit.zoom / 100,
        move: edit.motion,
        hue: edit.light === 'keep' ? original.hue : colours[edit.light],
        speed: edit.speed === 'slow' ? 0.5 : edit.speed === 'fast' ? 2 : 1,
        blend: 0,
      })
      changed = true
      cursor = Math.min(cue.end, start + length)
      if (cue.end - cursor < gap) cursor = cue.end
    }
    if (cursor < cue.end)
      list.push({ ...original, start: cursor, blend: cursor === cue.start ? original.blend : 0 })
  }
  return changed ? list : undefined
}

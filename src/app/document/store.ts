import { parseRecipe, type Recipe } from '../../drawing/patterns.ts'
import { paintThumb } from '../../drawing/thumbs.ts'
import type { Rehearsal } from '../../replay/replay.ts'
import type { Stroke } from '../../sand/sand.ts'
import { readStory, type Story } from '../../story/story.ts'
import { button, say } from '../dom.ts'
import type { Drawing, DrawingStore, Editor } from '../editor.ts'
import { keepOpen, keepRehearsal, readOpen, readRehearsals, type Slot } from './overflow.ts'

export const drawingKey = 'sand-lightbox.2'
// The first editor kept bare strokes. They stay available as one example.
const earlierKey = 'sand-lightbox.1'
// A storyboard film open on the last visit, set aside. Like the drawing, it
// is either the drawing itself or a pointer to its IndexedDB slot. Such a
// film lays its sand for seconds to minutes before its finished picture,
// so the page opens on a light drawing and the film waits to be chosen.
const shelfKey = 'sand-lightbox.shelf'

const slotOf = (pointer: string): Slot | undefined => {
  if (pointer.length > 64) return
  const { overflow } = JSON.parse(pointer)
  return overflow === 'open' || overflow === 'shelf' ? overflow : overflow ? 'drawing' : undefined
}

// A composite story from the storyboard, which carries its library id or is
// larger than any example: those are under 220 000 characters and a
// storyboard film is over 750 000. A drawing too large for localStorage is
// always one of several pictures.
const storyboardFilm = (data: unknown, size: number) => {
  const strokes: unknown = Array.isArray(data) ? data : (data as { strokes?: unknown } | null)?.strokes
  const first = Array.isArray(strokes) ? strokes[0] : undefined
  return typeof first?.composition === 'string' && (typeof first.board === 'string' || size > 400_000)
}

// Read a kept drawing and the sand measurements kept on this device.
async function readKept(stored: string, parsed?: unknown) {
  const slot = slotOf(stored)
  let data = parsed ?? (slot ? await readOpen(slot) : JSON.parse(stored))
  if (typeof data === 'string') data = JSON.parse(data)
  const bare = data?.bare === true
  const study: Drawing['study'] = !bare ? undefined
    : data.landscape === true || data.study === 'valley' ? 'valley'
      : data.study === 'crescent' ? 'crescent' : undefined
  const saved: (Stroke & { recipe?: Recipe; story?: Story })[] = Array.isArray(data) ? data : data.strokes
  if (!Array.isArray(saved)) throw Error('Invalid drawing')
  const recipe = parseRecipe(saved[0]?.recipe)
  const story = readStory(data.story ?? saved[0]?.story)
  if (saved.length) {
    delete saved[0].recipe
    delete saved[0].story
  }
  const rehearsals = await readRehearsals().catch(() => undefined) ?? []
  // Earlier versions kept the measurements inside the drawing.
  if (data.rehearsal) rehearsals.push(data.rehearsal as Rehearsal)
  const drawing: Drawing = { strokes: saved, recipe, story, bare, study }
  return { drawing, rehearsals }
}

// Move a film off the open drawing, without reading one kept in IndexedDB.
async function shelve(stored: string) {
  if (!slotOf(stored)) {
    await keepOpen(stored, 'shelf')
    stored = '{"overflow":"shelf"}'
  }
  localStorage.setItem(shelfKey, stored)
  localStorage.removeItem(drawingKey)
}

// Whether a film waits on the shelf.
export const shelved = () => {
  try {
    return !!localStorage.getItem(shelfKey)
  } catch {
    return false
  }
}

// Bring back the last drawing, unless it is a storyboard film. That waits on
// the shelf until it is chosen, so the page opens at once. Returns whether a
// drawing came back, with the sand measurements kept on this device.
export async function restoreDrawing(drawing: Drawing, replay: (strokes: Stroke[]) => void) {
  try {
    const earlier = localStorage.getItem(earlierKey)
    if (earlier) {
      const old: Stroke[] = JSON.parse(earlier).map((s: Stroke) => ({
        ...s,
        tool: String(s.tool) === 'dust' ? 'blend' : 'finger',
      }))
      button('previous').hidden = false
      button('previous').onclick = () => replay(old)
      paintThumb(document.querySelector('[data-thumb=previous]')!, old, false)
    }
    const stored = localStorage.getItem(drawingKey)
    if (stored) {
      const parsed: unknown = slotOf(stored) ? undefined : JSON.parse(stored)
      // Without IndexedDB a film can only be opened as before.
      if ((parsed === undefined || storyboardFilm(parsed, stored.length)) && await shelve(stored).then(() => true, () => false))
        return { restored: false, rehearsals: [] }
      const kept = await readKept(stored, parsed)
      Object.assign(drawing, kept.drawing)
      return { restored: true, rehearsals: kept.rehearsals }
    }
  } catch {
    say('Could not open your last drawing.')
  }
  return { restored: false, rehearsals: [] }
}

// Take the film off the shelf. It is the open drawing again.
export async function unshelve() {
  const pointer = localStorage.getItem(shelfKey)
  if (!pointer) return
  const kept = await readKept(pointer)
  localStorage.setItem(drawingKey, pointer)
  localStorage.removeItem(shelfKey)
  return kept
}

// A film of several detailed pictures is larger than localStorage allows.
// It is kept in IndexedDB instead, with a pointer in its usual place. The
// pointer is written last, so a reload always finds one whole drawing.
export function drawingStore(editor: Pick<Editor, 'art' | 'drawing' | 'library' | 'refresh'>): DrawingStore {
  let saves = 0
  let kept = ''
  let timer = 0
  function keepMeasurements(wait = 600) {
    // Naming a long film takes a moment, so wait for a pause in the edits.
    clearTimeout(timer)
    timer = window.setTimeout(() => {
      const rehearsal = editor.art.rehearsalFor(editor.drawing.strokes)
      if (!rehearsal || rehearsal.key === kept) return
      kept = rehearsal.key
      // Without them the film is only measured again on the next visit.
      keepRehearsal(rehearsal).catch(() => { kept = '' })
    }, wait)
  }
  return {
    keepMeasurements,
    save() {
      keepMeasurements()
      editor.refresh()
      editor.library.changed()
      const turn = ++saves
      const { strokes, recipe, bare, study, story } = editor.drawing
      const edit = story.markers || story.attention || story.variation || story.subject ? story : undefined
      const marks = (recipe || edit) && strokes.length
        ? [{ ...strokes[0], recipe, story: edit }, ...strokes.slice(1)] : strokes
      const data = bare || (!strokes.length && edit)
        ? { bare, study, strokes, story: edit } : marks
      const done = () => say('Drawing saved on this device.')
      try {
        localStorage.setItem(drawingKey, JSON.stringify(data))
        done()
      } catch {
        // No grain snapshots or rendered frames go into the drawing. Leave
        // the slot of a film on the shelf alone.
        const shelf = localStorage.getItem(shelfKey)
        const slot = shelf && slotOf(shelf) === 'drawing' ? 'open' : 'drawing'
        void keepOpen(data, slot).then(() => {
          if (turn !== saves) return
          localStorage.setItem(drawingKey, slot === 'open' ? '{"overflow":"open"}' : '{"overflow":true}')
          done()
        }).catch(() => {
          if (turn === saves) say('Not saved. Browser storage is full or blocked, so export before closing.')
        })
      }
    },
  }
}

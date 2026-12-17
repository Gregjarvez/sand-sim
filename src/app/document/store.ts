import { parseRecipe, type Recipe } from '../../drawing/patterns.ts'
import { paintThumb } from '../../drawing/thumbs.ts'
import type { Rehearsal } from '../../replay/replay.ts'
import type { Stroke } from '../../sand/sand.ts'
import { readStory, type Story } from '../../story/story.ts'
import { button, say } from '../dom.ts'
import type { Drawing, DrawingStore, Editor } from '../editor.ts'
import { keepOpen, keepRehearsal, readOpen, readRehearsals } from './overflow.ts'

export const drawingKey = 'sand-lightbox.2'
// The first editor kept bare strokes. They stay available as one example.
const earlierKey = 'sand-lightbox.1'

// Bring back the last drawing. Returns whether there was one, with the sand
// measurements kept on this device.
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
      const kept = JSON.parse(stored)
      const data = kept?.overflow ? await readOpen() as typeof kept : kept
      drawing.bare = data?.bare === true
      if (drawing.bare)
        drawing.study =
          data.landscape === true || data.study === 'valley'
            ? 'valley'
            : data.study === 'crescent'
              ? 'crescent'
              : undefined
      const saved: (Stroke & { recipe?: Recipe; story?: Story })[] = Array.isArray(data) ? data : data.strokes
      if (!Array.isArray(saved)) throw Error('Invalid drawing')
      drawing.recipe = parseRecipe(saved[0]?.recipe)
      drawing.story = readStory(data.story ?? saved[0]?.story)
      if (saved.length) {
        delete saved[0].recipe
        delete saved[0].story
      }
      drawing.strokes = saved
      const rehearsals = await readRehearsals().catch(() => undefined) ?? []
      // Earlier versions kept the measurements inside the drawing.
      if (data.rehearsal) rehearsals.push(data.rehearsal as Rehearsal)
      return { restored: true, rehearsals }
    }
  } catch {
    say('Could not open your last drawing.')
  }
  return { restored: false, rehearsals: [] }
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
        // No grain snapshots or rendered frames go into the drawing.
        void keepOpen(data).then(() => {
          if (turn !== saves) return
          localStorage.setItem(drawingKey, '{"overflow":true}')
          done()
        }).catch(() => {
          if (turn === saves) say('Not saved. Browser storage is full or blocked, so export before closing.')
        })
      }
    },
  }
}

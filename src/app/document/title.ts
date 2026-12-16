import type { Pattern } from '../../drawing/patterns.ts'
import { compositionTitle } from '../../story/composition.ts'
import { get } from '../dom.ts'
import type { Editor } from '../editor.ts'

const exampleNames: Record<Pattern, string> = { bloom: 'Bloom', river: 'Moon River', paris: 'Paris' }

// A short name for the drawing, used in the header and in file names.
export function drawingTitle({ drawing, pen, photo }: Pick<Editor, 'drawing' | 'pen' | 'photo'>) {
  const { strokes, study, recipe, bare } = drawing
  const title = compositionTitle(strokes)
  if (title) return title
  if (study === 'valley') return 'Valley'
  if (study === 'crescent') return 'Crescent'
  if (pen.inking && recipe) return 'New drawing'
  if (recipe) return exampleNames[recipe.pattern]
  if (photo.drawn) return 'Photo drawing'
  if (!strokes.length) return bare ? 'Bare glass' : 'Fresh sand'
  return bare ? 'Layered drawing' : 'My drawing'
}

export function showTitle(editor: Pick<Editor, 'drawing' | 'pen' | 'photo' | 'exporter'>) {
  const name = drawingTitle(editor)
  const { progress } = editor.exporter
  get('drawing-name').textContent = name
  document.title = (progress ? progress + ' · ' : '') + name + ' · Lightbox'
}

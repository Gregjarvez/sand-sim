import { button } from '../dom.ts'
import type { Director } from '../editor.ts'
import { directStory, prepareEdits } from './edits.ts'
import { generateDrawing } from './generate.ts'
import { filmReviews } from './review.ts'
import { studioScene } from './scene.ts'

// The AI Director plans a drawing from a photo, cuts its story and reviews
// the result. The review of the whole film on this device sits beside it.
export function aiDirector(editor: Parameters<typeof filmReviews>[0]): Director {
  filmReviews(editor)
  return {
    scene: () => studioScene(editor),
    prepare: (answer, scene, seen = editor.choices.axis) => prepareEdits(editor, answer, scene, seen),
    direct: (answer) => directStory(editor, answer),
    generate: () => generateDrawing(editor),
    refresh() {
      button('film-review').disabled = !editor.drawing.strokes.length || editor.pen.inking ||
        editor.photo.job.running || editor.art.measuring
    },
  }
}

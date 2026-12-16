import { compositionTitle } from '../../story/composition.ts'
import { filmCanvas, get } from '../dom.ts'
import type { Editor } from '../editor.ts'

// Say what the preview is for now: watching, drawing, tracing or inspecting.
export function showMode({ drawing, pen, arm, guide }: Pick<Editor, 'drawing' | 'pen' | 'arm' | 'guide'>) {
  const canvas = filmCanvas()
  const { recipe, study, strokes } = drawing
  const watching = !pen.inking && (arm.inspecting || (!guide.image && (!!recipe || !!study || !!compositionTitle(strokes))))
  canvas.classList.toggle('watch', watching)
  canvas.setAttribute(
    'aria-label',
    watching ? 'Drawing in sand. Press Space to pause or play.' : 'Draw on the illuminated glass',
  )
  const mode = pen.inking ? 'Drawing' : arm.inspecting ? 'Inspecting · not in the film' : guide.image ? 'Guide visible' : ''
  get('mode').hidden = !mode
  get('mode').textContent = mode
}

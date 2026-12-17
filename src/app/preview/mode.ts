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
    watching ? 'Film preview' : 'Draw on the glass',
  )
  // The bar on the picture already says that you are drawing.
  const mode = pen.inking ? '' : arm.inspecting ? 'Inspecting' : guide.image ? 'Guide on' : ''
  get('mode').title = mode && 'Not in the film'
  get('mode').hidden = !mode
  get('mode').textContent = mode
}

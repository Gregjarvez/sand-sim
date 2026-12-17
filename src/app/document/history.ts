import type { Values } from '../../ai/controls.ts'
import { compositionTitle } from '../../story/composition.ts'
import { button, reducedMotion } from '../dom.ts'
import type { Edit, Editor, History } from '../editor.ts'
import { showSolver } from '../preview/solver.ts'

// Undo and redo, and every change of the whole drawing.
export function drawingHistory(
  editor: Pick<Editor, 'art' | 'drawing' | 'settings' | 'controls' | 'store' | 'playback' | 'arm' | 'tool' | 'pen' | 'camera' | 'timeline'>,
): History {
  const { art, drawing, settings } = editor
  const past: Edit[] = [], future: Edit[] = []
  const snapshot = (changes?: Values): Edit => ({ ...drawing, controls: editor.controls.prior(changes) })

  function remember(changes?: Values) {
    past.push(snapshot(changes))
    if (past.length > 100) past.shift()
    future.length = 0
  }

  function replace(next: Edit, action: 'edit' | 'undo' | 'redo' | 'demo' = 'edit') {
    const { playback, pen, tool } = editor
    if (pen.pointer !== undefined) return
    playback.stop()
    editor.arm.inspect(false)
    if (action === 'undo') future.push(snapshot(next.controls))
    else if (action === 'redo') past.push(snapshot(next.controls))
    else remember(next.controls)
    if (next.controls) editor.controls.set(next.controls)
    const sameDrawing = next.strokes === drawing.strokes
    const { bare } = drawing, marked = pen.inking
    const fresh = action === 'demo' || action === 'edit'
    drawing.story = next.story ?? {}
    art.configure(settings.read())
    drawing.strokes = next.strokes
    drawing.recipe = next.recipe
    drawing.bare = !!next.bare
    drawing.study = next.study
    tool.suit(drawing.bare, fresh)
    if (drawing.recipe || compositionTitle(drawing.strokes) || fresh) pen.close()
    tool.show(drawing.recipe)
    // Undoing an edit to the cut leaves the sand alone.
    if (!sameDrawing || bare !== drawing.bare || marked) art.reset(drawing.strokes, 'replace', drawing.bare)
    if (action === 'demo') editor.timeline.open()
    showSolver(art)
    const start = action === 'demo' && !reducedMotion.matches
    playback.draw(sameDrawing ? playback.position : start ? 0 : action === 'demo' ? editor.camera.preview() : drawing.recipe ? 0.52 : 1, true)
    playback.stop()
    editor.store.save()
    if (start) playback.play()
  }

  function undo() {
    if (past.length && editor.pen.pointer === undefined) replace(past.pop()!, 'undo')
  }
  function redo() {
    if (future.length && editor.pen.pointer === undefined) replace(future.pop()!, 'redo')
  }
  button('undo').onclick = undo
  button('redo').onclick = redo
  return {
    remember,
    replace,
    undo,
    redo,
    next: to => (to === 'undo' ? past : future).at(-1),
    refresh() {
      button('undo').disabled = !past.length
      button('redo').disabled = !future.length
    },
  }
}

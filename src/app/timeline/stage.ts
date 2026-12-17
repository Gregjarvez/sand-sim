import type { FilmStage } from '../../storyboard/boardEditor.ts'
import type { Film } from '../../storyboard/compositions.ts'
import { compositionId, filmPrint, holdsOf } from '../../story/composition.ts'
import { filmCanvas, select } from '../dom.ts'
import type { Edit, Editor } from '../editor.ts'

// Lends the film and its picture to the storyboard, so a drawn film is cut
// there with the same edits and the same undo.
export function filmStage(
  editor: Pick<Editor, 'cut' | 'drawing' | 'choices' | 'history' | 'playback' | 'camera' | 'pen' | 'arm'>,
  open: (film: Film) => void,
): FilmStage {
  const { cut, drawing, playback, history } = editor
  const frame = filmCanvas().parentElement!, home = frame.parentElement!
  // Undo stops where another film was open.
  const same = (step?: Edit) => !!step && compositionId(step.strokes) === compositionId(drawing.strokes)
  return {
    cut,
    get playing() { return playback.playing },
    get mica() { return !select('marker-pip').disabled },
    load(film) {
      const { strokes } = drawing
      if (compositionId(strokes) !== compositionId(film.strokes) || filmPrint(strokes) !== filmPrint(film.strokes) ||
        holdsOf(strokes).join() !== holdsOf(film.strokes).join()) {
        open(film)
        playback.seek(0)
      }
      if (editor.pen.inking) editor.pen.leave()
      if (select('camera').disabled) return false
      if (editor.choices.tracking !== 'story' || !editor.choices.view) editor.camera.move(editor.camera.presets().crane, true, 'story')
      editor.arm.inspect(false)
      playback.seek(playback.position)
      return true
    },
    play: playback.play,
    stop: playback.stop,
    get canUndo() { return same(history.next('undo')) },
    get canRedo() { return same(history.next('redo')) },
    undo: history.undo,
    redo: history.redo,
    lend(place) {
      cut.lent = !!place
      ;(place ?? home).prepend(frame)
      if (!place) cut.tell('cut')
    },
  }
}

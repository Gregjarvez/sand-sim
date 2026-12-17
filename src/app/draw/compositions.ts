import { sequenceEditor } from '../../storyboard/sequenceEditor.ts'
import { storyboard } from '../../storyboard/storyboardPage.ts'
import { cutKeeper } from '../../storyboard/cutKeeper.ts'
import type { Film } from '../../storyboard/compositions.ts'
import { compositionId } from '../../story/composition.ts'
import { drawingTitle } from '../document/title.ts'
import { button, get, say } from '../dom.ts'
import type { Editor, Library } from '../editor.ts'
import { unfold } from '../shell/folds.ts'
import { filmStage } from '../timeline/stage.ts'

// The storyboard page and the library of compositions it shares with the
// Draw tab.
export function compositions(
  editor: Pick<Editor, 'drawing' | 'choices' | 'cut' | 'history' | 'camera' | 'arm' | 'tabs' | 'playback' | 'pen' | 'photo' | 'scenes'>,
): Library {
  const { drawing } = editor
  const keeper = cutKeeper(() => drawing, (id, cut) => board.cutSaved(id, cut), say)
  keeper.opened()
  function open(film: Film) {
    editor.scenes.film(film.strokes, film.story ? undefined : film.shots, film.story, film.timed)
    keeper.opened()
  }
  const board = storyboard({
    draw(film) {
      open(film)
      editor.tabs.show('draw')
      unfold(get('scene-list'))
    },
    opening: () => editor.playback.stop(),
    settled: keeper.flush,
    stage: filmStage(editor, open),
  })
  sequenceEditor((marks, title, still) => void board.drawStrokes(marks, title, still))
  button('storyboard-open').onclick = () => board.open()
  button('shelf-all').onclick = () => board.open()
  button('scenes-board').onclick = () => board.open(compositionId(drawing.strokes))
  const keep = button('keep-film')
  keep.onclick = async () => {
    keep.disabled = true
    try {
      await board.keep(drawing.strokes, drawingTitle(editor), drawing.story)
      say('Saved to Compositions')
    } catch {
      say('Could not save this film. Check that npm run dev is still running.')
    }
    keep.disabled = false
  }
  return { changed: keeper.changed }
}

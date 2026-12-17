import { sequenceEditor } from '../../storyboard/sequenceEditor.ts'
import { storyboard } from '../../storyboard/storyboardPage.ts'
import { compositionId } from '../../story/composition.ts'
import { drawingTitle } from '../document/title.ts'
import { button, get, say } from '../dom.ts'
import type { Editor } from '../editor.ts'
import { unfold } from '../shell/folds.ts'

// The storyboard page and the library of compositions it shares with the
// Draw tab.
export function compositions(
  editor: Pick<Editor, 'drawing' | 'tabs' | 'playback' | 'pen' | 'photo' | 'scenes'>,
) {
  const { drawing } = editor
  const board = storyboard({
    draw(film) {
      editor.scenes.film(film.strokes, film.story ? undefined : film.shots, film.story)
      editor.tabs.show('draw')
      unfold(get('scene-list'))
    },
    opening: () => editor.playback.stop(),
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
}

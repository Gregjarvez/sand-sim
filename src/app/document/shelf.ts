import { compositionTitle } from '../../story/composition.ts'
import { button, get, mainArea, say } from '../dom.ts'
import type { Editor } from '../editor.ts'
import { shelved, unshelve } from './store.ts'

// The storyboard film open on the last visit. The page opens on a light drawing
// and the film waits behind its button, because laying its sand for the
// finished picture takes from seconds to minutes.
export function lastFilm(
  editor: Pick<Editor, 'art' | 'drawing' | 'history' | 'playback' | 'camera' | 'tool' | 'pen' | 'settings' | 'refresh'>,
  measured: () => void,
) {
  const open = button('last-film')
  open.hidden = !shelved()
  open.onclick = async () => {
    const { art, drawing, playback, pen } = editor
    if (pen.pointer !== undefined) return
    open.disabled = true
    const kept = await unshelve().catch(() => undefined)
    open.hidden = true
    open.disabled = false
    if (!kept) {
      say('Could not open your last film.')
      return
    }
    playback.stop()
    editor.history.remember()
    Object.assign(drawing, kept.drawing)
    editor.tool.suit(drawing.bare, false)
    if (drawing.recipe || compositionTitle(drawing.strokes)) pen.close()
    editor.tool.show(drawing.recipe)
    art.configure(editor.settings.read())
    art.reopen(drawing.strokes, drawing.bare, kept.rehearsals, measured)
    const first = editor.camera.preview()
    const loading = get('preview-loading')
    const text = get('preview-loading-text')
    text.textContent = 'Settling sand…'
    loading.hidden = false
    mainArea().inert = true
    await art.settle(first, (done) => { text.textContent = `Settling sand… ${Math.floor(done * 100)}%` })
    loading.hidden = true
    mainArea().inert = false
    playback.draw(first)
    playback.stop()
    editor.refresh()
    if (art.measuring) say('Timing the film. Export is ready in a moment.')
  }
}

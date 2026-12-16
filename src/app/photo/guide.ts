import { button, get, input, updateRange } from '../dom.ts'
import type { Editor, Guide } from '../editor.ts'

// A photo shown over the glass, to trace by hand. It is not in the film.
export function tracingGuide(
  editor: Pick<Editor, 'tabs' | 'playback' | 'arm' | 'photos' | 'photo' | 'refresh'>,
): Guide {
  let image: HTMLImageElement | undefined
  function show(next?: HTMLImageElement) {
    const { playback, arm } = editor
    playback.stop()
    image = next
    if (arm.inspecting) arm.inspect(false)
    if (next) editor.tabs.show('photo')
    editor.refresh()
    button('remove').hidden = get('guide-controls').hidden = !image
    updateRange(input('opacity'))
    get('opacity-value').textContent = input('opacity').value + '%'
    playback.draw(1, true)
    playback.stop()
    editor.photos.mark()
  }
  button('remove').onclick = () => show()
  input('opacity').oninput = () => show(image)
  button('guide-to-image').onclick = () => {
    if (!image) return
    editor.photo.direct(image)
    get('image-tools').scrollIntoView({ block: 'nearest' })
  }
  // Trace the open photo by hand instead of converting it.
  button('trace').onclick = () => {
    const open = editor.photo.image
    if (!open) return
    editor.photo.close()
    show(open)
    get('guide-controls').scrollIntoView({ block: 'nearest' })
  }
  return {
    get image() { return image },
    show,
  }
}

import { button, pressed, toggle } from '../dom.ts'
import type { Editor, Workspace } from '../editor.ts'

export function theme(light: boolean) {
  document.body.dataset.look = light ? 'light' : 'dark'
  toggle('theme', light)
  const label = light ? 'Switch to dark theme' : 'Switch to light theme'
  button('theme').title = label
  button('theme').setAttribute('aria-label', label)
}

// How the page is laid out around the film: its theme, the film on its own
// and the wide Inspector.
export function workspace(editor: Pick<Editor, 'settings' | 'pen' | 'playback' | 'timeline'>): Workspace {
  button('theme').onclick = () => {
    theme(!pressed('theme'))
    editor.timeline.refresh()
    editor.settings.save()
  }
  button('focus').onclick = () => {
    if (editor.pen.inking) {
      editor.pen.leave()
      editor.playback.draw(1)
    }
    widen(false)
    const focus = document.body.classList.toggle('film-only')
    toggle('focus', focus)
    const label = focus ? 'Show Inspector' : 'Film only'
    button('focus').title = `${label} (${focus ? 'Esc' : 'F'})`
    button('focus').setAttribute('aria-label', label)
  }
  function widen(wide: boolean) {
    document.body.classList.toggle('kit-wide', wide)
    toggle('widen', wide)
    const label = wide ? 'Narrow Inspector' : 'Widen Inspector'
    button('widen').title = `${label} (${wide ? 'Esc' : 'W'})`
    button('widen').setAttribute('aria-label', label)
  }
  button('widen').onclick = () => widen(!pressed('widen'))
  // The wide Inspector floats over the stage; touching the stage folds it back
  // without also drawing, seeking or orbiting underneath.
  document.querySelector('.film')!.addEventListener(
    'pointerdown',
    (event) => {
      if (!pressed('widen')) return
      event.preventDefault()
      event.stopPropagation()
      widen(false)
    },
    { capture: true },
  )
  return { widen }
}

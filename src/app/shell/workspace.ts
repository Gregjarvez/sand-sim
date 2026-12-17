import { button, pressed, toggle } from '../dom.ts'
import type { Editor, Workspace } from '../editor.ts'

export function theme(light: boolean) {
  document.body.dataset.look = light ? 'light' : 'dark'
  toggle('theme', light)
  button('theme').title = light ? 'Switch to dark theme' : 'Switch to light theme'
}

// How the page is laid out around the film: its theme, the film on its own
// and the wide settings sheet.
export function workspace(editor: Pick<Editor, 'settings' | 'pen' | 'playback'>): Workspace {
  button('theme').onclick = () => {
    theme(!pressed('theme'))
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
    button('focus').title = focus ? 'Show settings (Esc)' : 'Film only (F)'
  }
  function widen(wide: boolean) {
    document.body.classList.toggle('kit-wide', wide)
    toggle('widen', wide)
    const label = wide ? 'Narrow settings' : 'Widen settings'
    button('widen').title = `${label} (${wide ? 'Esc' : 'W'})`
    button('widen').setAttribute('aria-label', label)
  }
  button('widen').onclick = () => widen(!pressed('widen'))
  // The wide settings sheet floats over the stage; touching the stage folds it back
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

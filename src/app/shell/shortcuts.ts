import { button, get, input, mainArea, pressed } from '../dom.ts'
import type { Editor } from '../editor.ts'
import { tabNames } from './tabs.ts'

// Shortcuts listed in the help sheet, grouped as they are used.
const press = (...keys: string[]) => keys.map((key) => `<kbd>${key}</kbd>`).join('')
const shortcuts: [string, string][] = [
  ['Play or pause', press('Space')],
  ['Step one frame', press('←', '→')],
  ['Step one second', press('⇧', '←', '→')],
  ['Start or end', press('Home', 'End')],
  ['Previous or next shot', press('↑', '↓')],
  ['Cut at the playhead', press('C')],
  ['Merge into the shot before', press('Delete')],
  ['Cut out of the film', press('X')],
  ['Select several shots', press('⇧') + ' click'],
  ['Zoom the timeline', press('+', '−', '0')],
  ['Show or hide the tracks', press('T')],
  ['Sound', press('M')],
  ['Film only', press('F')],
  ['Guides', press('G')],
  ['Vertical or landscape', press('O')],
  ['Orbit the camera', press('⌥') + ' drag'],
  ['Inspect the arm', press('I')],
  ['Save a still', press('S')],
  ['Export', press('E')],
  ['Storyboard', press('B')],
  ['Inspector tabs', press('1') + '–' + press('5')],
  ['Widen Inspector', press('W')],
  ['Undo', press('⌘', 'Z')],
  ['Redo', press('⇧', '⌘', 'Z')],
  ['Back or close', press('Esc')],
]

export const shortcutSheet = `
<dialog id="keys" aria-labelledby="keys-title">
  <div class="dialog-head"><h2 id="keys-title">Keyboard shortcuts</h2><div class="spacer"></div>
    <button type="button" data-close aria-label="Close" title="Close (Esc)"><i data-lucide="x"></i></button></div>
  <dl>${shortcuts.map(([name, keys]) => `<dt>${name}</dt><dd>${keys}</dd>`).join('')}</dl>
</dialog>`

export function keyboardShortcuts(
  editor: Pick<Editor, 'art' | 'settings' | 'tabs' | 'workspace' | 'playback' | 'cut' | 'timeline' | 'arm' | 'pen' | 'exporter'>,
) {
  const main = mainArea()
  document.addEventListener('keydown', (event) => {
    const { art, settings, tabs, workspace, playback, cut, timeline, arm, pen, exporter } = editor
    if (main.inert || event.altKey || pen.pointer !== undefined || document.querySelector('dialog[open]')) return
    if (event.target instanceof HTMLTextAreaElement) return
    const key = event.key.toLowerCase()
    const field = event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement
    if (event.ctrlKey || event.metaKey) {
      if (key === 'z' && !field) {
        event.preventDefault()
        button(event.shiftKey ? 'redo' : 'undo').click()
      }
      return
    }
    if (key === 'escape') {
      if (pressed('widen')) workspace.widen(false)
      else if (cut.picked.length) cut.pick([])
      else if (pressed('focus')) button('focus').click()
      else if (arm.inspecting) button('inspect').click()
      else if (pen.inking) {
        pen.leave()
        playback.draw(1, true)
      }
      return
    }
    if (!event.repeat && !(field && event.target !== input('position'))) {
      if (key === 'm') button('listen').click()
      if (key === 'i') button('inspect').click()
      if (key === 'b') button('storyboard-open').click()
      if (key === 'f') button('focus').click()
      if (key === 'w' && !pressed('focus')) button('widen').click()
      if (key === 'g') button('guides').click()
      if (key === 'o' && !main.inert && !exporter.running) button('format-chip').click()
      if (key === 's') button('still').click()
      if (key === 'e' && !button('export').disabled) button('export').click()
      if (key === '?') get<HTMLDialogElement>('keys').showModal()
      if (!key.startsWith('arrow')) timeline.press(key)
      const index = Number(key) - 1
      if (Number.isInteger(index) && tabNames[index]) {
        tabs.show(tabNames[index])
        settings.save()
      }
    }
    if (field && event.target !== input('position')) return
    if ((key === 'arrowleft' || key === 'arrowright') && event.target instanceof HTMLElement && event.target.role === 'tab') {
      event.preventDefault()
      const i = tabNames.indexOf(tabs.current) + (key === 'arrowright' ? 1 : -1)
      tabs.show(tabNames[(i + tabNames.length) % tabNames.length], true)
      settings.save()
      return
    }
    if (event.code === 'Space' && !(event.target instanceof HTMLButtonElement)) {
      event.preventDefault()
      if (!event.repeat) button('replay').click()
    }
    if ((key === 'arrowleft' || key === 'arrowright') && event.target instanceof HTMLButtonElement) {
      const group = event.target.closest('[role="group"]')
      if (group) {
        event.preventDefault()
        const choices = [...group.querySelectorAll('button')]
        const i = choices.indexOf(event.target) + (key === 'arrowright' ? 1 : -1)
        const next = choices[(i + choices.length) % choices.length]
        next.focus()
        next.click()
        return
      }
    }
    if (pen.inking || input('position').disabled) return
    if ((key === 'arrowup' || key === 'arrowdown') && timeline.press(key)) return event.preventDefault()
    if (['arrowleft', 'arrowright', 'home', 'end'].includes(key)) {
      event.preventDefault()
      if (playback.timing?.retimed && key.startsWith('arrow')) {
        playback.seekScreen(playback.playhead + (key === 'arrowleft' ? -1 : 1) * (event.shiftKey ? 1 : 1 / 60))
        return
      }
      const step = (event.shiftKey ? 1 : 1 / 60) / art.duration
      playback.seek(key === 'home' ? 0 : key === 'end' ? 1 : playback.position + (key === 'arrowleft' ? -step : step))
    }
  })
}

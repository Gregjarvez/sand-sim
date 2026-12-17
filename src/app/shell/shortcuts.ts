import { button, get, input, mainArea, pressed } from '../dom.ts'
import type { Editor } from '../editor.ts'
import { tabNames } from './tabs.ts'

// Shortcuts listed in the help sheet, grouped as they are used.
const shortcuts: [string, string[]][] = [
  ['Play or pause', ['Space']],
  ['Step a frame / a second', ['←', '→', '⇧']],
  ['Start / end', ['Home', 'End']],
  ['Preview sound', ['M']],
  ['Inspect the arm', ['I']],
  ['Safe-zone guides', ['G']],
  ['Vertical or landscape', ['O']],
  ['Save a still', ['S']],
  ['Export', ['E']],
  ['Storyboard', ['B']],
  ['Inspector tabs', ['1', '–', '5']],
  ['Film only', ['F']],
  ['Wide settings', ['W']],
  ['Undo / redo', ['⌘', 'Z', '⇧']],
  ['Orbit the camera', ['⌥', 'drag']],
  ['Back / close', ['Esc']],
]

export const shortcutSheet = `
<dialog id="keys" aria-labelledby="keys-title">
  <div class="dialog-head"><h2 id="keys-title">Keyboard shortcuts</h2><div class="spacer"></div>
    <button type="button" data-close aria-label="Close"><i data-lucide="x"></i></button></div>
  <dl>${shortcuts.map(([name, keys]) => `<dt>${name}</dt><dd>${keys.map((k) => `<kbd>${k}</kbd>`).join('')}</dd>`).join('')}</dl>
</dialog>`

export function keyboardShortcuts(
  editor: Pick<Editor, 'art' | 'settings' | 'tabs' | 'workspace' | 'playback' | 'arm' | 'pen' | 'exporter'>,
) {
  const main = mainArea()
  document.addEventListener('keydown', (event) => {
    const { art, settings, tabs, workspace, playback, arm, pen, exporter } = editor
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

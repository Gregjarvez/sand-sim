import { backlight, diffuser } from '../../sand/backlight.ts'
import { choice } from '../../ui/choice.ts'
import { diagram } from '../../ui/diagrams.ts'
import { button, get, input, select, showPercent, updateRange } from '../dom.ts'
import type { Choices, Editor, LightControls } from '../editor.ts'

// Read the lamp from its dial and paint the dial with it.
export function showLamp(choices: Choices) {
  const hue = input('light-hue'), tint = input('light-tint'), brightness = input('light-brightness')
  const angle = hue.valueAsNumber
  choices.lamp = backlight(angle, tint.valueAsNumber)
  const dial = hue.parentElement!
  dial.style.setProperty('--angle', angle + 'deg')
  dial.style.setProperty('--lamp', `rgb(${diffuser(choices.lamp).join(' ')})`)
  get('hue-value').textContent = angle + '°'
  hue.setAttribute('aria-valuetext', angle + ' degrees')
  for (const [range, output] of [[tint, 'tint-value'], [brightness, 'brightness-value']] as const) {
    const value = range.value + '%'
    get(output).textContent = value
    range.setAttribute('aria-valuetext', value)
    updateRange(range)
  }
}

// Strength and size only mean something once the light is on.
function showGlow() {
  const off = select('glow-source').value === 'off'
  get('glow-controls').hidden = off
  for (const id of ['glow-strength', 'glow-pool']) input(id).disabled = off
}

// The table light's dial, and the local light under and over the glass.
export function tableLight(
  editor: Pick<Editor, 'art' | 'choices' | 'settings' | 'playback' | 'photo'>,
): LightControls {
  const { art, choices, settings } = editor
  const hue = input('light-hue'), tint = input('light-tint'), brightness = input('light-brightness')

  // Local light: strength and pool size relight the same plan.
  for (const id of ['glow-strength', 'glow-pool']) {
    const range = input(id)
    showPercent(range)
    range.oninput = () => {
      showPercent(range)
      art.configure(settings.read())
      editor.playback.draw(editor.playback.position)
    }
    range.onchange = () => settings.save()
  }

  function relight() {
    const { playback, photo } = editor
    showLamp(choices)
    art.configure(settings.read())
    playback.draw(playback.position, playback.position === 1 && !playback.playing)
    if (photo.drawn && playback.position === 1) photo.showSand()
  }
  hue.oninput = tint.oninput = brightness.oninput = relight
  hue.onchange = tint.onchange = brightness.onchange = () => settings.save()

  // Use the native range for keyboard and assistive input. Pointer angles
  // follow the colour wheel clockwise from red at twelve o'clock.
  function turnDial(event: PointerEvent) {
    if (!hue.hasPointerCapture(event.pointerId)) return
    const rect = hue.getBoundingClientRect()
    const x = event.clientX - rect.left - rect.width / 2
    const y = event.clientY - rect.top - rect.height / 2
    if (Math.hypot(x, y) < 5) return
    const next = (Math.round(Math.atan2(x, -y) * 180 / Math.PI) + 360) % 360
    if (next === hue.valueAsNumber) return
    hue.valueAsNumber = next
    relight()
  }
  hue.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0) return
    event.preventDefault()
    hue.focus({ preventScroll: true })
    hue.setPointerCapture(event.pointerId)
    turnDial(event)
  }
  hue.onpointermove = turnDial
  hue.onlostpointercapture = () => settings.save()
  button('reset-light').onclick = () => {
    hue.value = hue.defaultValue
    tint.value = tint.defaultValue
    brightness.value = brightness.defaultValue
    relight()
    settings.save()
  }

  choice(select('light-cue'), {
    tips: {
      none: 'This light for the whole film',
      opening: 'Opens in warm white. The knobs turn to this light before drawing',
      reveal: 'Opens in warm white. The knobs turn to this light after drawing',
    },
  })
  choice(select('glow-source'), {
    layout: 'stack',
    art: { off: diagram('off'), glass: diagram('glass'), lamp: diagram('lamp'), both: diagram('both') },
    tips: {
      off: 'The table lights evenly',
      glass: 'A soft pool under the glass follows the work',
      lamp: 'A warm lamp lights the sand being drawn',
      both: 'The pool and the lamp together',
    },
  })
  showGlow()
  return {
    show() {
      showLamp(choices)
      showGlow()
    },
  }
}

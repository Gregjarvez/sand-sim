import type { GlowSource } from '../../replay/glow.ts'
import { backlight, diffuser } from '../../sand/backlight.ts'
import { button, get, input, select, updateRange } from '../dom.ts'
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

const hasRobot = () => input('machine').checked && select('mechanism').value === 'pivot'

function showGlow() {
  const source = select('glow-source').value as GlowSource
  for (const id of ['glow-strength', 'glow-pool']) input(id).disabled = source === 'off'
  get('glow-note').textContent = source === 'off'
    ? 'The table lights evenly, as it always has.'
    : (hasRobot() ? 'Mica turns the GLOW knob' : 'The GLOW knob turns') +
      ' as the drawing starts and again at the reveal. ' +
      (source === 'lamp' ? 'A warm lamp lights the sand being drawn.'
        : 'A soft pool follows the work, the subject brightens at the reveal and the table eases back at the end.')
}

function showCue() {
  const robot = hasRobot()
  const cue = select('light-cue').value
  get('cue-note').textContent =
    cue === 'opening'
      ? robot
        ? 'The film opens in warm white. Before drawing, the arm turns the colour and tint knobs to this light.'
        : 'The film opens in warm white. The knobs turn to this light on their own as the drawing begins.'
      : cue === 'reveal'
        ? robot
          ? 'The film opens in warm white. After the drawing the arm turns the colour and tint knobs to this light.'
          : 'The film opens in warm white. After the drawing the knobs turn to this light on their own.'
        : 'The knobs on the lightbox hold this colour for the whole film.'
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
    const label = range.parentElement!.querySelector('output')!
    const sync = () => {
      updateRange(range)
      label.textContent = range.value + '%'
    }
    sync()
    range.oninput = () => {
      sync()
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

  function explain() {
    showCue()
    showGlow()
  }
  explain()
  return { show: () => showLamp(choices), explain }
}

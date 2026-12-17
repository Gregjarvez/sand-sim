import { reorient, type Axis } from '../../camera/camera.ts'
import { fits, formats, fullFormat, orientations, type Format, type Orientation } from '../../camera/delivery.ts'
import { choice } from '../../ui/choice.ts'
import { diagram } from '../../ui/diagrams.ts'
import { button, filmCanvas, get, pressed, select, toggle } from '../dom.ts'
import type { Editor, Frame } from '../editor.ts'

// The frame the film is shot in and the format cut from it. Every format is
// cut from the picture the preview shows, so a crop never changes the camera
// or the drawing.
export function filmFrame(
  editor: Pick<Editor, 'choices' | 'settings' | 'camera' | 'photo'>,
): Frame {
  const { choices } = editor
  const canvas = filmCanvas()
  const radios = () => document.querySelectorAll<HTMLInputElement>('input[name=format]')

  function format(): Format {
    const value = document.querySelector<HTMLInputElement>('input[name=format]:checked')?.value
    return value && Object.hasOwn(formats, value) && fits(value as Format, choices.orientation)
      ? (value as Format)
      : fullFormat[choices.orientation]
  }
  function choose(next: Format) {
    for (const radio of radios()) radio.checked = radio.value === next
  }

  // Size the preview, guides and export choices to the film's frame.
  function show() {
    select('orientation').value = choices.orientation
    select('drawing-axis').value = choices.axis
    const { width: w, height: h } = orientations[choices.orientation]
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    const landscape = choices.orientation === 'landscape'
    canvas.parentElement!.classList.toggle('landscape', landscape)
    const overlay = get('overlay')
    overlay.setAttribute('viewBox', `0 0 ${w} ${h}`)
    overlay.querySelector('.portrait-guides')!.toggleAttribute('hidden', landscape)
    overlay.querySelector('.landscape-guides')!.toggleAttribute('hidden', !landscape)
    get('format-chip').textContent = (landscape ? '16:9' : '9:16') + ` · ${w} × ${h}`
    // Keep the chosen format when it can be cut from this frame.
    choose(format())
  }

  // Turn the film between vertical and landscape. A fixed camera keeps its
  // named position; automatic cameras reframe every shot for the new frame.
  function orient(next: Orientation, settled = true) {
    const before = choices.orientation
    select('orientation').value = next
    if (before === next) return
    choices.orientation = next
    if (choices.view && !choices.tracking) choices.view = reorient(choices.view, before, next, choices.axis)
    show()
    editor.camera.show()
    if (settled) editor.settings.apply('orientation')
  }

  // Lay the drawing across or along the tray. The camera moves round to
  // keep it upright, and an open photo is fitted again for the next drawing.
  function lay(next: Axis, settled = true) {
    const before = choices.axis
    select('drawing-axis').value = next
    if (before === next) return
    choices.axis = next
    if (choices.view && !choices.tracking)
      choices.view = reorient(choices.view, choices.orientation, choices.orientation, before, next)
    editor.photo.refit()
    editor.camera.show()
    if (settled) editor.settings.apply('drawing-axis')
  }

  choice(select('orientation'), { art: { portrait: diagram('portrait'), landscape: diagram('landscape') } })
  choice(select('drawing-axis'), {
    art: { across: diagram('across'), along: diagram('along') },
    tips: {
      across: 'The drawing stands across the tray',
      along: 'The drawing lies along the tray, filmed from its end. Best for a tall subject in 9:16',
    },
  })
  show()
  select('orientation').onchange = () => orient(select('orientation').value as Orientation)
  select('drawing-axis').onchange = () => lay(select('drawing-axis').value as Axis)
  button('format-chip').onclick = () => orient(choices.orientation === 'landscape' ? 'portrait' : 'landscape')
  button('guides').onclick = () => {
    toggle('guides', !pressed('guides'))
    get('overlay').toggleAttribute('hidden', !pressed('guides'))
    editor.settings.save()
  }
  get('overlay').toggleAttribute('hidden', !pressed('guides'))

  return { format, choose, orient, lay }
}

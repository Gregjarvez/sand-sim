import { clampView, presetOf, views, viewsFor, type View } from '../../camera/camera.ts'
import { automaticViews, type AutomaticView } from '../../camera/framing.ts'
import { choice } from '../../ui/choice.ts'
import { diagram } from '../../ui/diagrams.ts'
import { get, input, say, select, updateRange } from '../dom.ts'
import type { Camera, Editor } from '../editor.ts'
import { steering } from './steering.ts'

// Each manual control with its name and unit.
export const boom: Record<keyof View, [string, string]> = {
  orbit: ['Orbit', '°'],
  tilt: ['Tilt', '°'],
  distance: ['Distance', ' cm'],
  lens: ['Lens', ' mm'],
  x: ['Move right', ' cm'],
  y: ['Move back', ' cm'],
  z: ['Aim height', ' cm'],
  roll: ['Roll', '°'],
  stop: ['Aperture', ''],
}
export const viewKeys = Object.keys(boom) as (keyof View)[]

// Where the film is shot from: an automatic camera, a preset or the sliders.
export function filmCamera(
  editor: Pick<Editor, 'art' | 'drawing' | 'choices' | 'settings' | 'playback' | 'arm' | 'pen'>,
): Camera {
  const { art, drawing, choices, settings } = editor
  choice(select('move'), {
    layout: 'stack',
    art: { still: diagram('still'), handheld: diagram('handheld'), push: diagram('push'), arc: diagram('arc') },
  })
  const presets = () => viewsFor(choices.orientation, choices.axis)

  function show() {
    const { view, tracking, overheadArm } = choices
    const pivot = select('mechanism').value === 'pivot'
    const note = get('camera-note')
    note.hidden = !view || tracking !== 'arm' || (input('machine').checked && pivot)
    select('camera').value = view ? (tracking ?? presetOf(view, choices.orientation, choices.axis) ?? 'custom') : 'flat'
    get('manual-camera').hidden = !!tracking
    get('head-controls').hidden = !pivot || (!view && !overheadArm)
    input('scout').disabled = !input('machine').checked
    const noMica = !input('scout').checked || !input('machine').checked || !pivot
    select('marker-pip').disabled = get<HTMLFieldSetElement>('pip-fields').disabled = noMica
    get('beat-note').hidden = !noMica
    get('boom').hidden = !view
    // The machine stands in the 3D set. The flat plate has no room for it.
    input('machine').disabled = !view && (!overheadArm || select('mechanism').value === 'bridge')
    select('mechanism').disabled = !view
    if (!view) return
    for (const key of viewKeys) {
      const range = input('view-' + key)
      range.valueAsNumber = view[key]
      updateRange(range)
      get('view-' + key + '-value').textContent =
        key === 'stop'
          ? view.stop >= 16
            ? 'f/16 · all sharp'
            : 'f/' + view.stop.toFixed(1)
          : Math.round(view[key]) + boom[key][1]
    }
  }

  // Redraw immediately while the camera moves and save once it rests.
  function move(next: View | undefined, settled = true, automatic?: AutomaticView) {
    const { playback, pen, arm } = editor
    if (pen.inking) pen.leave()
    if (arm.inspecting) arm.inspect(false)
    choices.tracking = automatic
    choices.view = next && clampView(next)
    show()
    if (settled) settings.apply('camera')
    else {
      art.configure(settings.read())
      playback.draw(playback.position, playback.position === 1 && !playback.playing)
    }
  }

  select('camera').onchange = () => {
    const { playback } = editor
    const choice = select('camera').value
    if (Object.hasOwn(automaticViews, choice)) {
      if (!playback.playing && choice === 'story') playback.place(0)
      else if (!playback.playing && (choice === 'detail' || choice === 'arm') && drawing.strokes.length)
        playback.place(art.contactAt(playback.position === 1 ? 0.5 : playback.position))
      move(presets().crane, true, choice as AutomaticView)
      return
    }
    move(
      choice === 'flat'
        ? undefined
        : Object.hasOwn(views, choice)
          ? { ...presets()[choice as keyof typeof views] }
          : choices.view,
    )
  }
  for (const key of viewKeys) {
    const range = input('view-' + key)
    range.oninput = () => move({ ...(choices.view ?? presets().crane), [key]: range.valueAsNumber }, false)
    range.onchange = () => settings.apply('camera')
  }
  show()
  const drag = steering(editor, move)

  return {
    get steering() { return drag.active },
    presets,
    move,
    show,
    preview() {
      if (choices.tracking === 'story') return 0
      if (choices.tracking === 'detail' || choices.tracking === 'arm') return art.contactAt(0.5)
      return drawing.recipe ? 0.52 : 1
    },
    fallBack() {
      if (!choices.view || art.camera) return false
      // Follow the flat table's original bowl position on this device.
      choices.view = undefined
      choices.overheadArm = true
      show()
      select('camera').disabled = true
      art.configure(settings.read())
      say('The 3D camera needs WebGL 2. Showing the flat view.')
      return true
    },
  }
}

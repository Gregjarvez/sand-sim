import { gate, type View } from '../../camera/camera.ts'
import { filmCanvas } from '../dom.ts'
import type { Camera, Editor } from '../editor.ts'

// Option-drag moves the camera instead of the sand, and Option-scroll moves
// it in and out.
export function steering(
  editor: Pick<Editor, 'art' | 'choices' | 'settings' | 'playback' | 'pen'>,
  move: Camera['move'],
) {
  const { art, choices } = editor
  const canvas = filmCanvas()
  let grip: { id: number; x: number; y: number; from: View } | undefined
  // An automatic camera is taken over from where it stands.
  const standing = (view: View) => choices.tracking && art.view ? art.view : view

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!e.altKey || !choices.view || editor.pen.pointer !== undefined) return
      e.preventDefault()
      const from = standing(choices.view)
      move({ ...from, distance: from.distance * Math.exp(e.deltaY * 0.0015) }, false)
      editor.settings.save()
    },
    { passive: false },
  )
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || editor.pen.pointer !== undefined || grip) return
    if (!e.altKey || editor.pen.inking || !choices.view) return
    editor.playback.stop()
    grip = { id: e.pointerId, x: e.clientX, y: e.clientY, from: standing(choices.view) }
    canvas.setPointerCapture(e.pointerId)
  })
  canvas.addEventListener('pointermove', (e) => {
    if (grip?.id !== e.pointerId) return
    const { from } = grip
    const rect = canvas.getBoundingClientRect()
    const dx = e.clientX - grip.x,
      dy = e.clientY - grip.y
    if (e.shiftKey) {
      // Slide the point of interest with the picture, along the table.
      const span = (2 * from.distance * (gate(choices.orientation).up / from.lens)) / rect.height
      const o = (from.orbit * Math.PI) / 180
      const across = -dx * span,
        along = (dy * span) / Math.max(0.3, Math.sin((from.tilt * Math.PI) / 180))
      move(
        {
          ...from,
          x: from.x + across * Math.cos(o) - along * Math.sin(o),
          y: from.y + across * Math.sin(o) + along * Math.cos(o),
        },
        false,
      )
    } else {
      let orbit = from.orbit - dx * 0.3
      orbit -= 360 * Math.round(orbit / 360)
      move({ ...from, orbit, tilt: from.tilt + dy * 0.25 }, false)
    }
  })
  canvas.addEventListener('lostpointercapture', (e) => {
    if (grip?.id !== e.pointerId) return
    grip = undefined
    editor.settings.save()
  })
  return {
    get active() { return !!grip },
  }
}

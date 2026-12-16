import { onGlass, type View } from '../../camera/camera.ts'
import { height, width, type Point } from '../../sand/sand.ts'
import { left, top } from '../../stage/stage.ts'
import { compositionTitle } from '../../story/composition.ts'
import { plateWindow } from '../../tools/film.ts'
import { button, filmCanvas, get, inspectorPanels, pressed, select, toggle } from '../dom.ts'
import type { Editor, Pen } from '../editor.ts'
import { unfold } from '../shell/folds.ts'

// Drawing on the glass with the pointer. A preset remains intact until the
// first new stroke, so backing out of the empty surface restores the film.
export function drawingPen(
  editor: Pick<Editor, 'art' | 'drawing' | 'choices' | 'settings' | 'history' | 'store' | 'tabs' | 'playback' | 'camera' | 'arm' | 'tool' | 'guide' | 'refresh'>,
): Pen {
  const { art, drawing, choices } = editor
  const canvas = filmCanvas()
  let inking = false
  let pointer: number | undefined
  let fixed: View | undefined

  function leave() {
    inking = false
    if (drawing.recipe) art.reset(drawing.strokes)
    editor.tool.show(drawing.recipe)
    editor.refresh()
  }
  function toggleInk() {
    const { playback } = editor
    if (pointer !== undefined) return
    playback.stop()
    if (inking) {
      leave()
      if (!button('replay').disabled) playback.play()
      else playback.draw(1, true)
      return
    }
    editor.arm.inspect(false)
    inking = true
    if (drawing.recipe) art.reset([])
    editor.tool.show()
    editor.refresh()
    // Bring the drawing tools into view below the examples.
    const panels = inspectorPanels()
    editor.tabs.show('draw')
    unfold(get('hint'))
    unfold(get('size'))
    panels.scrollTop += get('hint').getBoundingClientRect().top - panels.getBoundingClientRect().top - 60
    playback.draw(1, true)
    playback.stop()
  }
  button('ink').onclick = toggleInk
  button('ink-done').onclick = toggleInk

  function pointAt(e: PointerEvent): Point | undefined {
    const rect = canvas.getBoundingClientRect()
    const u = (e.clientX - rect.left) / rect.width,
      v = (e.clientY - rect.top) / rect.height
    // Through a moving camera, the pointer lands where its ray meets the glass.
    const { camera } = art
    const plate = plateWindow(choices.orientation === 'landscape')
    const hit = camera ? onGlass(camera, u, v) : [plate.x + u * plate.width - left, plate.y + v * plate.height - top]
    if (!hit) return
    return [Math.round(hit[0]), Math.round(hit[1]), e.pointerType === 'pen' ? 0.35 + e.pressure : 1]
  }

  // Profiles depend on the far tip of the completed path. Trace a
  // thin, stable guide while dragging, then replay the full stroke on lift.
  function previewMark() {
    const { strokes } = drawing
    const last = strokes.at(-1)!
    const preview = last.expression?.aperture || last.expression?.pitch
      ? [...strokes.slice(0, -1), { ...last, radius: Math.min(4, last.radius), pressure: 0.5, expression: undefined }]
      : strokes
    art.reset(preview, 'drag')
    editor.playback.draw(1, true)
  }

  canvas.onpointerdown = (e) => {
    const { playback, arm, guide } = editor
    if (e.button !== 0 || pointer !== undefined || editor.camera.steering) return
    // Option-drag belongs to the camera.
    if (e.altKey && !inking) return
    const { recipe, study, strokes } = drawing
    if (
      !inking &&
      (arm.inspecting || ((recipe || study || compositionTitle(strokes)) && !guide.image) || pressed('focus') || (playback.playing && strokes.length && choices.tracking))
    ) {
      if (!button('replay').disabled) playback.play()
      return
    }
    const p = pointAt(e)
    if (!p || p[0] < 0 || p[0] > width || p[1] < 0 || p[1] > height) return
    pointer = e.pointerId
    canvas.setPointerCapture(pointer)
    playback.stop()
    editor.history.remember()
    if (inking && recipe) {
      drawing.strokes = []
      drawing.story = {}
      art.configure(editor.settings.read())
    }
    drawing.recipe = undefined
    fixed = choices.tracking && !inking ? art.view : undefined
    drawing.study = undefined
    drawing.strokes = [...drawing.strokes, editor.tool.begin(p)]
    previewMark()
    playback.stop()
  }
  canvas.onpointermove = (e) => {
    if (pointer !== e.pointerId) return
    const list = drawing.strokes.at(-1)!.points
    const events = e.getCoalescedEvents?.()
    for (const event of events?.length ? events : [e]) {
      const p = pointAt(event),
        prev = list.at(-1)!
      if (!p) continue
      const margin = select('mechanism').value === 'pivot' && choices.view ? 0 : -80
      p[0] = Math.max(margin, Math.min(width - margin, p[0]))
      p[1] = Math.max(margin, Math.min(height - margin, p[1]))
      if (Math.hypot(prev[0] - p[0], prev[1] - p[1]) >= 2) list.push(p)
    }
    previewMark()
  }
  canvas.onlostpointercapture = (e) => {
    if (pointer !== e.pointerId) return
    const { playback } = editor
    pointer = undefined
    fixed = undefined
    const gesture = editor.tool.finish(drawing.strokes.at(-1)!)
    if (gesture) drawing.strokes = [...drawing.strokes.slice(0, -1), ...gesture]
    editor.store.save()
    const { strokes, bare } = drawing
    // Gesture pressure and braking depend on the complete length. Replay
    // the finished path once to replace the incremental pointer preview.
    if (strokes.at(-1)?.expression) {
      art.reset(strokes, 'replace', bare)
      playback.draw(1, true)
      return
    }
    if (art.backend === '2d' && (bare || strokes.at(-1)?.tip === 'rake')) {
      art.reset(strokes, 'lift')
      playback.draw(1, true)
    }
    if (art.backend === '3d') {
      art.reset(strokes, 'lift')
      playback.settle()
    }
  }

  return {
    get inking() { return inking },
    get pointer() { return pointer },
    get fixed() { return fixed },
    toggle: toggleInk,
    leave,
    close() { inking = false },
    refresh() {
      const { bare } = drawing
      get('hint').textContent = bare
        ? 'Pour to darken the glass. Lift sand to bring back the light. Repeat a pass to deepen the effect.'
        : 'Drag on the glass. Lift between strokes, then select Done drawing to watch the machine.'
      button('ink').querySelector('span')!.textContent = inking ? 'Done drawing' : 'Draw a path'
      toggle('ink', inking)
      get('hint').hidden = !inking
      get('ink-bar').hidden = !inking
      get('ink-text').textContent = editor.guide.image
        ? 'Tracing the guide · lift between strokes'
        : bare
          ? 'Pouring on glass · lift between strokes'
          : 'Drawing in sand · lift between strokes'
    },
  }
}

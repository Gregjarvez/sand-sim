import { ArrowDown, ArrowUp } from 'lucide'
import { materials } from '../../sand/material.ts'
import { ease, type Elbow } from '../../robot/pivot.ts'
import { tools } from '../../tools/changer.ts'
import { scale } from '../../tools/film.ts'
import { stroke as quillStroke } from '../../tools/quill.ts'
import { choice } from '../../ui/choice.ts'
import { relabel } from '../../ui/icons.ts'
import { button, get, input, inspectorPanels, pressed, reducedMotion, select, toggle, updateRange } from '../dom.ts'
import type { Arm, Editor } from '../editor.ts'
import { unfold } from '../shell/folds.ts'

// The drawing machine: its controls, and a closer look at the arm, its tool
// changes and the tip.
export function drawingArm(
  editor: Pick<Editor, 'art' | 'drawing' | 'choices' | 'settings' | 'tabs' | 'playback' | 'pen' | 'refresh'>,
): Arm {
  const { art, drawing, choices, settings } = editor
  const sides = document.querySelectorAll<HTMLButtonElement>('[data-side]')
  let inspecting = false
  choice(select('mechanism'))
  let lift = 0, liftFrame = 0

  function show() {
    for (const side of sides) side.setAttribute('aria-pressed', String(side.dataset.side === choices.elbow))
    get('zvalue').textContent = input('clearance').value + ' mm'
    updateRange(input('clearance'))
  }
  for (const side of sides)
    side.onclick = () => {
      choices.elbow = side.dataset.side as Elbow
      show()
      settings.apply('elbow')
    }
  input('clearance').oninput = () => {
    show()
    art.configure(settings.read())
    editor.playback.draw(editor.playback.position)
  }
  input('clearance').onchange = () => settings.apply('clearance')
  show()
  for (const id of ['feed', 'vibration']) {
    const slider = input(id)
    const display = () => {
      get(id + '-value').textContent = slider.value + '%'
      updateRange(slider)
    }
    display()
    slider.oninput = () => {
      display()
      if (!editor.playback.playing) settings.apply(id)
    }
    slider.onchange = () => settings.apply(id)
  }

  function resetLift() {
    cancelAnimationFrame(liftFrame)
    lift = 0
    toggle('lift', false)
    relabel(button('lift'), ArrowUp, 'Lift tip')
  }
  function inspect(on: boolean) {
    const { playback, tabs } = editor
    inspecting = on
    if (on) {
      tabs.show('stage')
      unfold(get('rack-controls'))
    }
    resetLift()
    toggle('inspect', on)
    button('inspect').setAttribute('aria-expanded', String(on))
    get('settings').hidden = !on
    if (on) {
      get('settings').scrollIntoView({ block: 'nearest' })
      const { position } = playback
      if (!drawing.strokes.length) playback.place((0.52 * art.lead) / art.duration)
      else if (position === 1 || !art.pivot || (art.pivot.extension === undefined && art.pivot.z > 0 && position * art.duration >= art.lead))
        playback.place(art.contactAt(position === 1 ? 0.52 : position))
      playback.stop()
    }
  }

  button('exchange').onclick = () => {
    const { playback } = editor
    const now = playback.position * art.duration - art.lead
    const events = art.exchanges
    const event = now <= 0 ? events[0] : (events.find((e) => e.start > now + 0.001) ?? events[0])
    if (!event) return
    resetLift()
    playback.stop()
    if (!inspecting) inspect(true)
    playback.seek((art.lead + event.start) / art.duration)
    playback.play()
  }
  button('inspect-pour').onclick = () => {
    const samples = art.score.samples
    const pour = samples.find((s) => s.action === 'pour' && !s.start) ?? samples.find((s) => s.action === 'pour')
    editor.playback.seek((pour?.t ?? art.lead * 0.52) / art.duration)
  }
  button('inspect').onclick = () => {
    const panels = inspectorPanels()
    inspect(!inspecting)
    editor.playback.draw(editor.playback.position)
    if (matchMedia('(max-width:760px)').matches) {
      if (inspecting)
        panels.scrollTop += get('machine-title').getBoundingClientRect().top - panels.getBoundingClientRect().top - 10
      else panels.scrollTop = 0
    }
    editor.refresh()
  }
  button('lift').onclick = () => {
    const { playback } = editor
    playback.stop()
    if (!pressed('lift') && art.pivot && art.pivot.extension === undefined && art.pivot.z > 0)
      playback.place(art.contactAt(playback.position))
    cancelAnimationFrame(liftFrame)
    const from = lift,
      to = pressed('lift') ? 0 : 1
    toggle('lift', !!to)
    relabel(button('lift'), to ? ArrowDown : ArrowUp, to ? 'Lower tip' : 'Lift tip')
    const start = performance.now()
    function animate(now: number) {
      const f = reducedMotion.matches ? 1 : ease(now, start, start + 340)
      lift = from + (to - from) * f
      playback.draw(playback.position)
      if (f < 1) liftFrame = requestAnimationFrame(animate)
    }
    animate(start)
  }

  return {
    get inspecting() { return inspecting },
    get lift() { return lift },
    inspect,
    resetLift,
    show,
    readOut() {
      const { pivot } = art
      if (inspecting && pivot) {
        const { base, joint, z, extension } = pivot
        get('compression').textContent = extension === undefined
          ? 'Spring ' + (pivot.compression / scale).toFixed(1) + ' mm'
          : 'Quill ' + ((quillStroke - extension) / scale).toFixed(1) + ' mm · Gate ' + Math.round(100 * pivot.gate) + '%'
        get('read1').textContent = Math.round(90 + (base * 180) / Math.PI) + '° base'
        get('read2').textContent = Math.round((Math.abs(joint) * 180) / Math.PI) + '° joint'
        get('read3').textContent = Math.round(z / scale) + (extension === undefined ? ' mm lift' : ' mm gap')
      }
      const state = pivot?.changer
      const tool = state?.mounted
      const knob = pivot?.knob
      const held = knob ? (knob === 'hue' ? 'Colour knob' : 'Tint knob') : tool ? tools[tool] : 'Empty'
      const current = art.loading ? materials[art.loading] : held
      get('attachment').textContent = state ? (state.phase ? state.phase + ' · ' : '') + current : ''
      get('exchange-row').hidden = !art.exchanges.length || !pivot || editor.pen.inking
    },
    refresh() {
      const { strokes, bare } = drawing
      const empty = !strokes.length && !art.lead
      get('opening').hidden = bare
      get('feed-control').hidden = !art.lead
      button('inspect-pour').hidden = !art.lead && !(bare && strokes.some((s) => s.action === 'pour'))
      if (empty && inspecting) inspect(false)
      button('inspect').hidden = select('mechanism').value !== 'pivot'
      button('lift').hidden = !strokes.length
      button('inspect').disabled =
        empty ||
        !input('machine').checked ||
        (!choices.view && !choices.overheadArm) ||
        editor.pen.inking ||
        select('mechanism').value !== 'pivot'
    },
  }
}

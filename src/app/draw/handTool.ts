import { flourish, gestureWidths, guideStroke, type GestureName } from '../../drawing/flourish.ts'
import { pattern, type Pattern, type Recipe } from '../../drawing/patterns.ts'
import type { Material } from '../../sand/material.ts'
import type { Stroke } from '../../sand/sand.ts'
import { tipWidth, type Tip } from '../../sand/tips.ts'
import { toolFor } from '../../tools/changer.ts'
import { get, input, select, updateRange } from '../dom.ts'
import type { Editor, HandTool } from '../editor.ts'

const hints: Partial<Record<GestureName, string>> = {
  fan: 'Pull through sand from root to tip. On release the stylus fans out five separate highlights.',
  ripples: 'Draw down through the sand. The stylus works across your path, alternating sides.',
  frond: 'Trace a stem from base to tip. The nozzle pours paired leaves along the curve.',
  whip: 'Trace a curve from tip to tip. Lift to see the stream widen and taper.',
  cast: 'Sweep across bare glass. The diffuser throws streaks that fade as the arm speeds up.',
  beads: 'Draw a trail of drops. A wider stream spaces the drops farther apart.',
  gather: 'Push a pile forward with the flat of the blade. Turn where you want the sand to settle.',
  curl: 'Draw through sand to bank a ridge. Reverse the direction to move the ridge to the other side.',
  pluck: 'Pull from the thick end of a highlight to its point. Try several quick strokes of different lengths.',
}

function listGestures(menu: HTMLSelectElement) {
  for (const name of Object.keys(gestureWidths) as GestureName[]) {
    const option = new Option(name[0].toUpperCase() + name.slice(1), name)
    const mark = guideStroke(name, [], 1)
    option.dataset.pour = String(mark.action === 'pour')
    if (mark.grip) option.dataset.grip = mark.grip
    menu.add(option)
  }
}

// What the hand draws with: the stroke, tip, width and pressure, or a
// gesture that shapes a whole path. The same controls tune an example.
export function handTool(
  editor: Pick<Editor, 'art' | 'drawing' | 'history' | 'store' | 'playback' | 'pen' | 'guide'>,
): HandTool {
  const { art, drawing } = editor
  const gesture = select('gesture'), contact = select('contact')
  const size = input('size'), pressure = input('pressure'), clump = input('clump')
  const brushes = document.querySelectorAll<HTMLButtonElement>('[data-tool]')
  const lastStroke = drawing.strokes.at(-1)
  let tip: Tip = drawing.recipe?.tip ?? lastStroke?.tip ?? 'stylus'
  // The gesture of the stroke being drawn now.
  let drawingGesture: GestureName | undefined
  listGestures(gesture)

  function show(recipe?: Recipe) {
    const { bare } = drawing
    const { inking } = editor.pen
    for (const option of gesture.options) option.disabled = !bare && option.dataset.pour === 'true'
    if (!inking || gesture.selectedOptions[0]?.disabled) gesture.value = ''
    size.max = drawing.recipe && !inking ? '52' : '220'
    if (recipe) {
      tip = recipe.tip
      size.valueAsNumber = recipe.width
      pressure.valueAsNumber = recipe.pressure * 100
      contact.value = 'finger'
    }
    for (const b of brushes) b.setAttribute('aria-pressed', String(b.dataset.tool === tip))
    const action = contact.value
    get('force-label').textContent = action === 'pour' ? 'Flow' : action === 'lift' ? 'Pickup' : 'Pressure'
    get('pour-material-field').hidden = action !== 'pour'
    const fixedNozzle = !!gesture.selectedOptions[0]?.dataset.grip
    const hint = hints[gesture.value as GestureName]
    get('gesture-hint').hidden = !hint
    get('gesture-hint').textContent = hint ?? ''
    get('clump-option').hidden = action !== 'pour' || fixedNozzle
    get('nozzle-control').hidden = action !== 'pour' || fixedNozzle || clump.checked
    select('nozzle').value = toolFor({ tool: 'finger', action: 'pour', radius: size.valueAsNumber / 2 })
    get('brushes').hidden = action !== 'finger'
    get('pressure-control').hidden = action === 'blend' && !gesture.value
    get('width').textContent = size.value + ' px'
    get('force').textContent = pressure.value + '%'
    updateRange(size)
    updateRange(pressure)
  }
  function pourWide() {
    contact.value = 'pour'
    size.value = '82'
    pressure.value = '45'
  }
  const recipe = (name: Pattern): Recipe => ({
    pattern: name,
    tip,
    width: Math.min(52, size.valueAsNumber),
    pressure: pressure.valueAsNumber / 100,
  })

  // Redraw an example as its controls move. The whole adjustment is one undo.
  let tuning = false, resumeAfterTune = false
  function retune() {
    const { playback, pen } = editor
    show()
    const { recipe: before } = drawing
    if (!before || pen.inking || pen.pointer !== undefined) return
    const next = recipe(before.pattern)
    if (before.tip === next.tip && before.width === next.width && before.pressure === next.pressure) return
    if (!tuning) {
      editor.history.remember()
      resumeAfterTune = playback.playing
      if (playback.playing) playback.stop()
      tuning = true
    }
    drawing.recipe = next
    drawing.strokes = pattern(next)
    art.reset(drawing.strokes)
    playback.draw(playback.position, !!editor.guide.image && !playback.playing)
  }
  function finishTuning() {
    if (!tuning) return
    tuning = false
    editor.store.save()
    if (resumeAfterTune) editor.playback.play()
  }

  gesture.onchange = () => {
    const kind = gesture.value as GestureName
    if (kind) {
      const mark = guideStroke(kind, [], 1)
      contact.value = mark.action ?? mark.tool
      tip = mark.tip ?? 'stylus'
      size.valueAsNumber = gestureWidths[kind]
      pressure.valueAsNumber = Math.max(...mark.expression!.pressure!) * 100
      clump.checked = false
    }
    show()
  }
  for (const b of brushes)
    b.onclick = () => {
      gesture.value = ''
      tip = b.dataset.tool as Tip
      size.valueAsNumber = tipWidth[tip]
      retune()
      finishTuning()
    }
  clump.onchange = () => show()
  select('nozzle').onchange = () => {
    const name = select('nozzle').value
    size.value = name === 'micro' ? '8' : name === 'precision' ? '28' : '82'
    show()
  }
  contact.onchange = () => {
    gesture.value = ''
    const tool = contact.value
    size.valueAsNumber =
      tool === 'pour' ? 82 : tool === 'lift' ? 46 : tool === 'blend' ? 130 : tool === 'palm' ? 160 : tipWidth[tip]
    show()
  }
  for (const range of [pressure, size]) {
    range.oninput = retune
    range.onchange = finishTuning
  }

  // Pick up the tool the saved drawing was last drawn with.
  if (!drawing.recipe && lastStroke?.tip) {
    select('pour-material').value = lastStroke.material ?? ''
    clump.checked = !!lastStroke.clump
    contact.value = lastStroke.action ?? lastStroke.tool
    size.valueAsNumber = lastStroke.radius * 2
    const profile = lastStroke.expression?.pressure
    pressure.valueAsNumber = (profile?.length ? Math.max(...profile) : lastStroke.pressure ?? 1) * 100
  } else if (drawing.bare) pourWide()
  else size.valueAsNumber = tipWidth[tip]

  return {
    get tip() { return tip },
    show,
    recipe,
    suit(bare, fresh) {
      if (bare && fresh) pourWide()
      else if (!bare && ['pour', 'lift'].includes(contact.value)) contact.value = 'finger'
    },
    begin(point): Stroke {
      const choice = contact.value
      const action = drawing.bare && (choice === 'pour' || choice === 'lift') ? choice : undefined
      const tool = action ? 'finger' : (choice as Stroke['tool'])
      const mineral = select('pour-material').value as Material | ''
      drawingGesture = gesture.value as GestureName || undefined
      const preset = drawingGesture ? guideStroke(drawingGesture, [point], size.valueAsNumber / 2) : undefined
      if (preset) {
        const profile = preset.expression!.pressure!
        const gain = pressure.valueAsNumber / (100 * Math.max(...profile))
        preset.expression!.pressure = profile.map(p => p * gain)
        preset.pressure = profile[0] * gain
      }
      return {
        points: [point],
        action,
        material: action === 'pour' && mineral ? mineral : undefined,
        clump: action === 'pour' && clump.checked,
        tip: !action && choice === 'finger' ? tip : 'stylus',
        tool,
        pressure: tool === 'blend' ? 1 : pressure.valueAsNumber / 100,
        ...preset,
        radius: size.valueAsNumber / 2,
      }
    },
    finish(mark) {
      if (!drawingGesture) return
      const group = flourish(drawingGesture, mark)
      drawingGesture = undefined
      return group
    },
    refresh() {
      const { bare } = drawing
      const { inking } = editor.pen
      for (const option of contact.options)
        if (option.value === 'pour' || option.value === 'lift') option.disabled = !bare
      get('gesture-field').hidden = !inking
      get('contact-label').hidden = !inking && !!drawing.recipe
    },
  }
}

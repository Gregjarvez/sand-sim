import { backlight, diffuser, warmLight } from './backlight.ts'
import { extendEdges } from './edges.ts'
import { crescent } from './crescent.ts'
import { tools, toolFor } from './changer.ts'
import { cols, rows, aiCols, aiRows, type Guidance } from './photo.ts'
import type { PhotoReply } from './photo.worker.ts'
import { valley } from './valley.ts'
import '../style.css'
import './lightbox.css'
import { boom, mountPanel } from './panel.ts'
import type { CreateEngine } from '../contract.ts'
import { rake } from '../shots.ts'
import { replay, type FilmSettings } from './replay.ts'
import { frameHeight, frameWidth, scale, type Material, type Setting, type Tray } from './film.ts'
import { settlingTime } from './sweeps.ts'
import { width, height, type Stroke, type Point } from './sand.ts'
import { pattern, parseRecipe, firstDrawing, type Recipe, type Pattern } from './patterns.ts'
import { defaults, ease, type Elbow } from './pivot.ts'
import { automaticViews, type AutomaticView } from './framing.ts'
import { tipWidth, type Tip } from './tips.ts'
import { artifacts, type Artifact, left, top } from './stage.ts'
import { readModel, type TableModel } from './model.ts'
import { sampleRate } from '../audio/track.ts'
import { channels, defaultMix, lightboxAudio, type Recordings } from './foley.ts'
import { FilmMonitor } from './monitor.ts'
import { clampView, onGlass, parseView, presetOf, views, type Move, type View } from './camera.ts'

mountPanel()
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const button = (id: string) => get<HTMLButtonElement>(id)
const input = (id: string) => get<HTMLInputElement>(id)
const select = (id: string) => get<HTMLSelectElement>(id)
const duration = () => art.duration
const speed = () => Number(select('speed').value)
const filmKey = 'sand-lightbox.film.1'
const storage = 'sand-lightbox.2'
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const toggle = (id: string, on: boolean) => button(id).setAttribute('aria-pressed', String(on))
const pressed = (id: string) => button(id).getAttribute('aria-pressed') === 'true'
function theme(light: boolean) {
  document.body.dataset.look = light ? 'light' : 'dark'
  toggle('theme', light)
  button('theme').title = light ? 'Switch to dark theme' : 'Switch to light theme'
}
let model: TableModel | undefined
const prop = select('artifact')
let builtIn: Artifact = 'candle'
let useModel = false
// The flat plate has no camera to move.
let view: View | undefined = { ...views.crane }
let tracking: AutomaticView | undefined
let elbow: Elbow = defaults.elbow
let overheadArm = false
let stored: string | null = null
const hue = input('light-hue')
const tint = input('light-tint')
let lamp = warmLight
const settings = (): FilmSettings => ({
  backlight: lamp,
  view,
  tracking,
  overheadArm,
  mechanism: select('mechanism').value as FilmSettings['mechanism'],
  head: select('head').value as FilmSettings['head'],
  feed: input('feed').valueAsNumber / 100,
  vibration: input('vibration').valueAsNumber / 100,
  elbow,
  clearance: input('clearance').valueAsNumber,
  move: select('move').value as Move,
  machine: input('machine').checked,
  material: select('material').value as Material,
  setting: select('setting').value as Setting,
  tray: select('tray').value as Tray,
  artifact: useModel && model ? model : builtIn,
  pour: input('pour').checked,
})
select('material').value = 'river'
theme(false)
function newFilm() {
  input('pour').checked = false
  tracking = 'film'
  toggle('loop', true)
}
try {
  stored = localStorage.getItem(storage)
  const settings = localStorage.getItem(filmKey)
  if (!stored && !settings) newFilm()
  const saved = JSON.parse(settings || '{}')
  if (Object.hasOwn(artifacts, saved.artifact)) builtIn = saved.artifact
  if (saved.camera === 'flat') view = undefined
  else if (typeof saved.camera === 'string' && Object.hasOwn(automaticViews, saved.camera)) tracking = saved.camera
  else view = parseView(saved.camera) ?? view
  if (saved.elbow === 'left') elbow = 'left'
  for (const id of ['clearance', 'feed', 'vibration', 'light-hue', 'light-tint'])
    if (Number.isFinite(saved[id])) input(id).valueAsNumber = saved[id]
  if (typeof saved.loop === 'boolean') toggle('loop', saved.loop)
  theme(saved.light === true)
  for (const key of ['setting', 'tray', 'material', 'move', 'mechanism', 'head']) {
    if ([...select(key).options].some((option) => option.value === saved[key])) select(key).value = saved[key]
  }
  for (const key of ['pour', 'sound', 'machine']) {
    if (typeof saved[key] === 'boolean') input(key).checked = saved[key]
  }
  if (Number.isFinite(saved.volume) && saved.volume >= 0 && saved.volume <= 100)
    input('volume').valueAsNumber = saved.volume
  for (const key of channels) {
    const value = saved.mix?.[key]
    if (Number.isFinite(value) && value >= 0 && value <= 1)
      input(key + '-volume').valueAsNumber = Math.round(value * 100)
  }
} catch {
  if (!stored) newFilm()
}
function showLight() {
  const angle = hue.valueAsNumber
  lamp = backlight(angle, tint.valueAsNumber)
  const dial = hue.parentElement!
  dial.style.setProperty('--angle', angle + 'deg')
  dial.style.setProperty('--lamp', `rgb(${diffuser(lamp).join(' ')})`)
  get('hue-value').textContent = angle + '°'
  get('tint-value').textContent = tint.value + '%'
  hue.setAttribute('aria-valuetext', angle + ' degrees')
  tint.setAttribute('aria-valuetext', tint.value + '%')
  updateRange(tint)
}
showLight()
prop.value = builtIn
const localOption = prop.querySelector<HTMLOptionElement>('[value="local"]')!
const importOption = prop.querySelector<HTMLOptionElement>('[value="import"]')!
function chooseObject(local: boolean) {
  useModel = local
  prop.value = local ? 'local' : builtIn
  get('model-note').hidden = !local
}
const canvas = document.querySelector('canvas')!
const flat = new URLSearchParams(location.search).get('physics') === '2d'
const main = document.querySelector('main')!
let ready = false
const art = await replay(canvas, 0, flat ? '2d' : 'auto', (error) => {
  get('status').textContent = ready
    ? 'WebGPU stopped. Your drawing has been restored in 2D.'
    : 'WebGPU is unavailable. Using the 2D simulation.'
  get('solver').dataset.reason = error.message
  if (ready) {
    showSolver()
    draw(position, !!guide && !frame)
  }
})
function showSolver() {
  const label = get('solver')
  if (art.layered) {
    label.textContent = 'Layers · ' + (art.grainCount / 1e6).toFixed(2) + 'M grains'
    label.title = 'Planar grain simulation on bare glass'
    return
  }
  label.textContent = (art.backend === '3d' ? '3D' : '2D') + ' · ' + (art.grainCount / 1e6).toFixed(2) + 'M grains'
  label.title =
    art.backend === '3d' ? 'Kare grain physics on WebGPU' : label.dataset.reason || '2D grain simulation'
}
showSolver()
art.configure(settings())
type Drawing = { strokes: Stroke[]; recipe?: Recipe; bare?: boolean; study?: 'valley' | 'crescent' }
let bare = false
let study: Drawing['study']
let recipe: Recipe | undefined = firstDrawing
let strokes = pattern(firstDrawing)
let restored = false
try {
  const previous = localStorage.getItem('sand-lightbox.1')
  if (previous) {
    const old: Stroke[] = JSON.parse(previous).map((s: Stroke) => ({
      ...s,
      tool: String(s.tool) === 'dust' ? 'blend' : 'finger',
    }))
    button('previous').hidden = false
    button('previous').onclick = () => replace({ strokes: old })
  }
  if (stored) {
    const data = JSON.parse(stored)
    bare = data?.bare === true
    if (bare)
      study =
        data.landscape === true || data.study === 'valley'
          ? 'valley'
          : data.study === 'crescent'
            ? 'crescent'
            : undefined
    const saved: (Stroke & { recipe?: Recipe })[] = bare ? data.strokes : data
    if (!Array.isArray(saved)) throw Error('Invalid drawing')
    recipe = parseRecipe(saved[0]?.recipe)
    if (saved.length) delete saved[0].recipe
    strokes = saved
    restored = true
  }
} catch {
  get('status').textContent = 'Unable to restore the drawing.'
}
const lastStroke = strokes.at(-1)
let tip: Tip = recipe?.tip ?? lastStroke?.tip ?? 'stylus'
let inking = false
let inspecting = false
let manualLift = 0,
  liftFrame = 0
let fixed: View | undefined
let guide: HTMLImageElement | undefined
let position = 1,
  frame = 0
let pointer: number | undefined
const past: Drawing[] = [],
  future: Drawing[] = []
const snapshot = (): Drawing => ({ strokes, recipe, bare, study })
function remember() {
  past.push(snapshot())
  if (past.length > 100) past.shift()
  future.length = 0
}
function updateRange(range: HTMLInputElement) {
  range.style.setProperty(
    '--v',
    (100 * (range.valueAsNumber - Number(range.min))) / (Number(range.max) - Number(range.min)) + '%',
  )
}
const shotBar = get('camera-shots')
let shownShots: typeof art.shots
function showShots() {
  const shots = inking || inspecting || !view ? undefined : art.shots
  if (shownShots !== shots) {
    shownShots = shots
    shotBar.hidden = !shots
    shotBar.replaceChildren()
    for (const { name, start, end } of shots ?? []) {
      const item = document.createElement('button')
      item.textContent = name
      item.title = 'Preview ' + name.toLowerCase() + ' shot'
      item.onclick = () => seek(end === 1 ? 1 : (start + end) / 2)
      shotBar.append(item)
    }
  }
  shots?.forEach(({ start, end }, i) => {
    const current = position >= start && (position < end || end === 1)
    shotBar.children[i].setAttribute('aria-current', String(current))
  })
}
let settling = 0
function draw(at: number, editing = false, elapsed?: number) {
  if (settling && elapsed === undefined) {
    cancelAnimationFrame(settling)
    settling = 0
  }
  position = Math.max(0, Math.min(1, at))
  art.draw(position, editing ? guide : undefined, input('opacity').valueAsNumber / 100, elapsed, {
    inspect: inspecting,
    lift: manualLift,
    drawing: inking,
    fixed,
  })
  if (bare) showSolver()
  if (view && !art.camera) {
    // Follow the flat table's original bowl position on this device.
    view = undefined
    overheadArm = true
    showView()
    select('camera').disabled = true
    art.configure(settings())
    get('status').textContent = 'The 3D camera needs WebGL 2. Showing the overhead view.'
    draw(position, editing, elapsed)
    return
  }
  if (!art.canImport && !importOption.disabled) {
    importOption.disabled = localOption.disabled = true
    importOption.textContent = 'GLB needs WebGL 2'
    if (useModel) {
      chooseObject(false)
      art.configure(settings())
      get('status').textContent = 'WebGL stopped. The previous table object has been restored.'
      draw(position, editing, elapsed)
      return
    }
  }
  if (inspecting && art.pivot) {
    const { base, joint, z } = art.pivot
    get('compression').textContent = 'Spring travel ' + (art.pivot.compression / scale).toFixed(1) + ' mm'
    get('read1').textContent = Math.round(90 + (base * 180) / Math.PI) + '° base'
    get('read2').textContent = Math.round((Math.abs(joint) * 180) / Math.PI) + '° joint'
    get('read3').textContent = Math.round(z / scale) + ' mm lift'
  }
  showShots()
  input('position').value = String(position)
  updateRange(input('position'))
  const format = (seconds: number) =>
    seconds < 60
      ? seconds.toFixed(1) + 's'
      : Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
  get('clock').textContent = format(position * duration()) + ' / ' + format(duration())
  get('runtime').textContent = 'MP4 · ' + format(duration()) + ' at natural speed'
  const state = art.pivot?.changer
  const tool = state?.mounted
  const label = get('attachment')
  label.textContent = state ? (state.phase ? state.phase + ' · ' : '') + (tool ? tools[tool] : 'Empty') : ''
  get('exchange-row').hidden = !art.exchanges.length || !art.pivot || inking
  button('exchange').textContent = position === 1 || position === 0 ? 'Watch pickup' : 'Next change'
}
const preview = new FilmMonitor()
const volume = input('volume')
const mix = { ...defaultMix }
for (const key of ['master', ...channels] as const) {
  const master = key === 'master'
  const slider = master ? volume : input(key + '-volume')
  const output = get(master ? 'level' : key + '-level')
  function setLevel() {
    output.textContent = slider.value + '%'
    slider.setAttribute('aria-valuetext', slider.value + '%')
    updateRange(slider)
    const value = slider.valueAsNumber / 100
    if (key === 'master') preview.setLevel(value)
    else {
      mix[key] = value
      preview.setChannel(key, value)
    }
  }
  slider.oninput = setLevel
  slider.onchange = saveSettings
  setLevel()
}
let clips: Recordings = {}
for (const key of channels) {
  const picker = input(key + '-clip')
  const reset = button(key + '-reset')
  function setClip(clip?: Float32Array) {
    clips = { ...clips, [key]: clip }
    preview.useRecordings(clips)
    reset.hidden = !clip
    if (!clip) picker.value = ''
    if (frame) syncPreview(position * duration())
  }
  reset.onclick = () => setClip()
  picker.onchange = async () => {
    const file = picker.files?.[0]
    if (!file) return
    picker.disabled = reset.disabled = true
    try {
      const decoder = new OfflineAudioContext(1, 1, sampleRate)
      const audio = await decoder.decodeAudioData(await file.arrayBuffer())
      const mono = new Float32Array(audio.length)
      for (let i = 0; i < audio.numberOfChannels; i++) {
        const samples = audio.getChannelData(i)
        for (let j = 0; j < mono.length; j++) mono[j] += samples[j] / audio.numberOfChannels
      }
      setClip(mono)
      get('status').textContent = ''
    } catch {
      setClip()
      get('status').textContent = 'Could not read the recording. Using synthesized sound.'
    } finally {
      picker.disabled = reset.disabled = false
    }
  }
}
const speaker = button('listen')
let origin = 0
function audioUnavailable() {
  preview.stop()
  speaker.setAttribute('aria-pressed', 'false')
  get('status').textContent = 'Could not play the sound preview.'
}
function syncPreview(offset: number) {
  if (speaker.getAttribute('aria-pressed') === 'true') {
    try {
      preview.start(art.score, duration(), offset, audioUnavailable, speed())
    } catch {
      audioUnavailable()
    }
  } else preview.stop()
  origin = performance.now() - (offset * 1000) / speed()
}
select('speed').onchange = () => {
  if (frame) syncPreview(position * duration())
}
speaker.onclick = () => {
  speaker.setAttribute('aria-pressed', String(speaker.getAttribute('aria-pressed') !== 'true'))
  if (frame) syncPreview(position * duration())
}
button('theme').onclick = () => {
  theme(!pressed('theme'))
  saveSettings()
}
button('loop').onclick = () => {
  toggle('loop', !pressed('loop'))
  saveSettings()
}
button('focus').onclick = () => {
  if (inking) {
    leaveDrawing()
    draw(1)
  }
  const focus = document.body.classList.toggle('film-only')
  toggle('focus', focus)
  button('focus').title = focus ? 'Show settings (Esc)' : 'Film only (F)'
}
document.addEventListener('keydown', (event) => {
  if (main.inert || event.altKey || pointer !== undefined) return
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
    if (pressed('focus')) button('focus').click()
    else if (inspecting) button('inspect').click()
    else if (inking) {
      leaveDrawing()
      draw(1, true)
    }
    return
  }
  if (!event.repeat) {
    if (key === 'm') speaker.click()
    if (key === 'i') button('inspect').click()
    if (key === 'f') button('focus').click()
  }
  if (field && event.target !== input('position')) return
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
  if (inking || input('position').disabled) return
  if (['arrowleft', 'arrowright', 'home', 'end'].includes(key)) {
    event.preventDefault()
    const step = (event.shiftKey ? 1 : 1 / 60) / duration()
    seek(key === 'home' ? 0 : key === 'end' ? 1 : position + (key === 'arrowleft' ? -step : step))
  }
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden && frame) stop()
})
function stop() {
  preview.stop()
  cancelAnimationFrame(frame)
  frame = 0
  button('replay').textContent = position === 1 ? 'Replay' : 'Play'
}
function play() {
  if (frame) {
    stop()
    return
  }
  if (inking) leaveDrawing()
  resetLift()
  if (position === 1) draw(0)
  syncPreview(position * duration())
  function tick(now: number) {
    const clock = preview.time ?? ((now - origin) * speed()) / 1000
    if (clock >= duration() && pressed('loop') && strokes.length) {
      draw(0)
      syncPreview(0)
    } else draw(Math.max(0, clock / duration()))
    if (position === 1) stop()
    else frame = requestAnimationFrame(tick)
  }
  button('replay').textContent = 'Pause'
  frame = requestAnimationFrame(tick)
}
function refresh() {
  button('undo').disabled = !past.length
  button('redo').disabled = !future.length
  const empty = !strokes.length && !art.lead
  for (const id of ['rewind', 'replay', 'listen', 'export']) button(id).disabled = empty
  input('position').disabled = empty
  toggle('valley', study === 'valley' && !inking)
  toggle('crescent', study === 'crescent' && !inking)
  toggle('bare', bare && !study)
  get('opening').hidden = bare
  for (const option of select('contact').options)
    if (option.value === 'pour' || option.value === 'lift') option.disabled = !bare
  get('hint').textContent = bare
    ? 'Pour to darken the glass. Lift sand to bring back the light. Repeat a pass to deepen the effect.'
    : 'Drag on the glass. Lift between strokes, then select Done drawing to watch the machine.'
  get('feed-control').hidden = !art.lead
  button('inspect-pour').hidden = !art.lead && !(bare && strokes.some((s) => s.action === 'pour'))
  if (empty && inspecting) inspect(false)
  button('lift').hidden = !strokes.length
  button('inspect').disabled =
    empty ||
    !input('machine').checked ||
    (!view && !overheadArm) ||
    inking ||
    select('mechanism').value !== 'pivot'
  button('loop').disabled = !strokes.length
  for (const name of examples) toggle(name, !inking && recipe?.pattern === name)
  button('ink').querySelector('span')!.textContent = inking ? 'Done drawing' : 'Draw a path'
  toggle('ink', inking)
  get('hint').hidden = !inking
  get('contact-label').hidden = !inking && !!recipe
  const filmMode = !inking && (inspecting || (!guide && (!!recipe || !!study)))
  canvas.classList.toggle('watch', filmMode)
  canvas.setAttribute(
    'aria-label',
    filmMode ? 'Drawing in sand. Press Space to pause or play.' : 'Draw on the illuminated glass',
  )
  button('cut').hidden = !art.lead
  button('cut').style.left = (100 * art.lead) / art.duration + '%'
}
function save() {
  refresh()
  try {
    const data = recipe && strokes.length ? [{ ...strokes[0], recipe }, ...strokes.slice(1)] : strokes
    localStorage.setItem(storage, JSON.stringify(bare ? { bare, study, strokes } : data))
    get('status').textContent = 'Drawing saved on this device.'
  } catch {
    get('status').textContent = 'Session only. Export before closing.'
  }
}
function replace(next: Drawing, action: 'edit' | 'undo' | 'redo' | 'demo' = 'edit') {
  if (pointer !== undefined) return
  stop()
  inspect(false)
  if (action === 'undo') future.push(snapshot())
  else if (action === 'redo') past.push(snapshot())
  else remember()
  strokes = next.strokes
  recipe = next.recipe
  bare = !!next.bare
  study = next.study
  if (bare && (action === 'demo' || action === 'edit')) {
    select('contact').value = 'pour'
    input('size').value = '82'
    input('pressure').value = '45'
  } else if (!bare && ['pour', 'lift'].includes(select('contact').value)) select('contact').value = 'finger'
  if (recipe || action === 'demo' || action === 'edit') inking = false
  showTool(recipe)
  art.reset(strokes, 'replace', bare)
  showSolver()
  const start = action === 'demo' && !reducedMotion.matches
  draw(start ? 0 : recipe ? 0.52 : 1, true)
  stop()
  save()
  if (start) play()
}
button('undo').onclick = () => {
  if (past.length && pointer === undefined) replace(past.pop()!, 'undo')
}
button('redo').onclick = () => {
  if (future.length && pointer === undefined) replace(future.pop()!, 'redo')
}
button('new').onclick = () =>
  replace({ strokes: [] }, art.lead && !guide && !reducedMotion.matches ? 'demo' : 'edit')
button('bare').onclick = () => {
  if (pointer !== undefined) return
  replace({ strokes: [], bare: true })
  button('ink').click()
}
button('crescent').onclick = () => {
  if (pointer !== undefined) return
  if (guide) showGuide()
  input('machine').checked = true
  select('mechanism').value = 'pivot'
  if (!select('camera').disabled) {
    view = views.crane
    tracking = 'film'
  }
  showView()
  art.configure(settings())
  saveSettings()
  replace({ strokes: crescent(), bare: true, study: 'crescent' }, 'demo')
}
button('valley').onclick = () => {
  if (pointer !== undefined) return
  if (guide) showGuide()
  art.configure(settings())
  saveSettings()
  replace({ strokes: valley(), bare: true, study: 'valley' }, 'demo')
}
const examples: Pattern[] = ['bloom', 'river', 'paris']
for (const name of examples)
  button(name).onclick = () => {
    if (pointer !== undefined) return
    if (guide) showGuide()
    art.configure(settings())
    saveSettings()
    const next = bare ? { ...firstDrawing, pattern: name } : readRecipe(name)
    replace({ strokes: pattern(next), recipe: next }, 'demo')
  }
// A preset remains intact until the first new stroke. Backing out of
// the empty drawing surface restores the previous film without an undo.
function leaveDrawing() {
  inking = false
  if (recipe) art.reset(strokes)
  showTool(recipe)
  refresh()
}
button('ink').onclick = () => {
  if (pointer !== undefined) return
  stop()
  if (inking) {
    leaveDrawing()
    if (!button('replay').disabled) play()
    else draw(1, true)
    return
  }
  inspect(false)
  inking = true
  if (recipe) art.reset([])
  showTool()
  refresh()
  draw(1, true)
  stop()
}
button('replay').onclick = play
function seek(at: number) {
  if (inking) leaveDrawing()
  resetLift()
  preview.stop()
  draw(at)
  stop()
}
button('rewind').onclick = () => seek(0)
button('cut').onclick = () => seek(strokes.length ? art.lead / art.duration : 1)
input('position').oninput = () => seek(input('position').valueAsNumber)
function applySettings(control: string) {
  const resume = !!frame
  if (control === 'mechanism' || control === 'machine' || control === 'camera') inspect(false)
  const before = art.score
  const time = position * before.duration
  art.configure(settings())
  // Keep the same grain contact when the opening or mechanism changes.
  // A camera-only edit can continue playing the same audio source.
  const after = art.score
  const changed = before.duration !== after.duration || before.firstContact !== after.firstContact
  const restartSound = changed || before.axes !== after.axes || ['clearance', 'material', 'head'].includes(control)
  if (resume && restartSound) preview.stop()
  if (changed && position > 0 && position < 1) {
    // The rack changes the gaps between contacts. Interpolate within
    // the corresponding gap instead of jumping several strokes ahead.
    const t = time - before.firstContact
    const index = before.samples.findIndex((s) => s.t > t)
    const right = index < 0 ? before.samples.length : index
    const a = before.samples[right - 1]?.t ?? 0
    const b = before.samples[right]?.t ?? before.duration - before.firstContact
    const u = Math.max(0, (t - a) / Math.max(0.000001, b - a))
    const from = after.samples[right - 1]?.t ?? 0
    const to = after.samples[right]?.t ?? after.duration - after.firstContact
    const next =
      t < 0 && control !== 'pour'
        ? (time / before.firstContact) * after.firstContact
        : Math.max(0, after.firstContact + (t < 0 ? t : from + u * (to - from)))
    position = next / after.duration
  }
  draw(position, position === 1)
  refresh()
  if (!resume || button('replay').disabled) stop()
  else if (restartSound) syncPreview(position * duration())
  saveSettings()
}
function saveSettings() {
  try {
    localStorage.setItem(
      filmKey,
      JSON.stringify({
        material: select('material').value,
        setting: select('setting').value,
        tray: select('tray').value,
        'light-hue': hue.valueAsNumber,
        'light-tint': tint.valueAsNumber,
        artifact: builtIn,
        pour: input('pour').checked,
        sound: input('sound').checked,
        machine: input('machine').checked,
        volume: volume.valueAsNumber,
        mix,
        camera: tracking ?? view ?? (overheadArm ? views.crane : 'flat'),
        mechanism: select('mechanism').value,
        head: select('head').value,
        feed: input('feed').valueAsNumber,
        vibration: input('vibration').valueAsNumber,
        elbow,
        clearance: input('clearance').valueAsNumber,
        loop: pressed('loop'),
        light: pressed('theme'),
        move: select('move').value,
      }),
    )
  } catch {
    get('status').textContent = 'Film settings are available for this session only.'
  }
}
for (const id of ['pour', 'machine', 'mechanism', 'head', 'sound', 'setting', 'tray', 'material', 'move'])
  get(id).onchange = () => {
    if (id === 'mechanism' || id === 'machine') showView()
    applySettings(id)
  }
function relight() {
  showLight()
  art.configure(settings())
  draw(position, position === 1 && !frame)
  if (photoDrawing === strokes && position === 1) art.copyDrawing(result)
}
hue.oninput = tint.oninput = relight
hue.onchange = tint.onchange = saveSettings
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
hue.onlostpointercapture = saveSettings
button('reset-light').onclick = () => {
  hue.value = hue.defaultValue
  tint.value = tint.defaultValue
  relight()
  saveSettings()
}

const keys = Object.keys(boom) as (keyof View)[]
const cameraNotes: Record<AutomaticView, string> = {
  story:
    'Cuts from a low angle to a close-up, then opens out to show the drawing. Short takes skip the extra cuts.',
  arm: 'Keeps the elbow and wrist in view until the final lift, then shows the finished drawing.',
  detail: 'Follows the tool low across the sand, then cuts to the full drawing.',
  film: 'Starts close to the first mark and pulls back for the reveal.',
  follow: 'Tracks the tip and widens ahead of long moves.',
}
function showView() {
  const note = get('camera-note')
  note.hidden = !view || !tracking
  note.textContent = tracking ? cameraNotes[tracking] : ''
  if (tracking === 'arm' && (!input('machine').checked || select('mechanism').value !== 'pivot'))
    note.textContent = 'Follows the marks from the side. Show the pivot arm to frame the elbow and wrist.'
  select('camera').value = view ? (tracking ?? presetOf(view) ?? 'custom') : 'flat'
  get('manual-camera').hidden = !!tracking
  select('move').options[0].textContent = tracking ? 'No extra motion' : 'Locked off'
  get('head-controls').hidden = select('mechanism').value !== 'pivot' || (!view && !overheadArm)
  get('machine-title').textContent = select('mechanism').value === 'pivot' ? 'Pivot arm' : 'Rail bridge'
  get('boom').hidden = !view
  // The machine stands in the 3D set. The flat plate has no room for it.
  input('machine').disabled = !view && (!overheadArm || select('mechanism').value === 'bridge')
  select('mechanism').disabled = !view
  if (!view) return
  for (const key of keys) {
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
function moveCamera(next: View | undefined, settled = true, automatic?: AutomaticView) {
  if (inking) leaveDrawing()
  if (inspecting) inspect(false)
  tracking = automatic
  view = next && clampView(next)
  showView()
  if (settled) applySettings('camera')
  else {
    art.configure(settings())
    draw(position, position === 1 && !frame)
  }
}
select('camera').onchange = () => {
  const choice = select('camera').value
  if (Object.hasOwn(automaticViews, choice)) {
    moveCamera(views.crane, true, choice as AutomaticView)
    return
  }
  moveCamera(
    choice === 'flat'
      ? undefined
      : Object.hasOwn(views, choice)
        ? { ...views[choice as keyof typeof views] }
        : view,
  )
}
for (const key of keys) {
  const range = input('view-' + key)
  range.oninput = () => moveCamera({ ...(view ?? views.crane), [key]: range.valueAsNumber }, false)
  range.onchange = () => applySettings('camera')
}
showView()
prop.onchange = () => {
  if (prop.value === 'import') {
    chooseObject(useModel)
    input('model').click()
    return
  }
  if (Object.hasOwn(artifacts, prop.value)) builtIn = prop.value as Artifact
  chooseObject(prop.value === 'local')
  applySettings('artifact')
}
input('model').onchange = async () => {
  const file = input('model').files?.[0]
  if (!file) return
  stop()
  main.inert = true
  button('export').disabled = true
  get('status').textContent = 'Loading table object…'
  try {
    const next = await readModel(await file.arrayBuffer())
    const previous = model
    model = next
    localOption.textContent = file.name
    localOption.hidden = false
    get('status').textContent = ''
    chooseObject(true)
    applySettings('artifact')
    previous?.dispose()
  } catch (error) {
    get('status').textContent = error instanceof Error ? error.message : 'Could not open this object.'
  } finally {
    input('model').value = ''
    main.inert = false
    refresh()
  }
}
const sides = document.querySelectorAll<HTMLButtonElement>('[data-side]')
function showArm() {
  for (const side of sides) side.setAttribute('aria-pressed', String(side.dataset.side === elbow))
  get('zvalue').textContent = input('clearance').value + ' mm'
  updateRange(input('clearance'))
}
for (const side of sides)
  side.onclick = () => {
    elbow = side.dataset.side as Elbow
    showArm()
    applySettings('elbow')
  }
input('clearance').oninput = () => {
  showArm()
  art.configure(settings())
  draw(position)
}
input('clearance').onchange = () => applySettings('clearance')
showArm()
for (const id of ['feed', 'vibration']) {
  const slider = input(id)
  const display = () => {
    get(id + '-value').textContent = slider.value + '%'
    updateRange(slider)
  }
  display()
  slider.oninput = () => {
    display()
    if (!frame) applySettings(id)
  }
  slider.onchange = () => applySettings(id)
}
button('exchange').onclick = () => {
  const now = position * duration() - art.lead
  const events = art.exchanges
  const event = now <= 0 ? events[0] : (events.find((e) => e.start > now + 0.001) ?? events[0])
  if (!event) return
  resetLift()
  stop()
  if (!inspecting) inspect(true)
  seek((art.lead + event.start) / duration())
  play()
}
button('inspect-pour').onclick = () => {
  const samples = art.score.samples
  const pour = samples.find((s) => s.action === 'pour' && !s.start) ?? samples.find((s) => s.action === 'pour')
  seek((pour?.t ?? art.lead * 0.52) / art.duration)
}
function resetLift() {
  cancelAnimationFrame(liftFrame)
  manualLift = 0
  toggle('lift', false)
  button('lift').textContent = 'Lift tip'
}
function inspect(on: boolean) {
  inspecting = on
  resetLift()
  toggle('inspect', on)
  button('inspect').setAttribute('aria-expanded', String(on))
  get('settings').hidden = !on
  if (on) {
    if (!strokes.length) position = (0.52 * art.lead) / art.duration
    else if (position === 1 || !art.pivot || (art.pivot.z > 0 && position * art.duration >= art.lead))
      position = art.contactAt(position === 1 ? 0.52 : position)
    stop()
  }
}
button('inspect').onclick = () => {
  inspect(!inspecting)
  draw(position)
  if (matchMedia('(max-width:760px)').matches) {
    const kit = document.querySelector<HTMLElement>('.kit')!
    if (inspecting)
      kit.scrollTop += get('machine-title').getBoundingClientRect().top - kit.getBoundingClientRect().top - 14
    else kit.scrollTop = 0
  }
}
button('lift').onclick = () => {
  stop()
  if (!pressed('lift') && art.pivot && art.pivot.z > 0) position = art.contactAt(position)
  cancelAnimationFrame(liftFrame)
  const from = manualLift,
    to = pressed('lift') ? 0 : 1
  toggle('lift', !!to)
  button('lift').textContent = to ? 'Lower tip' : 'Lift tip'
  const start = performance.now()
  function animate(now: number) {
    const f = reducedMotion.matches ? 1 : ease(now, start, start + 340)
    manualLift = from + (to - from) * f
    draw(position)
    if (f < 1) liftFrame = requestAnimationFrame(animate)
  }
  animate(start)
}

const brushes = document.querySelectorAll<HTMLButtonElement>('[data-tool]')
function showTool(preset?: Recipe) {
  input('size').max = recipe && !inking ? '52' : '220'
  if (preset) {
    tip = preset.tip
    input('size').valueAsNumber = preset.width
    input('pressure').valueAsNumber = preset.pressure * 100
    select('contact').value = 'finger'
  }
  for (const b of brushes) b.setAttribute('aria-pressed', String(b.dataset.tool === tip))
  const action = select('contact').value
  get('force-label').textContent = action === 'pour' ? 'Flow' : action === 'lift' ? 'Pickup' : 'Pressure'
  get('clump-option').hidden = action !== 'pour'
  get('nozzle-control').hidden = action !== 'pour' || input('clump').checked
  select('nozzle').value = toolFor({ tool: 'finger', action: 'pour', radius: input('size').valueAsNumber / 2 })
  get('brushes').hidden = action !== 'finger'
  get('pressure-control').hidden = select('contact').value === 'blend'
  get('width').textContent = input('size').value + ' px'
  get('force').textContent = input('pressure').value + '%'
  updateRange(input('size'))
  updateRange(input('pressure'))
}
function readRecipe(name: Pattern): Recipe {
  return {
    pattern: name,
    tip,
    width: Math.min(52, input('size').valueAsNumber),
    pressure: input('pressure').valueAsNumber / 100,
  }
}
let tuning = false,
  resumeAfterTune = false
function retune() {
  showTool()
  if (!recipe || inking || pointer !== undefined) return
  const next = readRecipe(recipe.pattern)
  if (recipe.tip === next.tip && recipe.width === next.width && recipe.pressure === next.pressure) return
  if (!tuning) {
    remember()
    resumeAfterTune = !!frame
    if (frame) stop()
    tuning = true
  }
  recipe = next
  strokes = pattern(recipe)
  art.reset(strokes)
  draw(position, !!guide && !frame)
}
function finishTuning() {
  if (!tuning) return
  tuning = false
  save()
  if (resumeAfterTune) play()
}
for (const b of brushes)
  b.onclick = () => {
    tip = b.dataset.tool as Tip
    input('size').valueAsNumber = tipWidth[tip]
    retune()
    finishTuning()
  }
input('clump').onchange = () => showTool()
select('nozzle').onchange = () => {
  const name = select('nozzle').value
  input('size').value = name === 'micro' ? '8' : name === 'precision' ? '28' : '82'
  showTool()
}
select('contact').onchange = () => {
  const tool = select('contact').value
  input('size').valueAsNumber =
    tool === 'pour' ? 82 : tool === 'lift' ? 46 : tool === 'blend' ? 130 : tool === 'palm' ? 160 : tipWidth[tip]
  showTool()
}
for (const key of ['pressure', 'size']) {
  input(key).oninput = retune
  input(key).onchange = finishTuning
}
if (!recipe && lastStroke?.tip) {
  input('clump').checked = !!lastStroke.clump
  select('contact').value = lastStroke.action ?? lastStroke.tool
  input('size').valueAsNumber = lastStroke.radius * 2
  input('pressure').valueAsNumber = (lastStroke.pressure ?? 1) * 100
} else if (bare) {
  select('contact').value = 'pour'
  input('size').value = '82'
  input('pressure').value = '45'
} else input('size').valueAsNumber = tipWidth[tip]
showTool(recipe)
function showGuide(image?: HTMLImageElement) {
  stop()
  guide = image
  if (inspecting) inspect(false)
  refresh()
  button('remove').hidden = get('guide-controls').hidden = !guide
  button('trace').textContent = guide ? 'Change photo' : 'Trace manually'
  updateRange(input('opacity'))
  draw(1, true)
  stop()
}
let tracing = false
let original: HTMLImageElement | undefined
let planner: Worker | undefined
const method = select('image-mode')
const analysis = get('image-analysis')
let guidance: Guidance | undefined
const source = get<HTMLCanvasElement>('source-image')
const result = get<HTMLCanvasElement>('sand-image')
let photoDrawing: Stroke[] | undefined
const report = get('image-report')
const convert = button('convert-image')
const setting = (name: string) => input('image-' + name).valueAsNumber / 100
function showAnalysis(maps: Guidance) {
  guidance = maps
  const canvas = get<HTMLCanvasElement>('image-map')
  canvas.width = aiCols
  canvas.height = aiRows
  const c = canvas.getContext('2d')!
  const image = c.createImageData(aiCols, aiRows)
  for (let i = 0; i < maps.focus.length; i++) {
    const edge = maps.contour[i], fill = maps.focus[i] * (1 - edge)
    image.data[4 * i] = 20 + 165 * fill + 235 * edge
    image.data[4 * i + 1] = 18 + 87 * fill + 237 * edge
    image.data[4 * i + 2] = 17 + 23 * fill + 238 * edge
    image.data[4 * i + 3] = 255
  }
  c.putImageData(image, 0, 0)
  analysis.hidden = false
}

function prepareImage() {
  if (!original) return
  guidance = undefined
  analysis.hidden = true
  const ai = method.value === 'ai'
  get('image-method').textContent = ai
    ? 'AI finds the subject and traces contours on this device. Your photo stays in this tab.'
    : 'Match light and shade using the original converter.'
  const wGrid = ai ? aiCols : cols
  const hGrid = ai ? aiRows : rows
  source.width = wGrid
  source.height = hGrid
  const c = source.getContext('2d')!
  const trim = setting('crop')
  const w = original.naturalWidth,
    h = original.naturalHeight
  const scale = Math.min(wGrid / w, hGrid / h)
  const fittedWidth = Math.max(1, Math.round(w * scale))
  const fittedHeight = Math.max(1, Math.round(h * scale))
  c.fillStyle = 'white'
  c.fillRect(0, 0, wGrid, hGrid)
  c.imageSmoothingQuality = 'high'
  c.drawImage(
    original,
    w * trim,
    h * trim,
    w * (1 - 2 * trim),
    h * (1 - 2 * trim),
    Math.floor((wGrid - fittedWidth) / 2),
    Math.floor((hGrid - fittedHeight) / 2),
    fittedWidth,
    fittedHeight,
  )
  const image = c.getImageData(0, 0, wGrid, hGrid)
  extendEdges(image.data, wGrid, hGrid, fittedWidth, fittedHeight)
  c.putImageData(image, 0, 0)
}
function cancelPlan() {
  planner?.terminate()
  planner = undefined
  convert.disabled = false
}
function changed() {
  cancelPlan()
  photoDrawing = undefined
  result.getContext('2d')!.clearRect(0, 0, cols, rows)
  report.textContent = 'Ready to convert locally.'
}
for (const range of document.querySelectorAll<HTMLInputElement>('#image-tools input')) {
  const label = range.labels![0].querySelector('output')!
  const sync = () => {
    updateRange(range)
    label.textContent = range.value + '%'
  }
  sync()
  range.oninput = () => {
    sync()
    if (range.id === 'image-crop') prepareImage()
    changed()
  }
}
method.onchange = () => {
  prepareImage()
  changed()
}
select('image-passes').onchange = changed
function closePhoto() {
  original = undefined
  guidance = undefined
  get<HTMLCanvasElement>('image-map').width = 0
  get('image-tools').hidden = true
  source.width = 0
  changed()
}
button('close-image').onclick = closePhoto
convert.onclick = () => {
  if (!original || pointer !== undefined) return
  stop()
  const current = strokes
  const options = {
    material: settings().material,
    passes: Number(select('image-passes').value),
    detail: setting('detail'),
    contrast: setting('contrast'),
    texture: setting('texture'),
    relief: setting('relief'),
  }
  const ai = method.value === 'ai'
  const pixels = source.getContext('2d')!.getImageData(0, 0, source.width, source.height).data
  const worker = new Worker(new URL('./photo.worker.ts', import.meta.url), { type: 'module' })
  planner = worker
  convert.disabled = true
  report.textContent = ai && !guidance ? 'Finding the subject and contours…' : 'Testing pours and lifts…'
  worker.onerror = () => {
    if (planner !== worker) return
    cancelPlan()
    report.textContent = 'Could not plan the drawing. Try fewer passes.'
  }
  worker.onmessage = ({ data }: MessageEvent<PhotoReply>) => {
    if (planner !== worker) return
    if ('guidance' in data) {
      showAnalysis(data.guidance)
      report.textContent = 'Testing pours and lifts along the contours…'
      return
    }
    cancelPlan()
    if ('error' in data) {
      report.textContent = data.error
      return
    }
    if (current !== strokes || pointer !== undefined || controller || options.material !== settings().material) {
      report.textContent = 'Studio changed. Create the drawing again when ready.'
      return
    }
    if (!data.strokes.length) {
      report.textContent = 'No dark marks detected. Try less contrast or a darker image.'
      return
    }
    if (guide) showGuide()
    art.configure(settings())
    saveSettings()
    replace({ strokes: data.strokes, bare: true })
    photoDrawing = strokes
    art.copyDrawing(result)
    report.textContent =
      (ai ? 'AI guided · ' : 'Classic · ') +
      data.strokes.length.toLocaleString() +
      ' strokes · ' +
      Math.ceil(art.duration / 60) +
      ' min at natural speed. Press Replay to watch.'
    get('image-tools').scrollIntoView({ block: 'nearest' })
  }
  worker.postMessage({ pixels, options, ai, guidance }, [pixels.buffer])
}
function loadPhoto(image: HTMLImageElement) {
  original = image
  get('image-tools').hidden = false
  prepareImage()
  changed()
}
button('guide-to-image').onclick = () => {
  if (!guide) return
  method.value = 'ai'
  loadPhoto(guide)
  get('image-tools').scrollIntoView({ block: 'nearest' })
}
button('choose-image').onclick = () => {
  tracing = false
  input('photo').click()
}
button('trace').onclick = () => {
  tracing = true
  input('photo').click()
}
button('remove').onclick = () => showGuide()
input('opacity').oninput = () => showGuide(guide)
input('photo').onchange = async () => {
  const file = input('photo').files?.[0]
  if (!file) return
  const asGuide = tracing
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    if (asGuide) {
      closePhoto()
      showGuide(image)
    } else loadPhoto(image)
  } catch {
    get('status').textContent = 'Could not read this photo. Try a PNG or JPEG.'
  } finally {
    URL.revokeObjectURL(url)
    input('photo').value = ''
  }
}
const point = (e: PointerEvent): Point | undefined => {
  const rect = canvas.getBoundingClientRect()
  const u = (e.clientX - rect.left) / rect.width,
    v = (e.clientY - rect.top) / rect.height
  // Through a moving camera, the pointer lands where its ray meets the glass.
  const camera = art.camera
  const hit = camera ? onGlass(camera, u, v) : [u * frameWidth - left, v * frameHeight - top]
  if (!hit) return
  return [Math.round(hit[0]), Math.round(hit[1]), e.pointerType === 'pen' ? 0.35 + e.pressure : 1]
}
// Option-drag moves the camera instead of the sand.
let grip: { id: number; x: number; y: number; from: View } | undefined
function steer(e: PointerEvent) {
  if (!grip) return
  const { from } = grip
  const rect = canvas.getBoundingClientRect()
  const dx = e.clientX - grip.x,
    dy = e.clientY - grip.y
  if (e.shiftKey) {
    // Slide the point of interest with the picture, along the table.
    const span = (2 * from.distance * (18 / from.lens)) / rect.height
    const o = (from.orbit * Math.PI) / 180
    const across = -dx * span,
      along = (dy * span) / Math.max(0.3, Math.sin((from.tilt * Math.PI) / 180))
    moveCamera(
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
    moveCamera({ ...from, orbit, tilt: from.tilt + dy * 0.25 }, false)
  }
}
canvas.addEventListener(
  'wheel',
  (e) => {
    if (!e.altKey || !view || pointer !== undefined) return
    e.preventDefault()
    const from = tracking && art.view ? art.view : view
    moveCamera({ ...from, distance: from.distance * Math.exp(e.deltaY * 0.0015) }, false)
    saveSettings()
  },
  { passive: false },
)
canvas.onpointerdown = (e) => {
  if (e.button !== 0 || pointer !== undefined || grip) return
  if (e.altKey && !inking) {
    if (!view) return
    stop()
    grip = { id: e.pointerId, x: e.clientX, y: e.clientY, from: tracking && art.view ? art.view : view }
    canvas.setPointerCapture(e.pointerId)
    return
  }
  if (
    !inking &&
    (inspecting || ((recipe || study) && !guide) || pressed('focus') || (frame && strokes.length && tracking))
  ) {
    if (!button('replay').disabled) play()
    return
  }
  const p = point(e)
  if (!p || p[0] < 0 || p[0] > width || p[1] < 0 || p[1] > height) return
  pointer = e.pointerId
  canvas.setPointerCapture(pointer)
  stop()
  remember()
  if (inking && recipe) strokes = []
  recipe = undefined
  fixed = tracking && !inking ? art.view : undefined
  study = undefined
  const choice = select('contact').value
  const action = bare && (choice === 'pour' || choice === 'lift') ? choice : undefined
  const tool = action ? 'finger' : (choice as Stroke['tool'])
  strokes = [
    ...strokes,
    {
      points: [p],
      action,
      clump: action === 'pour' && input('clump').checked,
      tip: !action && choice === 'finger' ? tip : 'stylus',
      tool,
      pressure: tool === 'blend' ? 1 : input('pressure').valueAsNumber / 100,
      radius: input('size').valueAsNumber / 2,
    },
  ]
  art.reset(strokes, 'drag')
  draw(1, true)
  stop()
}
canvas.onpointermove = (e) => {
  if (grip?.id === e.pointerId) steer(e)
  if (pointer !== e.pointerId) return
  const list = strokes.at(-1)!.points
  const events = e.getCoalescedEvents?.()
  for (const event of events?.length ? events : [e]) {
    const p = point(event),
      prev = list.at(-1)!
    if (!p) continue
    const margin = select('mechanism').value === 'pivot' && view ? 0 : -80
    p[0] = Math.max(margin, Math.min(width - margin, p[0]))
    p[1] = Math.max(margin, Math.min(height - margin, p[1]))
    if (Math.hypot(prev[0] - p[0], prev[1] - p[1]) >= 2) list.push(p)
  }
  art.reset(strokes, 'drag')
  draw(1, true)
}
canvas.onlostpointercapture = (e) => {
  if (grip?.id === e.pointerId) {
    grip = undefined
    saveSettings()
  }
  if (pointer === e.pointerId) {
    pointer = undefined
    fixed = undefined
    save()
    if (art.backend === '2d' && (bare || strokes.at(-1)?.tip === 'rake')) {
      art.reset(strokes, 'lift')
      draw(1, true)
    }
    if (art.backend === '3d') {
      art.reset(strokes, 'lift')
      const lift = performance.now()
      function settle(now: number) {
        const elapsed = Math.max(0, (now - lift) / 1000)
        draw(1, true, elapsed)
        settling = elapsed < settlingTime ? requestAnimationFrame(settle) : 0
      }
      settling = requestAnimationFrame(settle)
    }
  }
}

let controller: AbortController | undefined
button('export').onclick = async () => {
  if (controller) {
    controller.abort()
    return
  }
  if ((!strokes.length && !art.lead) || pointer !== undefined) return
  stop()
  if (inking) leaveDrawing()
  if (inspecting) inspect(false)
  draw(position)
  const film = strokes
  const emptyGlass = bare
  const fps = 60
  const seconds = Math.ceil(duration() * fps) / fps
  const audio = input('sound').checked
  const level = volume.valueAsNumber / 100
  const exportMix = { ...mix }
  const recordings = clips
  const score = art.score
  const backend = art.backend
  const setup = settings()
  const create: CreateEngine = async (target) => {
    const playback = await replay(target, seconds * fps, backend)
    playback.configure(setup)
    playback.reset(film, 'replace', emptyGlass)
    return {
      name: 'Lightbox',
      grains: playback.grainCount,
      async render(shot, t) {
        playback.draw(t / shot.duration)
      },
      dispose: playback.dispose,
    }
  }
  controller = new AbortController()
  const { signal } = controller
  main.inert = true
  const old = button('export').innerHTML
  button('export').textContent = 'Cancel'
  let percent = -1
  try {
    const { encode } = await import('../export/index.ts')
    const movie = await encode(
      { ...rake, duration: seconds },
      {
        width: 1080,
        height: 1920,
        fps,
        audio,
        customAudio: (length, trim) => lightboxAudio(score, length, trim, level, exportMix, recordings),
      },
      create,
      (fraction) => {
        const next = Math.floor(100 * fraction)
        if (next === percent) return
        percent = next
        get('status').textContent = 'Exporting · ' + percent + '%'
        button('export').textContent = 'Cancel · ' + percent + '%'
      },
      signal,
    )
    signal.throwIfAborted()
    const link = document.createElement('a')
    link.href = URL.createObjectURL(movie)
    link.download = 'lightbox.mp4'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
    get('status').textContent = 'MP4 ready · 1080 × 1920'
  } catch (error) {
    get('status').textContent = signal.aborted
      ? 'Export cancelled'
      : error instanceof Error
        ? error.message
        : 'Export failed'
  } finally {
    main.inert = false
    button('export').innerHTML = old
    controller = undefined
  }
}
const autoplay = !restored && !reducedMotion.matches
art.reset(strokes, 'replace', bare)
draw(autoplay ? 0 : recipe ? 0.52 : 1)
stop()
refresh()
ready = true
main.inert = false
if (autoplay) play()

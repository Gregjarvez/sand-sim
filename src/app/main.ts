import { storyboard } from '../storyboard/storyboardPage.ts'
import { keepOpen, readOpen } from '../storyboard/compositions.ts'
import { sequenceEditor } from '../storyboard/sequenceEditor.ts'
import { flourish, gestureWidths, guideStroke, type GestureName } from '../drawing/flourish.ts'
import { appendScene, compose, compositionId, compositionTitle, finishScene } from '../story/composition.ts'
import { nightWatch, nightWatchTitle } from '../drawing/examples/nightWatch.ts'
import { lotus, lotusTitle } from '../drawing/examples/lotus.ts'
import { breaker, breakerTitle } from '../drawing/examples/breaker.ts'
import { performanceScenes, performanceTitle } from '../drawing/examples/performance.ts'
import { sceneEditor } from './draw/sceneEditor.ts'
import { backlight, diffuser, warmLight } from '../sand/backlight.ts'
import { extendEdges } from '../photo/edges.ts'
import { crescent } from '../drawing/examples/crescent.ts'
import { tools, toolFor } from '../tools/changer.ts'
import { cols, rows } from '../photo/photo.ts'
import { aiCols, aiRows, type Guidance } from '../photo/guidance.ts'
import { attentionMap, followsStory, openingShots, readStory, type Marker, type Move, type Story } from '../story/story.ts'
import type { GlowSource } from '../replay/glow.ts'
import { validBeats } from '../robot/acting.ts'
import { storyTime, type StoryTime } from '../story/storyTime.ts'
import { storyEditor } from './camera/storyEditor.ts'
import { generationScene } from '../ai/generation.ts'
import { sceneDescription, type SceneTarget } from '../ai/vision.ts'
import type { Box } from '../review/timeline.ts'
import { reviewTimeline } from '../review/filmReview.ts'
import { checks, contactSheet, manifest, moments, proposalLines, type Film, type Frame } from '../ai/review.ts'
import { chosenModel, modelPicker } from '../ai/models.ts'
import type { PhotoPalette } from '../photo/region.ts'
import type { Answer, Review } from '../ai/contract.ts'
import { panel, validateChanges, type Control, type Values } from '../ai/controls.ts'
import { automaticStory, describe, dialFirst, directShots, filmShots, drawMarks, keepPip, onGlass as framedOnGlass, respectPalette } from '../ai/direction.ts'
import { requestStudio, thumbnail } from '../ai/client.ts'
import { photoLibrary, type PhotoCredit, type PhotoPlan } from './photo/library.ts'
import type { PhotoReply } from '../photo/photo.worker.ts'
import { sourceFinder } from './photo/sources.ts'
import { refineSandFit, type PhotoFit } from '../photo/suitability.ts'
import { valley } from '../drawing/examples/valley.ts'
import { sandGuide } from '../sand/mineral.ts'
import './style.css'
import './lightbox.css'
import '../storyboard/studio.css'
import { boom, mountPanel, tabs, type Tab } from './panel.ts'
import { unfold } from './folds.ts'
import {
  crop,
  estimateBytes,
  fileName,
  fits,
  formatBytes,
  formats,
  formatTime,
  frameSize,
  fullFormat,
  orientationOf,
  orientations,
  pictureSize,
  qualities,
  type Format,
  type Orientation,
  type Quality,
} from '../camera/delivery.ts'
import type { CreateEngine, Movie } from '../export/index.ts'
import { canSaveRenders, deleteAllRenders, deleteRender, listRenders, renderFile, startRender, type Render } from '../export/renders.ts'
import { replay, type FilmSettings, type Rehearsal } from '../replay/replay.ts'
import { materials, type Material } from '../sand/material.ts'
import { plateWindow, scale, type Setting, type Tray } from '../tools/film.ts'
import { settlingTime } from '../tools/sweeps.ts'
import { width, height, type Stroke, type Point } from '../sand/sand.ts'
import { pattern, parseRecipe, firstDrawing, type Recipe, type Pattern } from '../drawing/patterns.ts'
import { paintThumb } from '../drawing/thumbs.ts'
import { stroke as quillStroke } from '../tools/quill.ts'
import { defaults, ease, type Elbow } from '../robot/pivot.ts'
import { automaticViews, type AutomaticView } from '../camera/framing.ts'
import { tipWidth, type Tip } from '../sand/tips.ts'
import { artifacts, type Artifact, left, top } from '../stage/stage.ts'
import { readModel, type TableModel } from '../stage/tableModel.ts'
import { sampleRate } from '../audio/track.ts'
import { channels, defaultMix, type Recordings } from '../soundtrack/foley.ts'
import { renderSoundtrack } from '../soundtrack/soundtrack.ts'
import { FilmMonitor } from '../soundtrack/monitor.ts'
import { clampView, gate, inFrame, onGlass, parseView, visorInFrame, presetOf, reorient, views, viewsFor, type Axis, type View } from '../camera/camera.ts'

mountPanel()
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const exportDialog = get<HTMLDialogElement>('export-dialog')
const button = (id: string) => get<HTMLButtonElement>(id)
const input = (id: string) => get<HTMLInputElement>(id)
const select = (id: string) => get<HTMLSelectElement>(id)
const duration = () => art.duration
const speed = () => Number(select('speed').value)
const filmKey = 'sand-lightbox.film.1'
// Exports with even loudness sit here, a little under YouTube's -14 LUFS
// reference, so a calm film is neither turned down nor left near silent.
const loudnessTarget = -16
const storage = 'sand-lightbox.2'
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const toggle = (id: string, on: boolean) => button(id).setAttribute('aria-pressed', String(on))
const pressed = (id: string) => button(id).getAttribute('aria-pressed') === 'true'
const panels = document.querySelector<HTMLElement>('.panels')!
let tab: Tab = 'draw'
// Show one Inspector tab. Context such as inspecting the arm or loading a
// photo brings its tab forward so the matching controls are in view.
function showTab(next: Tab, focus = false) {
  if (next !== tab) panels.scrollTop = 0
  tab = next
  for (const key of Object.keys(tabs) as Tab[]) {
    const on = key === next
    const item = button('tab-' + key)
    item.setAttribute('aria-selected', String(on))
    item.tabIndex = on ? 0 : -1
    get('panel-' + key).hidden = !on
    if (on && focus) item.focus()
  }
}
for (const key of Object.keys(tabs) as Tab[])
  button('tab-' + key).onclick = () => {
    showTab(key)
    saveSettings()
  }
// The status line is a toast. Saving is shown quietly in the header.
const status = get('status')
let toastTimer = 0
new MutationObserver(() => {
  const text = status.textContent ?? ''
  clearTimeout(toastTimer)
  if (/^Drawing saved/.test(text) || !text) {
    status.classList.remove('show')
    if (text) {
      get('saved').textContent = 'Saved'
      get('saved').dataset.state = 'saved'
    }
    return
  }
  if (/Session only/.test(text)) {
    get('saved').textContent = 'Not saved'
    get('saved').dataset.state = 'unsaved'
  }
  status.classList.add('show')
  toastTimer = window.setTimeout(() => status.classList.remove('show'), 4200)
}).observe(status, { childList: true, characterData: true, subtree: true })
function playLabel(state: 'Play' | 'Pause' | 'Replay') {
  const control = button('replay')
  control.dataset.state = state.toLowerCase()
  control.querySelector('span')!.textContent = state
}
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
let story: Story = {}
let timing: StoryTime
let timedMarkers: Marker[] | undefined
let timedDuration = 0
let timedScout = false
let playhead = 0
// Both generated and edited stories can include performance holds.
function updateTiming() {
  const next = tracking === 'story' && view ? (story.markers ?? art.generated) : undefined
  const scout = input('machine').checked && input('scout').checked && select('mechanism').value === 'pivot'
  const pace = next && art.rhythm?.pace
  if (timedMarkers === next && timedDuration === duration() && timedScout === scout && timing?.source.pace === pace) return
  timedScout = scout
  timedMarkers = next
  timedDuration = duration()
  timing = storyTime(next, timedDuration, scout, pace)
  // Rebuilding an unchanged cut during inspection must not rewind Mica
  // to the start of a hold that shares this exact source position.
  if (!timing?.holds || playhead > timing.seconds || timing.sourceAt(playhead) !== position) playhead = screenTime(position)
}
const runtime = () => timing?.seconds ?? duration()
const screenTime = (at: number) => timing?.screenAt(at) ?? at * duration()
let elbow: Elbow = defaults.elbow
let overheadArm = false
let stored: string | null = null
const hue = input('light-hue')
const tint = input('light-tint')
const brightness = input('light-brightness')
let lamp = warmLight
// The film's frame: vertical for short-form feeds or landscape for YouTube.
let shape: Orientation = 'portrait'
const orientation = () => shape
// How the drawing lies on the tray: across, or along for a tall subject.
let lay: Axis = 'across'
const axis = () => lay
const presets = () => viewsFor(orientation(), axis())
const settings = (): FilmSettings => ({
  orientation: orientation(),
  axis: axis(),
  backlight: lamp,
  brightness: brightness.valueAsNumber / 100,
  view,
  tracking,
  story,
  storySpeed: Number(select('export-speed').value),
  overheadArm,
  mechanism: select('mechanism').value as FilmSettings['mechanism'],
  head: select('head').value as FilmSettings['head'],
  feed: input('feed').valueAsNumber / 100,
  vibration: input('vibration').valueAsNumber / 100,
  elbow,
  clearance: input('clearance').valueAsNumber,
  move: select('move').value as Move,
  machine: input('machine').checked,
  scout: input('scout').checked,
  material: select('material').value as Material,
  setting: select('setting').value as Setting,
  tray: select('tray').value as Tray,
  artifact: useModel && model ? model : builtIn,
  pour: input('pour').checked,
  light: { hue: hue.valueAsNumber, tint: tint.valueAsNumber },
  cue: select('light-cue').value as FilmSettings['cue'],
  glow: {
    source: select('glow-source').value as GlowSource,
    strength: input('glow-strength').valueAsNumber / 100,
    pool: input('glow-pool').valueAsNumber / 100,
  },
})
select('material').value = 'river'
theme(false)
function newFilm() {
  input('pour').checked = false
  tracking = 'story'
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
  for (const id of ['clearance', 'feed', 'vibration', 'light-hue', 'light-tint', 'light-brightness'])
    if (Number.isFinite(saved[id])) input(id).valueAsNumber = saved[id]
  if (typeof saved.loop === 'boolean') toggle('loop', saved.loop)
  if (typeof saved.guides === 'boolean') toggle('guides', saved.guides)
  // Look and Machine became Stage, and Compose the storyboard page.
  const savedTab = saved.tab === 'look' || saved.tab === 'machine' ? 'stage' : saved.tab
  if (Object.hasOwn(tabs, savedTab)) showTab(savedTab)
  if (Object.hasOwn(formats, saved.format))
    document.querySelector<HTMLInputElement>(`input[name=format][value=${saved.format}]`)!.checked = true
  theme(saved.light === true)
  if (Object.hasOwn(orientations, saved.orientation)) shape = saved.orientation
  if (saved.axis === 'along') lay = 'along'
  for (const key of ['setting', 'tray', 'material', 'move', 'mechanism', 'head', 'quality', 'export-speed', 'still-type', 'light-cue', 'glow-source']) {
    if ([...select(key).options].some((option) => option.value === saved[key])) select(key).value = saved[key]
  }
  // Mica starts on every visit. Turning Mica off lasts until reload.
  for (const key of ['pour', 'sound', 'loudness', 'machine']) {
    if (typeof saved[key] === 'boolean') input(key).checked = saved[key]
  }
  if (Number.isFinite(saved.volume) && saved.volume >= 0 && saved.volume <= 100)
    input('volume').valueAsNumber = saved.volume
  for (const key of ['glow-strength', 'glow-pool']) {
    const range = input(key)
    if (Number.isFinite(saved[key]) && saved[key] >= Number(range.min) && saved[key] <= Number(range.max))
      range.valueAsNumber = saved[key]
  }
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
  hue.setAttribute('aria-valuetext', angle + ' degrees')
  for (const [range, output] of [[tint, 'tint-value'], [brightness, 'brightness-value']] as const) {
    const value = range.value + '%'
    get(output).textContent = value
    range.setAttribute('aria-valuetext', value)
    updateRange(range)
  }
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
type Drawing = { controls?: Values; story?: Story; strokes: Stroke[]; recipe?: Recipe; bare?: boolean; study?: 'valley' | 'crescent' }
let bare = false
let study: Drawing['study']
let recipe: Recipe | undefined = firstDrawing
let strokes = pattern(firstDrawing)
let restored = false
let rehearsal: Rehearsal | undefined
let photoDrawing: Stroke[] | undefined
try {
  const previous = localStorage.getItem('sand-lightbox.1')
  if (previous) {
    const old: Stroke[] = JSON.parse(previous).map((s: Stroke) => ({
      ...s,
      tool: String(s.tool) === 'dust' ? 'blend' : 'finger',
    }))
    button('previous').hidden = false
    button('previous').onclick = () => replace({ strokes: old })
    paintThumb(document.querySelector('[data-thumb=previous]')!, old, false)
  }
  if (stored) {
    const kept = JSON.parse(stored)
    const data = kept?.overflow ? await readOpen() as typeof kept : kept
    bare = data?.bare === true
    if (bare)
      study =
        data.landscape === true || data.study === 'valley'
          ? 'valley'
          : data.study === 'crescent'
            ? 'crescent'
            : undefined
    const saved: (Stroke & { recipe?: Recipe; story?: Story })[] = Array.isArray(data) ? data : data.strokes
    if (!Array.isArray(saved)) throw Error('Invalid drawing')
    recipe = parseRecipe(saved[0]?.recipe)
    story = readStory(data.story ?? saved[0]?.story)
    if (saved.length) {
      delete saved[0].recipe
      delete saved[0].story
    }
    strokes = saved
    if (bare) rehearsal = data.rehearsal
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
const snapshot = (changes?: Values): Drawing => ({ strokes, recipe, bare, study, story, controls: priorControls(changes) })
function remember(changes?: Values) {
  past.push(snapshot(changes))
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
const shotMarks = get('shot-marks')
let shownShots: typeof art.shots
let activeShot = -1
const showStory = storyEditor({
  position: () => position,
  duration,
  story: () => story,
  generated: () => art.generated,
  toTrack: p => timing?.retimed ? timing.screenAt(p) / timing.seconds : p,
  fromTrack: p => timing?.retimed ? timing.sourceAt(p * timing.seconds) : p,
  range: updateRange,
  // Choosing a shot on the timeline brings its controls forward.
  jump(start) {
    showTab('camera')
    unfold(get('story-editor'))
    seek(start)
  },
  commit(markers, at, variation = story.variation) {
    stop()
    remember()
    story = { ...story, markers, variation }
    art.configure(settings())
    draw(at)
    stop()
    showTab('camera')
    save()
    saveSettings()
  },
})
function showShots() {
  const shots = inking || inspecting || !view ? undefined : art.shots
  const index = shots?.findIndex((s) => position < s.end || s.end === 1) ?? -1
  if (shownShots !== shots) {
    shownShots = shots
    activeShot = -1
    shotBar.hidden = shotMarks.hidden = !shots
    shotBar.replaceChildren()
    shotMarks.replaceChildren()
    if (!shots) return showStory(undefined, -1)
    for (const name of new Set(shots.map((s) => s.name))) {
      const item = document.createElement('button')
      item.textContent = name
      item.title = 'Jump to ' + name.toLowerCase() + ' shot'
      item.onclick = () => {
        const { start, end } = shots.find((s) => s.name === name && s.start > position) ??
          shots.find((s) => s.name === name)!
        if (!frame) return seek(end === 1 ? 1 : (start + end) / 2)
        // Start at the cut and rebase both clocks without cancelling playback.
        draw(start)
        syncPreview(screenTime(start))
      }
      shotBar.append(item)
    }
    for (const { name, start, end } of tracking === 'story' ? [] : shots) {
      // The same cuts on the timeline, labelled where there is room.
      const mark = document.createElement('span')
      mark.style.left = 100 * start + '%'
      mark.style.width = 100 * (end - start) + '%'
      mark.textContent = name
      shotMarks.append(mark)
    }
  }
  if (!shots) return
  showStory(tracking === 'story' ? shots : undefined, index)
  if (index === activeShot) return
  if (activeShot >= 0) shotMarks.children[activeShot].classList.remove('current')
  activeShot = index
  shotMarks.children[index].classList.add('current')
  for (const item of shotBar.children)
    item.setAttribute('aria-current', String(item.textContent === shots[index].name))
}
let settling = 0
const showScenes = sceneEditor(get('scene-list'), at => seek(at), ({ title, end, hold }) => {
  const updated = finishScene(strokes, title, hold, end)
  replace({ strokes: updated, bare, story })
  const cue = art.scenes.find(scene => scene.end === end)
  if (cue) seek(cue.reveal)
})
function draw(at: number, editing = false, elapsed?: number, clock?: number) {
  if (settling && elapsed === undefined) {
    cancelAnimationFrame(settling)
    settling = 0
  }
  if (story.markers) updateTiming()
  const prior = position
  position = Math.max(0, Math.min(1, at))
  if (clock !== undefined) playhead = Math.min(runtime(), Math.max(0, clock))
  else if (position !== prior || !timing?.holds) playhead = screenTime(position)
  art.draw(position, editing ? guide : undefined, input('opacity').valueAsNumber / 100, elapsed, {
    acting: timing?.actingAt(playhead),
    inspect: inspecting,
    lift: manualLift,
    drawing: inking,
    fixed,
  })
  // Rendering creates the automatic cut, including the new supply trips.
  updateTiming()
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
    const extension = art.pivot.extension
    get('compression').textContent = extension === undefined
      ? 'Spring travel ' + (art.pivot.compression / scale).toFixed(1) + ' mm'
      : 'Quill retraction ' + ((quillStroke - extension) / scale).toFixed(1) + ' mm · Gate ' + Math.round(100 * art.pivot.gate) + '%'

    get('read1').textContent = Math.round(90 + (base * 180) / Math.PI) + '° base'
    get('read2').textContent = Math.round((Math.abs(joint) * 180) / Math.PI) + '° joint'
    get('read3').textContent = Math.round(z / scale) + (extension === undefined ? ' mm lift' : ' mm gap')
  }
  showShots()
  showScenes(art.scenes, position, screenTime, timing)
  input('position').value = String(timing?.retimed ? playhead / runtime() : position)
  updateRange(input('position'))
  get('clock').textContent = formatTime(playhead) + ' / ' + formatTime(runtime())
  get('runtime').textContent = 'MP4 · ' + formatTime(runtime()) + (timing ? ' · Story timing' : ' at natural speed')
  if (exportDialog.open) summarize()
  const state = art.pivot?.changer
  const tool = state?.mounted
  const label = get('attachment')
  const knob = art.pivot?.knob
  const held = knob ? (knob === 'hue' ? 'Colour knob' : 'Tint knob') : tool ? tools[tool] : 'Empty'
  const current = art.loading ? materials[art.loading] : held
  label.textContent = state ? (state.phase ? state.phase + ' · ' : '') + current : ''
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
    if (frame) syncPreview(playhead)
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
      preview.start(art.score, duration(), offset, audioUnavailable, speed(), timing, art.soundCamera)
    } catch {
      audioUnavailable()
    }
  } else preview.stop()
  origin = performance.now() - (offset * 1000) / speed()
}
select('speed').onchange = () => {
  if (frame) syncPreview(playhead)
}
speaker.onclick = () => {
  const on = speaker.getAttribute('aria-pressed') !== 'true'
  speaker.setAttribute('aria-pressed', String(on))
  if (frame) syncPreview(playhead)
  else prime()
}
// Synthesize the take while paused, so Play can sound at once.
function prime() {
  if (frame || speaker.disabled || speaker.getAttribute('aria-pressed') !== 'true') return
  try {
    preview.prepare(art.score, duration(), timing, art.soundCamera)
  } catch {
    audioUnavailable()
  }
}
const preparing = 'Preparing sound…'
preview.onbusy = (busy) => {
  speaker.setAttribute('aria-busy', String(busy))
  const status = get('status')
  if (busy) status.textContent = preparing
  else if (status.textContent === preparing) status.textContent = ''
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
  widen(false)
  const focus = document.body.classList.toggle('film-only')
  toggle('focus', focus)
  button('focus').title = focus ? 'Show settings (Esc)' : 'Film only (F)'
}
function widen(wide: boolean) {
  document.body.classList.toggle('kit-wide', wide)
  toggle('widen', wide)
  const label = wide ? 'Narrow settings' : 'Widen settings'
  button('widen').title = `${label} (${wide ? 'Esc' : 'W'})`
  button('widen').setAttribute('aria-label', label)
}
button('widen').onclick = () => widen(!pressed('widen'))
// The wide settings sheet floats over the stage; touching the stage folds it back
// without also drawing, seeking or orbiting underneath.
document.querySelector('.film')!.addEventListener(
  'pointerdown',
  (event) => {
    if (!pressed('widen')) return
    event.preventDefault()
    event.stopPropagation()
    widen(false)
  },
  { capture: true },
)
document.addEventListener('keydown', (event) => {
  if (main.inert || event.altKey || pointer !== undefined || document.querySelector('dialog[open]')) return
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
    if (pressed('widen')) widen(false)
    else if (pressed('focus')) button('focus').click()
    else if (inspecting) button('inspect').click()
    else if (inking) {
      leaveDrawing()
      draw(1, true)
    }
    return
  }
  if (!event.repeat && !(field && event.target !== input('position'))) {
    if (key === 'm') speaker.click()
    if (key === 'i') button('inspect').click()
    if (key === 'b') button('storyboard-open').click()
    if (key === 'f') button('focus').click()
    if (key === 'w' && !pressed('focus')) button('widen').click()
    if (key === 'g') button('guides').click()
    if (key === 'o' && !main.inert && !controller) button('format-chip').click()
    if (key === 's') button('still').click()
    if (key === 'e' && !button('export').disabled) button('export').click()
    if (key === '?') get<HTMLDialogElement>('keys').showModal()
    const index = Number(key) - 1
    const names = Object.keys(tabs) as Tab[]
    if (Number.isInteger(index) && names[index]) {
      showTab(names[index])
      saveSettings()
    }
  }
  if (field && event.target !== input('position')) return
  if ((key === 'arrowleft' || key === 'arrowright') && event.target instanceof HTMLElement && event.target.role === 'tab') {
    event.preventDefault()
    const names = Object.keys(tabs) as Tab[]
    const i = names.indexOf(tab) + (key === 'arrowright' ? 1 : -1)
    showTab(names[(i + names.length) % names.length], true)
    saveSettings()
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
  if (inking || input('position').disabled) return
  if (['arrowleft', 'arrowright', 'home', 'end'].includes(key)) {
    event.preventDefault()
    if (timing?.retimed && key.startsWith('arrow')) {
      seekScreen(playhead + (key === 'arrowleft' ? -1 : 1) * (event.shiftKey ? 1 : 1 / 60))
      return
    }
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
  playLabel(position === 1 ? 'Replay' : 'Play')
}
function play() {
  if (frame) {
    stop()
    return
  }
  if (inking) leaveDrawing()
  resetLift()
  if (position === 1) draw(0)
  syncPreview(playhead)
  function tick(now: number) {
    const clock = preview.time ?? ((now - origin) * speed()) / 1000
    if (clock >= runtime() && pressed('loop') && strokes.length) {
      draw(0, false, undefined, 0)
      syncPreview(0)
    } else draw(timing?.sourceAt(Math.max(0, clock)) ?? Math.max(0, clock / duration()), false, undefined, clock)
    if (position === 1) stop()
    else frame = requestAnimationFrame(tick)
  }
  playLabel('Pause')
  frame = requestAnimationFrame(tick)
}
function refresh() {
  button('undo').disabled = !past.length
  button('redo').disabled = !future.length
  const empty = !strokes.length && !art.lead
  for (const id of ['rewind', 'replay', 'listen', 'export']) button(id).disabled = empty
  button('film-review').disabled = !strokes.length || inking || !!reviewing || !!planner || !!directing
  input('position').disabled = empty
  toggle('valley', study === 'valley' && !inking)
  toggle('crescent', study === 'crescent' && !inking)
  const title = compositionTitle(strokes)
  toggle('night-watch', title === nightWatchTitle && !inking)
  toggle('lotus', title === lotusTitle && !inking)
  toggle('breaker', title === breakerTitle && !inking)
  toggle('performance', title === performanceTitle && !inking)
  toggle('bare', bare && !study && !title)
  const layered = bare && !!strokes.length
  if (original) describeMethod()
  get('scenes').hidden = !art.scenes.length
  button('scenes-board').hidden = !compositionId(strokes)
  get('next-scene').hidden = !layered
  button('finish-scene').hidden = !layered || art.scenes.at(-1)?.end === strokes.length - 1
  button('finish-scene').textContent = 'Finish scene ' + (art.scenes.length + 1)
  get('scene-note').textContent = art.scenes.length
    ? 'Draw a path or transform this tray with a photo to add a scene.'
    : 'Keep this drawing as the first scene. Continue with Draw a path or transform it with a photo.'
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
  get('gesture-field').hidden = !inking
  get('contact-label').hidden = !inking && !!recipe
  const filmMode = !inking && (inspecting || (!guide && (!!recipe || !!study || !!title)))
  canvas.classList.toggle('watch', filmMode)
  canvas.setAttribute(
    'aria-label',
    filmMode ? 'Drawing in sand. Press Space to pause or play.' : 'Draw on the illuminated glass',
  )
  button('cut').hidden = !art.lead
  button('cut').style.left = (100 * art.lead) / art.duration + '%'
  toggle('new', !bare && !recipe && !study && !strokes.length && !inking)
  get('ink-bar').hidden = !inking
  get('ink-text').textContent = guide
    ? 'Tracing the guide · lift between strokes'
    : bare
      ? 'Pouring on glass · lift between strokes'
      : 'Drawing in sand · lift between strokes'
  const mode = inking ? 'Drawing' : inspecting ? 'Inspecting · not in the film' : guide ? 'Guide visible' : ''
  get('mode').hidden = !mode
  get('mode').textContent = mode
  const name = drawingTitle()
  get('drawing-name').textContent = name
  document.title = (exporting ? exporting + ' · ' : '') + name + ' · Lightbox'
}
const exampleNames: Record<Pattern, string> = { bloom: 'Bloom', river: 'Moon River', paris: 'Paris' }
let exporting = ''
// A short name for the drawing, used in the header and in file names.
function drawingTitle() {
  const title = compositionTitle(strokes)
  if (title) return title
  if (study === 'valley') return 'Valley'
  if (study === 'crescent') return 'Crescent'
  if (inking && recipe) return 'New drawing'
  if (recipe) return exampleNames[recipe.pattern]
  if (photoDrawing && photoDrawing === strokes) return 'Photo drawing'
  if (!strokes.length) return bare ? 'Bare glass' : 'Fresh sand'
  return bare ? 'Layered drawing' : 'My drawing'
}
// A film of several detailed pictures is larger than localStorage allows.
// It is kept in IndexedDB instead, with a pointer in its usual place. The
// pointer is written last, so a reload always finds one whole drawing.
let saves = 0
function save() {
  refresh()
  const turn = ++saves
  const edit = story.markers || story.attention || story.variation || story.subject ? story : undefined
  const marks = (recipe || edit) && strokes.length
    ? [{ ...strokes[0], recipe, story: edit }, ...strokes.slice(1)] : strokes
  const data = bare || (!strokes.length && edit) ? { bare, study, strokes, story: edit, rehearsal: art.rehearsalFor(strokes) } : marks
  const done = () => { get('status').textContent = 'Drawing saved on this device.' }
  try {
    localStorage.setItem(storage, JSON.stringify(data))
    done()
  } catch {
    // Keep the compact measurements with their source in one transaction.
    // No grain snapshots or rendered frames go into the drawing.
    void keepOpen(data).then(() => {
      if (turn !== saves) return
      localStorage.setItem(storage, '{"overflow":true}')
      done()
    }).catch(() => {
      if (turn === saves) get('status').textContent = 'Session only. Export before closing.'
    })
  }
}
function replace(next: Drawing, action: 'edit' | 'undo' | 'redo' | 'demo' = 'edit') {
  if (pointer !== undefined) return
  stop()
  inspect(false)
  if (action === 'undo') future.push(snapshot(next.controls))
  else if (action === 'redo') past.push(snapshot(next.controls))
  else remember(next.controls)
  if (next.controls) setControls(next.controls)
  const sameDrawing = next.strokes === strokes
  story = next.story ?? {}
  art.configure(settings())
  strokes = next.strokes
  recipe = next.recipe
  bare = !!next.bare
  study = next.study
  if (bare && (action === 'demo' || action === 'edit')) {
    select('contact').value = 'pour'
    input('size').value = '82'
    input('pressure').value = '45'
  } else if (!bare && ['pour', 'lift'].includes(select('contact').value)) select('contact').value = 'finger'
  if (recipe || compositionTitle(strokes) || action === 'demo' || action === 'edit') inking = false
  showTool(recipe)
  art.reset(strokes, 'replace', bare)
  showSolver()
  const start = action === 'demo' && !reducedMotion.matches
  draw(sameDrawing ? position : start ? 0 : action === 'demo' ? cameraPreview() : recipe ? 0.52 : 1, true)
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
function startComposition(marks: Stroke[], plans?: Answer['shots'][], track?: Story) {
  if (pointer !== undefined) return
  if (guide) showGuide()
  replace({
    strokes: marks, bare: true, story: track,
    controls: {
      orientation: 'landscape', format: 'landscape', 'drawing-axis': 'across',
      machine: 'true', mechanism: 'pivot', material: 'river',
      camera: select('camera').disabled ? 'flat' : 'story',
    },
  }, 'demo')
  if (plans?.some(plan => plan.length) && !select('camera').disabled) {
    const markers = directShots(art.score, art.shots ?? [], filmShots(art.score, art.scenes, plans))
    if (markers) {
      story = { ...story, markers }
      art.configure(settings())
      draw(position)
      save()
    }
  }
}
button('breaker').onclick = () => startComposition(compose(breakerTitle, [{ title: 'White water', strokes: breaker() }]))
button('night-watch').onclick = () => startComposition(compose(nightWatchTitle, nightWatch()))
button('lotus').onclick = () => startComposition(compose(lotusTitle, [{ title: 'Reflections', strokes: lotus() }]))
button('performance').onclick = () => startComposition(compose(performanceTitle, performanceScenes()))
button('finish-scene').onclick = () => {
  if (!bare || !strokes.length || pointer !== undefined) return
  replace({ strokes: finishScene(strokes, 'Scene ' + (art.scenes.length + 1)), bare, story })
}
button('crescent').onclick = () => {
  if (pointer !== undefined) return
  if (guide) showGuide()
  input('machine').checked = true
  select('mechanism').value = 'pivot'
  if (!select('camera').disabled && !view) {
    view = presets().crane
    tracking = 'story'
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
  // Bring the drawing tools into view below the examples.
  showTab('draw')
  unfold(get('hint'))
  unfold(get('size'))
  panels.scrollTop += get('hint').getBoundingClientRect().top - panels.getBoundingClientRect().top - 60
  draw(1, true)
  stop()
}
button('replay').onclick = play
function seek(at: number, clock = screenTime(at)) {
  if (inking) leaveDrawing()
  resetLift()
  preview.stop()
  draw(at, false, undefined, clock)
  stop()
}
button('rewind').onclick = () => seek(0)
button('cut').onclick = () => seek(strokes.length ? art.lead / art.duration : 1)
function seekScreen(seconds: number) {
  const clock = Math.max(0, Math.min(runtime(), seconds))
  seek(timing?.sourceAt(clock) ?? clock / duration(), clock)
}
input('position').oninput = () => {
  const p = input('position').valueAsNumber
  if (timing?.retimed) seekScreen(p * runtime())
  else seek(p)
}
function applySettings(control: string) {
  const resume = !!frame
  if (control === 'mechanism' || control === 'machine' || control === 'camera') inspect(false)
  const before = art.score
  const previousTiming = timing
  const previousCamera = art.soundCamera?.take
  const previousLead = art.lead
  art.configure(settings())
  // Keep the same grain contact when the opening or mechanism changes.
  const after = art.score
  const changed = before.duration !== after.duration || before.firstContact !== after.firstContact
  const restartSound = (control === 'camera' && !!story.markers) || changed || before.axes !== after.axes || ['clearance', 'material', 'head'].includes(control)
  if (resume && restartSound) preview.stop()
  // Keep cuts on the same contact even when the rack changes the gaps
  // between strokes. Find the surrounding samples on the original clock.
  function remap(progress: number) {
    const time = progress * before.duration
    const t = time - before.firstContact
    // Adding or removing the pour shifts the pickup without stretching it.
    if (t < 0 && control === 'pour') return Math.max(0, after.firstContact + t) / after.duration
    if (t < 0) return time / before.firstContact * after.firstContact / after.duration
    let lo = 0, hi = before.samples.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (before.samples[mid].t <= t) lo = mid + 1
      else hi = mid
    }
    const a = before.samples[lo - 1]?.t ?? 0
    const b = before.samples[lo]?.t ?? before.duration - before.firstContact
    const u = Math.max(0, (t - a) / Math.max(0.000001, b - a))
    const from = after.samples[lo - 1]?.t ?? 0
    const to = after.samples[lo]?.t ?? after.duration - after.firstContact
    return (after.firstContact + from + u * (to - from)) / after.duration
  }
  if (changed) {
    if (position > 0 && position < 1) position = remap(position)
    if (story.markers && strokes.length) {
      const pivot = input('machine').checked && select('mechanism').value === 'pivot'
      const markers = !previousLead && art.lead
        ? openingShots(art.lead, after.duration, 1 / Number(select('export-speed').value), pivot) : []
      for (const marker of story.markers) {
        if (previousLead && !art.lead && marker.start * before.duration < previousLead - 1e-6) continue
        const start = markers.length ? remap(marker.start) : 0
        if (start < 1 && start > (markers.at(-1)?.start ?? -1)) markers.push({ ...marker, start })
      }
      story = { ...story, markers: markers.length ? markers : undefined }
      art.configure(settings())
      save()
    }
  }
  draw(position, position === 1)
  refresh()
  if (!resume || button('replay').disabled) {
    stop()
    prime()
  } else if (restartSound || previousTiming !== timing || previousCamera !== art.soundCamera?.take) syncPreview(playhead)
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
        'light-brightness': brightness.valueAsNumber,
        artifact: builtIn,
        pour: input('pour').checked,
        sound: input('sound').checked,
        loudness: input('loudness').checked,
        machine: input('machine').checked,
        volume: volume.valueAsNumber,
        mix,
        camera: tracking ?? view ?? (overheadArm ? presets().crane : 'flat'),
        mechanism: select('mechanism').value,
        head: select('head').value,
        feed: input('feed').valueAsNumber,
        vibration: input('vibration').valueAsNumber,
        elbow,
        clearance: input('clearance').valueAsNumber,
        loop: pressed('loop'),
        light: pressed('theme'),
        move: select('move').value,
        guides: pressed('guides'),
        tab,
        format: chosenFormat(),
        orientation: orientation(),
        axis: axis(),
        quality: select('quality').value,
        'export-speed': select('export-speed').value,
        'still-type': select('still-type').value,
        'light-cue': select('light-cue').value,
        'glow-source': select('glow-source').value,
        'glow-strength': input('glow-strength').valueAsNumber,
        'glow-pool': input('glow-pool').valueAsNumber,
      }),
    )
  } catch {
    get('status').textContent = 'Film settings are available for this session only.'
  }
}
// A sand picked by hand in Look outranks the director's choice for a photo.
let sandChosen = false
for (const id of ['pour', 'machine', 'scout', 'mechanism', 'head', 'setting', 'tray', 'material', 'move', 'light-cue', 'glow-source'])
  get(id).onchange = () => {
    if (id === 'material') sandChosen = true
    if (id === 'mechanism' || id === 'machine' || id === 'scout') showView()
    showCue()
    showGlow()
    applySettings(id)
  }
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
    art.configure(settings())
    draw(position)
  }
  range.onchange = saveSettings
}
function showGlow() {
  const source = select('glow-source').value as GlowSource
  const robot = input('machine').checked && select('mechanism').value === 'pivot'
  for (const id of ['glow-strength', 'glow-pool']) input(id).disabled = source === 'off'
  get('glow-note').textContent = source === 'off'
    ? 'The table lights evenly, as it always has.'
    : (robot ? 'Mica turns the GLOW knob' : 'The GLOW knob turns') +
      ' as the drawing starts and again at the reveal. ' +
      (source === 'lamp' ? 'A warm lamp lights the sand being drawn.'
        : 'A soft pool follows the work, the subject brightens at the reveal and the table eases back at the end.')
}
showGlow()
// Explain what the knobs will do in the film.
function showCue() {
  const robot = input('machine').checked && select('mechanism').value === 'pivot'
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
showCue()
function relight() {
  showLight()
  art.configure(settings())
  draw(position, position === 1 && !frame)
  if (photoDrawing === strokes && position === 1) showSand()
}
hue.oninput = tint.oninput = brightness.oninput = relight
hue.onchange = tint.onchange = brightness.onchange = saveSettings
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
  brightness.value = brightness.defaultValue
  relight()
  saveSettings()
}

function cameraPreview() {
  if (tracking === 'story') return 0
  if (tracking === 'detail' || tracking === 'arm') return art.contactAt(0.5)
  return recipe ? 0.52 : 1
}
const keys = Object.keys(boom) as (keyof View)[]
const cameraNotes: Record<AutomaticView, string> = {
  story:
    'Cuts between Mica, the tool at work and the full drawing. Jump to a moment or edit the timeline below.',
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
  select('camera').value = view ? (tracking ?? presetOf(view, orientation(), axis()) ?? 'custom') : 'flat'
  get('manual-camera').hidden = !!tracking
  select('move').options[0].textContent = tracking ? 'No extra motion' : 'Locked off'
  get('head-controls').hidden = select('mechanism').value !== 'pivot' || (!view && !overheadArm)
  input('scout').disabled = !input('machine').checked
  select('marker-pip').disabled = get<HTMLFieldSetElement>('pip-fields').disabled = !input('scout').checked || !input('machine').checked || select('mechanism').value !== 'pivot'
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
    if (!frame && choice === 'story') position = 0
    else if (!frame && (choice === 'detail' || choice === 'arm') && strokes.length)
      position = art.contactAt(position === 1 ? 0.5 : position)
    moveCamera(presets().crane, true, choice as AutomaticView)
    return
  }
  moveCamera(
    choice === 'flat'
      ? undefined
      : Object.hasOwn(views, choice)
        ? { ...presets()[choice as keyof typeof views] }
        : view,
  )
}
for (const key of keys) {
  const range = input('view-' + key)
  range.oninput = () => moveCamera({ ...(view ?? presets().crane), [key]: range.valueAsNumber }, false)
  range.onchange = () => applySettings('camera')
}
showView()
frameFilm()
select('orientation').onchange = () => orient(select('orientation').value as Orientation)
select('drawing-axis').onchange = () => layDrawing(select('drawing-axis').value as Axis)
button('format-chip').onclick = () => orient(orientation() === 'landscape' ? 'portrait' : 'landscape')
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
  if (on) {
    showTab('stage')
    unfold(get('rack-controls'))
  }
  resetLift()
  toggle('inspect', on)
  button('inspect').setAttribute('aria-expanded', String(on))
  get('settings').hidden = !on
  if (on) {
    if (!strokes.length) position = (0.52 * art.lead) / art.duration
    else if (position === 1 || !art.pivot || (art.pivot.extension === undefined && art.pivot.z > 0 && position * art.duration >= art.lead))
      position = art.contactAt(position === 1 ? 0.52 : position)
    stop()
  }
}
button('inspect').onclick = () => {
  inspect(!inspecting)
  draw(position)
  if (matchMedia('(max-width:760px)').matches) {
    if (inspecting)
      panels.scrollTop += get('machine-title').getBoundingClientRect().top - panels.getBoundingClientRect().top - 10
    else panels.scrollTop = 0
  }
  refresh()
}
button('lift').onclick = () => {
  stop()
  if (!pressed('lift') && art.pivot && art.pivot.extension === undefined && art.pivot.z > 0) position = art.contactAt(position)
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
let drawingGesture: GestureName | undefined
const gesture = select('gesture')
for (const name of Object.keys(gestureWidths) as GestureName[]) {
  const option = new Option(name[0].toUpperCase() + name.slice(1), name)
  const mark = guideStroke(name, [], 1)
  option.dataset.pour = String(mark.action === 'pour')
  if (mark.grip) option.dataset.grip = mark.grip
  gesture.add(option)
}
gesture.onchange = () => {
  const kind = gesture.value as GestureName
  if (kind) {
    const mark = guideStroke(kind, [], 1)
    select('contact').value = mark.action ?? mark.tool
    tip = mark.tip ?? 'stylus'
    input('size').valueAsNumber = gestureWidths[kind]
    input('pressure').valueAsNumber = Math.max(...mark.expression!.pressure!) * 100
    input('clump').checked = false
  }
  showTool()
}
const brushes = document.querySelectorAll<HTMLButtonElement>('[data-tool]')
function showTool(preset?: Recipe) {
  for (const option of gesture.options) option.disabled = !bare && option.dataset.pour === 'true'
  if (!inking || gesture.selectedOptions[0]?.disabled) gesture.value = ''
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
  get('pour-material-field').hidden = action !== 'pour'
  const fixedNozzle = !!gesture.selectedOptions[0]?.dataset.grip
  const hint = hints[gesture.value as GestureName]
  get('gesture-hint').hidden = !hint
  get('gesture-hint').textContent = hint ?? ''
  get('clump-option').hidden = action !== 'pour' || fixedNozzle
  get('nozzle-control').hidden = action !== 'pour' || fixedNozzle || input('clump').checked
  select('nozzle').value = toolFor({ tool: 'finger', action: 'pour', radius: input('size').valueAsNumber / 2 })
  get('brushes').hidden = action !== 'finger'
  get('pressure-control').hidden = action === 'blend' && !gesture.value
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
    gesture.value = ''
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
  gesture.value = ''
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
  select('pour-material').value = lastStroke.material ?? ''
  input('clump').checked = !!lastStroke.clump
  select('contact').value = lastStroke.action ?? lastStroke.tool
  input('size').valueAsNumber = lastStroke.radius * 2
  const profile = lastStroke.expression?.pressure
  input('pressure').valueAsNumber = (profile?.length ? Math.max(...profile) : lastStroke.pressure ?? 1) * 100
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
  if (image) showTab('photo')
  refresh()
  button('remove').hidden = get('guide-controls').hidden = !guide
  updateRange(input('opacity'))
  get('opacity-value').textContent = input('opacity').value + '%'
  draw(1, true)
  stop()
  markPhoto()
}
let original: HTMLImageElement | undefined
let planner: Worker | undefined
const method = select('image-mode')
// During a sequence of photo transformations the last fitted picture
// distinguishes a feature to keep from a feature still to be drawn.
// Undo and redo restore the stroke array. No photo data goes into the film.
const performed = new WeakMap<Stroke[], Uint8ClampedArray>()
const palette = select('image-palette')
const provider = select('image-provider')
const models = modelPicker()
const board = storyboard({
  draw(film) {
    startComposition(film.strokes, film.story ? undefined : film.shots, film.story)
    showTab('draw')
    unfold(get('scene-list'))
  },
  opening: stop,
})
sequenceEditor((marks, title, still) => void board.drawStrokes(marks, title, still))
button('storyboard-open').onclick = () => board.open()
button('shelf-all').onclick = () => board.open()
button('scenes-board').onclick = () => board.open(compositionId(strokes))
button('keep-film').onclick = async () => {
  const control = button('keep-film')
  control.disabled = true
  try {
    await board.keep(strokes, drawingTitle(), story)
    get('status').textContent = 'Saved to My compositions.'
  } catch {
    get('status').textContent = 'Could not save this film. Check browser storage.'
  }
  control.disabled = false
}
const direction = get<HTMLTextAreaElement>('image-brief')
const photoRecords = new WeakMap<
  HTMLImageElement,
  Promise<{ id: string; plan?: PhotoPlan; fit?: PhotoFit } | undefined>
>()
let lastPlan: PhotoPlan | undefined
let directing: AbortController | undefined
let reviewing: AbortController | undefined
function showPlan(plan?: PhotoPlan) {
  lastPlan = plan
  get('image-saved').hidden = !plan
  button('reuse-mono').hidden = (plan?.answer.artist?.palette ?? 'mono') === 'mono'
  get('image-summary').textContent = plan
    ? (plan.provider === 'claude' ? 'Claude' : 'Codex') +
      (plan.model ? ' · ' + models.label(plan.provider, plan.model) : '') +
      ' · ' +
      plan.answer.message
    : ''
}
const analysis = get('image-analysis')
let guidance: Guidance | undefined
// The fitted photo and its sand, in glass pixels for the planner. The
// panel and the director see both upright, as the camera films them.
const source = document.createElement('canvas')
const result = document.createElement('canvas')
result.width = cols
result.height = rows
const shownSource = get<HTMLCanvasElement>('source-image')
const shownResult = get<HTMLCanvasElement>('sand-image')
// Copy a picture in glass pixels upright for this drawing's axis. Along
// the tray, the glass is turned a quarter clockwise.
function upright(from: HTMLCanvasElement, to: HTMLCanvasElement, along = axis() === 'along') {
  const w = along ? from.height : from.width,
    h = along ? from.width : from.height
  if (to.width !== w || to.height !== h) {
    to.width = w
    to.height = h
  } else to.getContext('2d')!.clearRect(0, 0, w, h)
  const c = to.getContext('2d')!
  c.save()
  if (along) {
    c.translate(w, 0)
    c.rotate(Math.PI / 2)
  }
  c.drawImage(from, 0, 0)
  c.restore()
  return to
}
function showSand() {
  art.copyDrawing(result)
  upright(result, shownResult)
}
const report = get('image-report')
const convert = button('convert-image')
const setting = (name: string) => input('image-' + name).valueAsNumber / 100
function showAnalysis(maps: Guidance, along = axis() === 'along') {
  guidance = maps
  const canvas = document.createElement('canvas')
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
  upright(canvas, get<HTMLCanvasElement>('image-map'), along)
  analysis.hidden = false
}

// What the selected method does, and who it talks to.
function describeMethod() {
  const director = method.value === 'director'
  const performing = method.value === 'performance'
  button('append-image').hidden = director || !bare || !strokes.length
  const continuing = !button('append-image').hidden
  convert.textContent = director ? 'Generate drawing & story' : continuing ? 'Replace drawing' : 'Create drawing'
  convert.classList.toggle('primary', !continuing)
  convert.classList.toggle('bordered', continuing)
  button('append-image').classList.toggle('primary', continuing)
  get('image-method').textContent =
    (director
      ? 'Sends the photo, your direction and scene settings to ' + provider.selectedOptions[0].text + ' to plan the drawing and camera.'
      : performing
        ? 'Works on this device. The arm spreads the Stage sand, carves light and rolls the grains into new shapes.'
        : method.value === 'ai'
          ? 'Finds the subject and contours on this device.'
          : 'Matches light and shade on this device.') + (continuing
        ? ' Transform keeps the film and reshapes its sand. Replace starts over. You can undo either choice.'
        : ' Replaces the drawing in one undoable step.')
}
provider.addEventListener('change', describeMethod)
function prepareImage() {
  if (!original) return
  guidance = undefined
  analysis.hidden = true
  const director = method.value === 'director'
  const performing = method.value === 'performance'
  get('image-performance').hidden = !performing
  get('image-sands').hidden = performing
  palette.querySelector<HTMLOptionElement>('[value=auto]')!.disabled = !director
  if (!director && !performing && palette.value === 'auto') palette.value = 'mono'
  get('image-director').hidden = !director
  get('image-manual').hidden = director || performing
  describeMethod()
  fitPhoto(source, axis())
  upright(source, shownSource)
}
// The trimmed photo's width over its height.
function photoAspect() {
  if (!original) return 1
  return original.naturalWidth / Math.max(1, original.naturalHeight)
}
// Fit the trimmed photo onto the planner's grid of the glass and extend its
// nearby shapes into the margins. Along the tray, the photo is fitted
// upright to a turned grid, then laid on the glass with its top to the left.
function fitPhoto(target: HTMLCanvasElement, lie: Axis) {
  if (!original) return
  const classic = method.value === 'classic'
  const wGrid = classic ? cols : aiCols
  const hGrid = classic ? rows : aiRows
  const along = lie === 'along'
  const upright = along ? document.createElement('canvas') : target
  const boxW = along ? hGrid : wGrid,
    boxH = along ? wGrid : hGrid
  upright.width = boxW
  upright.height = boxH
  // Keep resampling consistent when the same trim is used for another
  // palette. Repeated readbacks can otherwise switch canvas backends.
  const c = upright.getContext('2d', { willReadFrequently: true })!
  const trim = setting('crop')
  const w = original.naturalWidth,
    h = original.naturalHeight
  const scale = Math.min(boxW / w, boxH / h)
  const fittedWidth = Math.max(1, Math.round(w * scale))
  const fittedHeight = Math.max(1, Math.round(h * scale))
  c.fillStyle = 'white'
  c.fillRect(0, 0, boxW, boxH)
  c.imageSmoothingQuality = 'high'
  c.drawImage(
    original,
    w * trim,
    h * trim,
    w * (1 - 2 * trim),
    h * (1 - 2 * trim),
    Math.floor((boxW - fittedWidth) / 2),
    Math.floor((boxH - fittedHeight) / 2),
    fittedWidth,
    fittedHeight,
  )
  const image = c.getImageData(0, 0, boxW, boxH)
  extendEdges(image.data, boxW, boxH, fittedWidth, fittedHeight)
  c.putImageData(image, 0, 0)
  if (!along) return
  target.width = wGrid
  target.height = hGrid
  const glass = target.getContext('2d', { willReadFrequently: true })!
  glass.save()
  glass.translate(0, hGrid)
  glass.rotate(-Math.PI / 2)
  glass.drawImage(upright, 0, 0)
  glass.restore()
  upright.width = 0
}
function busyPhoto(busy: boolean) {
  button('film-review').disabled = busy || !strokes.length || inking
  button('append-image').disabled = busy
  convert.disabled = button('reuse-plan').disabled = button('reuse-mono').disabled = button('review-cut').disabled = busy
  button('cancel-image').hidden = !busy
  button('close-image').disabled = button('trace').disabled = busy
  palette.disabled = busy
  direction.disabled = busy
  provider.disabled = select('image-model').disabled = busy
}
function cancelPlan() {
  directing?.abort()
  directing = undefined
  reviewing?.abort()
  reviewing = undefined
  planner?.terminate()
  planner = undefined
  busyPhoto(false)
}
function changed() {
  cancelPlan()
  get('image-review').hidden = true
  photoDrawing = undefined
  result.getContext('2d')!.clearRect(0, 0, result.width, result.height)
  shownResult.getContext('2d')!.clearRect(0, 0, shownResult.width, shownResult.height)
  report.textContent = ''
}
for (const range of document.querySelectorAll<HTMLInputElement>('#image-tools input[type=range]')) {
  const label = range.parentElement!.querySelector('output')!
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
palette.onchange = changed
select('image-pace').onchange = changed
select('image-passes').onchange = changed
input('image-reveal').onchange = changed
// Highlight the photo open in Photo to sand, or else the tracing guide.
let marking = 0
function markPhoto() {
  const mark = ++marking
  const image = original ?? guide
  const records = image && photoRecords.get(image)
  if (!records) return library.select()
  void records.then(photo => mark === marking && library.select(photo?.id, original ? 'convert' : 'trace'))
}
// A small copy of the sand result for the library.
function sandPreview(from: HTMLCanvasElement) {
  const copy = document.createElement('canvas')
  copy.width = 160
  copy.height = Math.round((160 * from.height) / from.width)
  copy.getContext('2d')!.drawImage(from, 0, 0, copy.width, copy.height)
  return copy.toDataURL('image/webp', 0.8)
}
function closePhoto() {
  original = undefined
  guidance = undefined
  get<HTMLCanvasElement>('image-map').width = 0
  get('image-tools').hidden = true
  source.width = 0
  changed()
  markPhoto()
}
button('close-image').onclick = closePhoto
button('cancel-image').onclick = () => {
  cancelPlan()
  report.textContent = 'Cancelled. Your drawing is unchanged.'
}
button('next-photo').onclick = () => {
  if (pointer !== undefined) return
  stop()
  if (inking) leaveDrawing()
  if (method.value === 'director') method.value = 'ai'
  if (original) closePhoto()
  showTab('photo')
  input('photo').click()
}
button('append-image').onclick = () => {
  if (bare && strokes.length && method.value !== 'director') createDrawing(undefined, undefined, axis(), true)
}
convert.onclick = () => method.value === 'director' ? void generatePhoto() : createDrawing()
function reusePlan(oneSand: boolean) {
  if (!lastPlan) return
  const trim = input('image-crop')
  if (trim.valueAsNumber !== lastPlan.crop) {
    trim.valueAsNumber = lastPlan.crop
    trim.dispatchEvent(new Event('input'))
  }
  // Rebuild the same composition locally without overwriting its original palette.
  const answer = oneSand ? respectPalette(lastPlan.answer, 'mono', true) : lastPlan.answer
  palette.value = answer.artist?.palette ?? 'mono'
  direction.value = lastPlan.direction
  createDrawing({ ...answer, changes: keepPip(answer.changes, studioScene().controls) }, undefined, lastPlan.axis ?? 'across')
}
button('reuse-plan').onclick = () => reusePlan(false)
button('reuse-mono').onclick = () => reusePlan(true)

async function generatePhoto() {
  if (!original || controller || planner || directing || pointer !== undefined) return
  const request = new AbortController()
  directing = request
  const current = strokes, edit = story
  const scene = studioScene()
  const plan = {
    direction: direction.value.trim(),
    ...chosenModel(),
    crop: input('image-crop').valueAsNumber,
    // The director places regions on the photo as it is shown, upright.
    axis: axis(),
  }
  busyPhoto(true)
  report.textContent =
    provider.selectedOptions[0].text +
    (plan.model ? ' · ' + models.label(plan.provider, plan.model) : '') +
    ' is planning the drawing and performance…'
  try {
    const proposal = await requestStudio({
      provider: plan.provider,
      model: plan.model,
      intent: 'generate',
      question: 'Direct a new sand film of this fitted photo. Return the artist plan, optional Mica performance, marks and setting changes. Story cut handles the camera. ' +
        'Use the ' + scene.photoPalette + ' palette. ' +
        (scene.photoPalette !== 'mono' && scene.photoPalette !== 'auto' ? 'Set the table light to suit the sands. '
          : scene.userChoseSand ? 'Keep the Look sand the user chose and set the table light to suit it. '
            : 'Choose the one sand whose colour this subject is known by and set the table light to suit it. ') +
        'Build shadows with depth and carve out the light. ' +
        (plan.direction ? 'The user\'s brief: ' + plan.direction : 'There is no brief beyond the photo.'),
      scene: generationScene(scene),
      history: [],
      attachment: 'photo',
      image: thumbnail(shownSource),
    }, request.signal)
    if (directing !== request) return
    if (current !== strokes || story !== edit || controller || pointer !== undefined ||
      JSON.stringify(scene) !== JSON.stringify(studioScene()))
      throw Error('The scene changed. Generate again when ready.')
    if (!proposal.artist) throw Error('The provider returned no drawing plan.')
    const answer = automaticStory(respectPalette(proposal, scene.photoPalette, scene.userChoseSand), scene.cameraAvailable)
    directing = undefined
    answer.changes = dialFirst(keepPip(answer.changes, scene.controls), scene.controls)
    createDrawing(answer, { ...plan, answer })
  } catch (error) {
    if (directing !== request) return
    cancelPlan()
    report.textContent = (error as Error).message + ' Retry or choose Local AI.'
  }
}
// seen is the axis the photo was shown on when the proposal was made.
function createDrawing(proposal?: Answer, plan?: PhotoPlan, seen: Axis = plan?.axis ?? axis(), append = false) {
  if (!original || pointer !== undefined || controller || planner || directing) return
  stop()
  const current = strokes, edit = story
  const scene = studioScene()
  let edits: ReturnType<typeof prepareEdits> | undefined
  try {
    edits = proposal && prepareEdits(proposal, scene, seen)
  } catch (error) {
    cancelPlan()
    report.textContent = (error as Error).message
    return
  }
  if (proposal?.artist) {
    for (const key of ['detail', 'contrast', 'texture', 'relief'] as const) {
      const range = input('image-' + key)
      range.valueAsNumber = Math.round(proposal.artist[key])
      range.dispatchEvent(new Event('input'))
    }
    select('image-passes').value = String(proposal.artist.passes)
  }
  const options = {
    palette: scene.photoPalette,
    previous: append ? current : undefined,
    marks: edits?.marks,
    material: (edits?.changes.material as Material | undefined) ?? settings().material,
    regions: edits?.regions,
    passes: Number(select('image-passes').value),
    reveal: input('image-reveal').checked,
    detail: setting('detail'),
    contrast: setting('contrast'),
    texture: setting('texture'),
    relief: setting('relief'),
  }
  const performing = method.value === 'performance' && !proposal
  const ai = method.value !== 'classic' && !performing
  const methodName = performing ? 'Sand performance' : proposal?.artist ? 'AI Director' : ai ? 'Local AI' : 'Classic'
  // A plan that lays the drawing on the other axis is drawn from the photo
  // fitted that way. The axis itself changes with the rest of the plan.
  const lie = (edits?.changes['drawing-axis'] as Axis | undefined) ?? axis()
  const fitted = lie === axis() ? source : document.createElement('canvas')
  if (fitted !== source) fitPhoto(fitted, lie)
  const maps = fitted === source ? guidance : undefined
  const pixels = fitted.getContext('2d')!.getImageData(0, 0, fitted.width, fitted.height).data
  const frame = performing ? pixels.slice() : undefined
  if (fitted !== source) fitted.width = 0
  const worker = new Worker(new URL('../photo/photo.worker.ts', import.meta.url), { type: 'module' })
  planner = worker
  busyPhoto(true)
  report.textContent = performing ? 'Rehearsing the sweeps and cuts…'
    : ai && !guidance ? 'Finding the subject and contours…' : 'Testing pours and carving…'
  worker.onerror = () => {
    if (planner !== worker) return
    cancelPlan()
    report.textContent = performing ? 'Could not plan the performance. Try a shorter scene.'
      : 'Could not plan the drawing. Try fewer passes.'
  }
  worker.onmessage = ({ data }: MessageEvent<PhotoReply>) => {
    if (planner !== worker) return
    if ('hand' in data) return
    if ('guidance' in data) {
      showAnalysis(data.guidance, lie === 'along')
      if (original) {
        const currentGuidance = data.guidance
        void photoRecords.get(original)?.then(photo => {
          if (!photo?.fit || photo.fit.refined) return
          const refined = refineSandFit(photo.fit, currentGuidance)
          photo.fit = refined
          return library.saveFit(photo.id, refined)
        })
      }
      report.textContent = 'Testing pours and carving along the contours…'
      return
    }
    cancelPlan()
    if ('error' in data) {
      report.textContent = data.error
      return
    }
    if (current !== strokes || edit !== story || pointer !== undefined || controller ||
      JSON.stringify(scene) !== JSON.stringify(studioScene())) {
      report.textContent = 'Settings changed. Create the drawing again when ready.'
      return
    }
    if (!data.strokes.length) {
      report.textContent = append ? 'The tray already matches this photo at this level of detail.'
        : 'No dark marks detected. Try less contrast or a darker image.'
      return
    }
    if (guide) showGuide()
    art.configure(settings())
    saveSettings()
    replace({
      strokes: append ? appendScene(current, data.strokes) : data.strokes,
      bare: true,
      controls: edits?.changes,
      story: append ? { ...edit, subject: data.subject, attention: undefined } : { attention: ai && guidance ? attentionMap(guidance) : undefined, subject: data.subject },
    })
    photoDrawing = strokes
    if (frame) performed.set(strokes, frame)
    showSand()
    const applied = proposal?.shots.length && applyDirection(proposal)
    const made = original && photoRecords.get(original)
    if (made) {
      const output = {
        method: methodName,
        strokes: strokes.length,
        seconds: art.duration,
        thumbnail: sandPreview(shownResult),
        created: Date.now(),
      }
      void made.then(photo => photo && library.saveOutput(photo.id, output))
    }
    const accent = data.accentRegion === undefined ? undefined : options.regions?.[data.accentRegion].material
    if (plan && original) {
      // Save only the accent that made it onto the glass. A suggestion
      // rejected for weak colour should not reappear in a follow-up edit.
      const artist = plan.answer.artist
      if (artist?.palette === 'auto') {
        if (!accent) artist.palette = 'mono'
        artist.regions = artist.regions.map((r, i) => i === data.accentRegion ? r : { ...r, material: null })
      }
      showPlan(plan)
      void photoRecords.get(original)?.then(photo => {
        if (!photo) return
        photo.plan = plan
        return library.savePlan(photo.id, plan)
      })
    }
    const sands = scene.photoPalette === 'full' ? 'Colour match' : scene.photoPalette === 'natural' ? 'Natural'
      : scene.photoPalette === 'duo' ? 'Duotone' : materials[options.material] + (accent ? ' + ' + materials[accent] : '')
    report.textContent =
      (append ? 'Added scene ' + art.scenes.length + ' · ' : '') +
      methodName + ' · ' +
      sands + ' · ' +
      strokes.length.toLocaleString() +
      ' strokes · ' +
      (performing ? formatTime(art.duration) : Math.ceil(art.duration / 60) + ' min') +
      ' at natural speed. Press Replay to watch.' +
      (proposal?.shots.length ? (applied ? ' Story edits applied.' : ' No matching camera interval.') : '')
    get('image-tools').scrollIntoView({ block: 'nearest' })
  }
  if (performing) {
    const hand = {
      seconds: Number(select('image-pace').value), contrast: 1.1,
      previous: options.previous, before: append ? performed.get(current) : undefined,
    }
    worker.postMessage({ pixels, hand, single: true, ai: false }, [pixels.buffer])
  } else worker.postMessage({ pixels, options, ai, guidance: maps }, [pixels.buffer])
}
function applyDirection(answer: Answer) {
  if (!strokes.length || select('camera').disabled) return false
  stop()
  if (tracking !== 'story' || inspecting) moveCamera(presets().crane, true, 'story')
  const markers = directShots(art.score, art.shots ?? [], answer.shots)
  if (!markers) return false
  story = { ...story, markers }
  art.configure(settings())
  draw(position)
  save()
  saveSettings()
  return true
}

// The local timeline and the optional director see the same delivery crop.
function reviewSource() {
  const format = chosenFormat(), area = crop(format, orientation()), picture = orientations[orientation()]
  const score = art.score
  const toScreen = (at: number) => screenTime(at)
  const cuts = art.shots ?? []
  const film: Film = {
    runtime: runtime(),
    firstSand: toScreen(score.firstContact / duration()),
    // The pulled-back Reveal shot, or the last contact without one.
    reveal: toScreen(art.shots?.find(c => c.name === 'Reveal')?.start ??
      Math.min(1, (score.firstContact + (score.samples.at(-1)?.t ?? 0)) / duration())),
    outlines: art.outlines,
    holds: art.scenes.slice(0, -1).map(s => ({ title: s.title, from: toScreen(s.from), to: toScreen(s.until) })),
    shots: cuts.map(c => ({ name: c.name, label: c.insert, continuous: followsStory(c), from: toScreen(c.start), to: toScreen(c.end), ...(c.pip && { pip: c.pip }) })),
    beats: timing?.beats ?? [],
  }
  // Where sand was drawn, in glass pixels. Empty glass may leave the frame.
  const bounds = [width, height, 0, 0]
  for (const { points, radius } of strokes)
    for (const [x, y] of points) {
      bounds[0] = Math.min(bounds[0], x - radius)
      bounds[1] = Math.min(bounds[1], y - radius)
      bounds[2] = Math.max(bounds[2], x + radius)
      bounds[3] = Math.max(bounds[3], y + radius)
    }
  if (bounds[2] <= bounds[0]) bounds.splice(0, 4, 0, 0, width, height)
  bounds.splice(0, 4, Math.max(0, bounds[0]), Math.max(0, bounds[1]), Math.min(width, bounds[2]), Math.min(height, bounds[3]))
  function measure(player: typeof art) {
    const { camera, pivot } = player
    const frame: Pick<Frame, 'drawing' | 'pip'> & { eyes?: Box } = {}
    const local = (u: number, v: number) => ({
      x: (u * picture.width - area.x) / area.width,
      y: (v * picture.height - area.y) / area.height,
    })
    if (camera) {
      if (pivot?.scout) {
        const visor = visorInFrame(camera, pivot, pivot.scout.lift)
        if (visor) {
          const span = (visor.width * picture.width) / area.width
          frame.pip = { ...local(visor.x, visor.y), width: span }
          const { x, y } = visor.eyes ? local(...visor.eyes) : frame.pip
          const w = span * 0.38, h = w * 0.45 * area.width / area.height
          frame.eyes = [x - w, y - h, x + w, y + h]
        }
      }
      let seen = 0, count = 0
      const box: [number, number, number, number] = [1, 1, 0, 0]
      for (let gx = 0; gx <= 6; gx++)
        for (let gy = 0; gy <= 4; gy++) {
          count++
          const at = inFrame(camera, bounds[0] + ((bounds[2] - bounds[0]) * gx) / 6, bounds[1] + ((bounds[3] - bounds[1]) * gy) / 4)
          if (!at) continue
          const p = local(...at)
          if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) seen++
          box[0] = Math.min(box[0], p.x)
          box[1] = Math.min(box[1], p.y)
          box[2] = Math.max(box[2], p.x)
          box[3] = Math.max(box[3], p.y)
        }
      frame.drawing = { visible: seen / count, box }
    }
    return frame
  }
  return { format, area, picture, film, cuts, measure }
}

button('film-review').onclick = async () => {
  if (!strokes.length || inking || controller || reviewing || planner || directing || pointer !== undefined) return
  stop()
  if (inspecting) {
    inspect(false)
    draw(position)
  }
  const { format, film, measure } = reviewSource()
  button('film-review').disabled = true
  try {
    const targets: SceneTarget[] = art.scenes.map(({ title, reveal, from, brief }) => ({
      title, time: screenTime(reveal), revealStart: screenTime(from), required: sceneDescription(brief?.required ?? title), unwanted: brief?.unwanted ?? '',
    }))
    if (!targets.length) {
      const title = drawingTitle()
      targets.push({
        title, time: Math.max(0, film.runtime - 0.05), revealStart: film.reveal,
        required: study === 'crescent' ? 'A crescent moon with two stars' : sceneDescription(recipe || study ? title : ''),
        unwanted: 'A drawing tool covering the artwork',
        outline: study === 'crescent' ? 'A crescent moon without stars' : undefined,
      })
    }
    const time = await reviewTimeline({ film, targets, format, measure, setup: settings(), strokes, timing, art, playhead })
    if (time !== undefined) seekScreen(time)
  } finally {
    button('film-review').disabled = false
  }
}

// Render the moments the director should see. Each frame is measured in
// the delivered crop, then the editor returns to where it was.
async function shootRushes(signal: AbortSignal) {
  stop()
  if (inking) leaveDrawing()
  if (inspecting) inspect(false)
  resetLift()
  const back = position, backTime = playhead
  const { format, area, picture, film, cuts, measure } = reviewSource()
  const kx = canvas.width / picture.width, ky = canvas.height / picture.height
  const frames: Frame[] = [], cells: Parameters<typeof contactSheet>[0] = [], faces: typeof cells = []
  try {
    for (const [i, moment] of moments(film).entries()) {
      if (signal.aborted) throw Error('Cancelled.')
      report.textContent = 'Rendering rushes for the director · ' + (i + 1) + '…'
      draw(timing?.sourceAt(moment.time) ?? moment.time / duration(), false, undefined, moment.time)
      const shot = cuts.findLast(c => c.start <= position)?.name ?? ''
      const frame: Frame = { ...moment, n: i + 1, shot }
      const { camera, pivot } = art
      Object.assign(frame, measure(art))
      frames.push(frame)
      const still = document.createElement('canvas')
      still.width = 270
      still.height = Math.round((270 * area.height) / area.width)
      still.getContext('2d')!.drawImage(canvas, area.x * kx, area.y * ky, area.width * kx, area.height * ky, 0, 0, still.width, still.height)
      const label = '#' + frame.n + ' ' + formatTime(moment.time) + ' ' + (moment.kind === 'shot' ? shot : moment.label)
      cells.push({ image: still, width: still.width, height: still.height, label })
      if (moment.kind === 'pip' && frame.pip && camera && pivot?.scout) {
        const visor = visorInFrame(camera, pivot, pivot.scout.lift)!
        const side = Math.max(160, 3.2 * visor.width * picture.width) * kx
        const face = document.createElement('canvas')
        face.width = face.height = 240
        face.getContext('2d')!.drawImage(canvas, visor.x * canvas.width - side / 2, visor.y * canvas.height - side / 2, side, side, 0, 0, 240, 240)
        faces.push({ image: face, width: 240, height: 240, label: 'Mica #' + frame.n })
      }
      // Let the panel repaint between frames.
      await new Promise(resolve => setTimeout(resolve))
    }
  } finally {
    draw(back, back === 1, undefined, backTime)
  }
  const glass = document.createElement('canvas')
  glass.width = 480
  glass.height = Math.round((480 * height) / width)
  art.copyDrawing(glass)
  const top = upright(glass, document.createElement('canvas'))
  const scout = input('machine').checked && input('scout').checked && select('mechanism').value === 'pivot'
  const found = checks(film, frames, { vertical: format === 'vertical', scout })
  const reference = original && shownSource.width
    ? { image: shownSource, width: shownSource.width, height: shownSource.height, label: 'Reference photo' } : undefined
  return {
    image: contactSheet(cells, reference, { image: top, width: top.width, height: top.height, label: 'Finished sand · from above' }, faces),
    manifest: manifest(film, frames, found, !!reference),
    checks: found,
  }
}

async function reviewCut() {
  if (!strokes.length || controller || planner || directing || reviewing || pointer !== undefined) return
  const request = new AbortController()
  reviewing = request
  busyPhoto(true)
  get('image-review').hidden = true
  try {
    const rushes = await shootRushes(request.signal)
    const session = studioSession()
    const chosen = chosenModel()
    report.textContent = provider.selectedOptions[0].text +
      (chosen.model ? ' · ' + models.label(chosen.provider, chosen.model) : '') + ' is reviewing the rushes…'
    const answer = await requestStudio({
      ...chosen,
      question: 'Review the rendered rushes of this film and decide whether to keep it or revise the story and Mica. ' +
        (direction.value.trim() ? 'The creative brief was: ' + direction.value.trim() : ''),
      scene: JSON.stringify({
        ...session.scene,
        review: rushes.manifest,
        directorPlan: lastPlan?.answer.message,
      }),
      history: [],
      attachment: 'review',
      image: rushes.image,
    }, request.signal)
    if (reviewing !== request) return
    showReview(answer, rushes, session)
    report.textContent = get('review-actions').hidden ? 'The director would keep this cut.' : 'The director proposes a revision below.'
  } catch (error) {
    if (reviewing !== request) return
    report.textContent = request.signal.aborted ? 'Review cancelled.' : 'Review unavailable: ' + (error as Error).message
  } finally {
    if (reviewing === request) {
      reviewing = undefined
      busyPhoto(false)
    }
  }
}

function showReview(answer: Review, rushes: Awaited<ReturnType<typeof shootRushes>>, session: ReturnType<typeof studioSession>) {
  const list = (id: string, items: string[]) =>
    get(id).replaceChildren(...items.map(text => Object.assign(document.createElement('li'), { textContent: text })))
  const edits = answer.verdict === 'revise' && (answer.shots.length > 0 || answer.changes.length > 0)
  get('review-verdict').textContent = edits ? 'Revise' : 'Keep'
  get('review-message').textContent = answer.message
  list('review-notes', answer.notes.map(n => (n.frame ? '#' + n.frame + ' · ' : '') + n.note))
  list('review-checks', rushes.checks)
  get('review-changes').replaceChildren(...(edits ? proposalLines(answer) : [])
    .map(text => Object.assign(document.createElement('p'), { textContent: text })))
  get<HTMLImageElement>('review-sheet').src = rushes.image
  get('review-actions').hidden = !edits
  button('review-apply').onclick = () => {
    try {
      applyRevision(answer, session)
      get('review-actions').hidden = true
      get('review-changes').replaceChildren()
      get('review-verdict').textContent = 'Revised'
      showTab('photo')
      report.textContent = 'Revision applied. You can undo it or ask the director to check again.'
    } catch (error) {
      report.textContent = (error as Error).message
    }
  }
  get('image-review').hidden = false
  get('image-review').scrollIntoView({ block: 'nearest' })
}
button('review-dismiss').onclick = () => {
  get('review-actions').hidden = true
  get('review-changes').replaceChildren()
  report.textContent = 'Kept the current cut.'
}
button('review-cut').onclick = () => void reviewCut()

function studioScene() {
  return {
    controls: panel(elbow, chosenFormat()),
    tools,
    photoPalette: (method.value === 'performance' ? 'mono' : palette.value) as PhotoPalette,
    // Whether the user picked the Look sand by hand this session.
    userChoseSand: sandChosen,
    // Grain colours, so the director can choose sands by appearance.
    sands: sandGuide,
    drawingTool: {
      material: select('pour-material').value || null,
      contact: select('contact').value, tip, width: input('size').valueAsNumber,
      pressure: input('pressure').valueAsNumber, clump: input('clump').checked,
    },
    surface: bare ? 'layered glass' : 'prepared sand',
    // A tall photo can be laid along the tray for a vertical film.
    photoAspect: original ? Math.round(photoAspect() * 100) / 100 : null,
    cameraAvailable: !select('camera').disabled,
  }
}

// seen is the axis of the picture the proposal's positions refer to.
function prepareEdits(answer: Answer, scene: ReturnType<typeof studioScene>, seen: Axis = axis()) {
  const changes = validateChanges(scene.controls, answer.changes)
  const lie = (changes['drawing-axis'] as Axis | undefined) ?? (scene.controls['drawing-axis'].value as Axis)
  answer = framedOnGlass(answer, seen, lie, photoAspect())
  if (answer.shots.some(s => s.acting && !validBeats(s.acting)))
    throw Error('Mica needs up to four valid beats in increasing time order per shot.')
  if (answer.shots.some(s => s.angle === 'Keep' && !s.pip && !s.acting))
    throw Error('A Mica-only edit needs a reaction.')
  if (answer.shots.some(s => s.acting?.length || (s.pip && s.pip !== 'auto')) &&
    (['machine', 'scout', 'mechanism'] as const).some(id =>
      (changes[id] ?? scene.controls[id].value) !== (id === 'mechanism' ? 'pivot' : 'true')))
    throw Error('Mica reactions need the visible pivot arm and Scout enabled under Machine.')
  const layered = !!answer.artist || bare
  const marks = drawMarks(answer.marks, layered)
  const manual = Object.keys(changes).some(id => id.startsWith('view-'))
  if (layered && (changes.pour === 'true' || changes.feed))
    throw Error('The opening pour is only available on prepared sand.')
  if (manual && (changes.camera || answer.shots.length))
    throw Error('Choose manual camera settings or a camera mode in one edit.')
  if (answer.shots.length && changes.camera && changes.camera !== 'story')
    throw Error('Story inserts require the Story camera.')
  if (!scene.cameraAvailable && (changes.camera || manual || (answer.shots.length && !answer.artist)))
    throw Error('This edit requires a 3D camera.')
  if (scene.cameraAvailable && answer.shots.length) changes.camera = 'story'
  if (changes.format && changes.orientation && !fits(changes.format as Format, changes.orientation as Orientation))
    throw Error(formats[changes.format as Format].name + ' is not cut from a ' + changes.orientation + ' film.')
  return { changes, marks, regions: answer.artist?.regions }
}

// Only restore settings touched by this suggestion. Ordinary drawing undo
// should leave later manual lighting and sound choices alone.
function priorControls(changes?: Values) {
  if (!changes) return
  const current = panel(elbow, chosenFormat())
  const before: Values = {}
  for (const id of Object.keys(changes) as Control[]) {
    if (id === 'camera' || id.startsWith('view-')) {
      before.camera = current.camera.value
      if (before.camera === 'custom' && view) {
        for (const key of keys) before[`view-${key}`] = String(view[key])
      }
    } else before[id] = current[id].value
  }
  return before
}

// Set the whole batch before recomputing the film clock and redrawing.
function setControls(changes: Values) {
  // Turn the frame first, so a camera in the same edit is placed for it.
  if (changes.orientation) orient(changes.orientation as Orientation, false)
  if (changes['drawing-axis']) layDrawing(changes['drawing-axis'] as Axis, false)
  for (const id of Object.keys(changes) as Control[]) {
    const value = changes[id]!
    if (id === 'orientation' || id === 'drawing-axis') continue
    if (id === 'elbow') elbow = value as Elbow
    else if (id === 'format') {
      orient(orientationOf(value as Format, orientation()), false)
      chooseFormat(value as Format)
    } else if (id === 'artifact') {
      if (value !== 'local') builtIn = value as Artifact
      chooseObject(value === 'local')
    } else if (id === 'camera') {
      tracking = Object.hasOwn(automaticViews, value) ? value as AutomaticView : undefined
      view = value === 'flat' ? undefined : { ...(presets()[value as keyof typeof views] ?? presets().crane) }
    } else if (!id.startsWith('view-')) {
      const control = get<HTMLInputElement | HTMLSelectElement>(id)
      if (control.type === 'checkbox') (control as HTMLInputElement).checked = value === 'true'
      else control.value = value
      if (id === 'volume' || id.endsWith('-volume')) control.dispatchEvent(new Event('input'))
      if (id === 'feed' || id === 'vibration') {
        get(id + '-value').textContent = value + '%'
        updateRange(input(id))
      }
      if (id === 'glow-strength' || id === 'glow-pool') {
        control.parentElement!.querySelector('output')!.textContent = value + '%'
        updateRange(input(id))
      }
    }
  }
  for (const key of keys) {
    const value = changes[`view-${key}`]
    if (value === undefined) continue
    tracking = undefined
    view = clampView({ ...(view ?? presets().crane), [key]: Number(value) })
  }
  showView()
  showArm()
  showLight()
  showCue()
  showGlow()
  showKind(kind)
  saveSettings()
}

// What the director is told about the film it reviews, with the state a
// revision must still match when it is applied.
function studioSession() {
  const drawing = strokes
  const edit = story
  const score = art.score
  const context = studioScene()
  const scene = {
    ...context,
    ...describe(score, art.shots, position, axis()),
    camera: select('camera').value, machine: input('machine').checked && select('mechanism').value,
    material: score.material, light: settings().light, hasPhoto: !!original,
  }
  return { drawing, edit, score, context, scene }
}

// A review never carries a drawing or marks.
function applyRevision(answer: Review, { drawing, edit, score, context }: ReturnType<typeof studioSession>) {
  if (controller || planner || directing || reviewing || inking || pointer !== undefined)
    throw Error('Finish editing or exporting first.')
  if (drawing !== strokes || edit !== story || score.samples !== art.score.samples)
    throw Error('The drawing or story changed. Ask the director to review this cut again.')
  if (JSON.stringify(context) !== JSON.stringify(studioScene()))
    throw Error('Scene settings changed. Ask the director to review this cut again.')
  const { changes } = prepareEdits(answer, context)
  stop()
  inspect(false)
  remember(changes)
  setControls(changes)
  applySettings('camera')
  if (photoDrawing === strokes && position === 1) showSand()
  if (answer.shots.length && !applyDirection(answer))
    throw Error('Settings applied. No matching camera interval. Undo is available.')
}

function loadPhoto(image: HTMLImageElement) {
  original = image
  palette.value = 'mono'
  get('image-name').textContent = image.dataset.name ?? ''
  showPlan()
  // Photos found through a subject search start with its reveal brief.
  const brief = image.dataset.brief ?? ''
  direction.value = brief
  showTab('photo')
  get('image-tools').hidden = false
  input('image-crop').value = '0'
  input('image-crop').dispatchEvent(new Event('input'))
  void photoRecords.get(image)?.then(photo => {
    if (original !== image || lastPlan || !photo?.plan) return
    showPlan(photo.plan)
    if (planner || directing || direction.value !== brief || setting('crop')) return
    direction.value = photo.plan.direction
    input('image-crop').valueAsNumber = photo.plan.crop
    input('image-crop').dispatchEvent(new Event('input'))
  })
  markPhoto()
}
button('guide-to-image').onclick = () => {
  if (!guide) return
  method.value = 'director'
  loadPhoto(guide)
  get('image-tools').scrollIntoView({ block: 'nearest' })
}
button('choose-image').onclick = () => input('photo').click()
// Trace the open photo by hand instead of converting it.
button('trace').onclick = () => {
  const image = original
  if (!image) return
  closePhoto()
  showGuide(image)
  get('guide-controls').scrollIntoView({ block: 'nearest' })
}
button('remove').onclick = () => showGuide()
input('opacity').oninput = () => showGuide(guide)
input('photo').onchange = () => {
  const file = input('photo').files?.[0]
  if (file) void openPhoto(file, false)
}
const library = photoLibrary((file, trace, photo) => void openPhoto(file, trace, photo))
sourceFinder({
  openImported: (file, credit) => openPhoto(file, false, undefined, credit),
  saveImported: async (file, credit) => {
    const url = URL.createObjectURL(file)
    try {
      const image = new Image()
      image.src = url
      await image.decode()
      return !!(await library.save(file, image, credit))
    } finally {
      URL.revokeObjectURL(url)
    }
  },
})
let openingPhoto = 0
async function openPhoto(
  file: File,
  asGuide: boolean,
  photo?: { id: string; plan?: PhotoPlan; fit?: PhotoFit; credit?: PhotoCredit },
  credit?: PhotoCredit,
) {
  const opening = ++openingPhoto
  cancelPlan()
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    if (opening !== openingPhoto) return
    image.dataset.name = credit?.title || file.name
    const brief = (credit ?? photo?.credit)?.brief
    if (brief) image.dataset.brief = brief
    photoRecords.set(image, photo ? Promise.resolve(photo) : library.save(file, image, credit))
    if (asGuide) {
      closePhoto()
      showGuide(image)
    } else loadPhoto(image)
    get(asGuide ? 'guide-controls' : 'image-tools').scrollIntoView({ block: 'nearest' })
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
  const plate = plateWindow(orientation() === 'landscape')
  const hit = camera ? onGlass(camera, u, v) : [plate.x + u * plate.width - left, plate.y + v * plate.height - top]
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
    const span = (2 * from.distance * (gate(orientation()).up / from.lens)) / rect.height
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
// Profiles depend on the far tip of the completed path. Trace a
// thin, stable guide while dragging, then replay the full stroke on lift.
function previewMark() {
  const last = strokes.at(-1)!
  const preview = last.expression?.aperture || last.expression?.pitch
    ? [...strokes.slice(0, -1), { ...last, radius: Math.min(4, last.radius), pressure: 0.5, expression: undefined }]
    : strokes
  art.reset(preview, 'drag')
  draw(1, true)
}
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
    (inspecting || ((recipe || study || compositionTitle(strokes)) && !guide) || pressed('focus') || (frame && strokes.length && tracking))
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
  if (inking && recipe) {
    strokes = []
    story = {}
    art.configure(settings())
  }
  recipe = undefined
  fixed = tracking && !inking ? art.view : undefined
  study = undefined
  const choice = select('contact').value
  const action = bare && (choice === 'pour' || choice === 'lift') ? choice : undefined
  const tool = action ? 'finger' : (choice as Stroke['tool'])
  const mineral = select('pour-material').value as Material | ''
  drawingGesture = gesture.value as GestureName || undefined
  const preset = drawingGesture ? guideStroke(drawingGesture, [p], input('size').valueAsNumber / 2) : undefined
  if (preset) {
    const profile = preset.expression!.pressure!
    const gain = input('pressure').valueAsNumber / (100 * Math.max(...profile))
    preset.expression!.pressure = profile.map(p => p * gain)
    preset.pressure = profile[0] * gain
  }
  strokes = [
    ...strokes,
    {
      points: [p],
      action,
      material: action === 'pour' && mineral ? mineral : undefined,
      clump: action === 'pour' && input('clump').checked,
      tip: !action && choice === 'finger' ? tip : 'stylus',
      tool,
      pressure: tool === 'blend' ? 1 : input('pressure').valueAsNumber / 100,
      ...preset,
      radius: input('size').valueAsNumber / 2,
    },
  ]
  previewMark()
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
  previewMark()
}
canvas.onlostpointercapture = (e) => {
  if (grip?.id === e.pointerId) {
    grip = undefined
    saveSettings()
  }
  if (pointer === e.pointerId) {
    pointer = undefined
    fixed = undefined
    if (drawingGesture) {
      const group = flourish(drawingGesture, strokes.at(-1)!)
      strokes = [...strokes.slice(0, -1), ...group]
      drawingGesture = undefined
    }
    save()
    // Gesture pressure and braking depend on the complete length. Replay
    // the finished path once to replace the incremental pointer preview.
    if (strokes.at(-1)?.expression) {
      art.reset(strokes, 'replace', bare)
      draw(1, true)
      return
    }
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
// Export one film or still. Every format is cut from the vertical picture
// the preview shows, so a crop never changes the camera or the drawing.
let kind: 'video' | 'still' = 'video'
let stillAt: 'now' | 'end' = 'now'
function chosenFormat(): Format {
  const value = document.querySelector<HTMLInputElement>('input[name=format]:checked')?.value
  return value && Object.hasOwn(formats, value) && fits(value as Format, orientation())
    ? (value as Format)
    : fullFormat[orientation()]
}
function chooseFormat(format: Format) {
  for (const radio of document.querySelectorAll<HTMLInputElement>('input[name=format]')) radio.checked = radio.value === format
}
// Size the preview, guides and export choices to the film's frame.
function frameFilm() {
  select('orientation').value = shape
  select('drawing-axis').value = lay
  const { width: w, height: h } = orientations[shape]
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const landscape = shape === 'landscape'
  canvas.parentElement!.classList.toggle('landscape', landscape)
  const overlay = get('overlay')
  overlay.setAttribute('viewBox', `0 0 ${w} ${h}`)
  overlay.querySelector('.portrait-guides')!.toggleAttribute('hidden', landscape)
  overlay.querySelector('.landscape-guides')!.toggleAttribute('hidden', !landscape)
  get('format-chip').textContent = (landscape ? '16:9' : '9:16') + ` · ${w} × ${h}`
  button('guides').title = landscape ? 'YouTube player areas and crops (G)' : 'Safe zones and crops (G)'
  // Keep the chosen format when it can be cut from this frame.
  const format = chosenFormat()
  chooseFormat(format)
}
// Turn the film between vertical and landscape. A fixed camera keeps its
// named position; automatic cameras reframe every shot for the new frame.
function orient(next: Orientation, settled = true) {
  const before = shape
  select('orientation').value = next
  if (before === next) return
  shape = next
  if (view && !tracking) view = reorient(view, before, next, lay)
  frameFilm()
  showView()
  if (settled) applySettings('orientation')
}
// Lay the drawing across or along the tray. The camera moves round to
// keep it upright, and an open photo is fitted again for the next drawing.
function layDrawing(next: Axis, settled = true) {
  const before = lay
  select('drawing-axis').value = next
  if (before === next) return
  lay = next
  if (view && !tracking) view = reorient(view, shape, shape, before, next)
  if (original) {
    prepareImage()
    if (photoDrawing === strokes) showSand()
  }
  showView()
  if (settled) applySettings('drawing-axis')
}
function showKind(next: typeof kind) {
  kind = next
  button('kind-video').setAttribute('aria-selected', String(next === 'video'))
  button('kind-still').setAttribute('aria-selected', String(next === 'still'))
  get('export-video').hidden = next !== 'video'
  get('export-still').hidden = next !== 'still'
  button('copy-still').hidden = next !== 'still' || typeof ClipboardItem === 'undefined'
  get('render-label').textContent = next === 'video' ? 'Export MP4' : 'Save ' + select('still-type').value.toUpperCase()
  summarize()
}
function summarize() {
  const format = chosenFormat()
  const quality = select('quality').value as Quality
  const pace = Number(select('export-speed').value)
  const { width: w, height: h } = frameSize(format, quality)
  const { fps } = qualities[quality]
  const seconds = runtime() / pace
  input('sound').disabled = pace !== 1
  const audio = pace === 1 && input('sound').checked
  input('loudness').disabled = !audio
  get('sound-option').title = pace === 1 ? '' : 'Time-lapse films are silent. Add music in your editor.'
  const long =
    seconds > 180 && orientation() === 'portrait'
      ? ' Over three minutes: a time-lapse suits short-form feeds better.'
      : ''
  get('export-summary').textContent =
    `${formatTime(seconds)} · ${w} × ${h} · ${fps} fps · ` +
    `${audio ? 'stereo sound' + (input('loudness').checked ? ` at ${loudnessTarget} LUFS` : '') : 'silent'} · about ` +
    formatBytes(estimateBytes(w, h, fps, seconds, audio)) +
    long
  const still = formats[format]
  get('still-summary').textContent =
    (stillAt === 'now' ? 'At ' + formatTime(playhead) : 'The finished drawing') +
    ` · ${still.width} × ${still.height}` +
    (format === fullFormat[orientation()] ? '' : ' · centre crop')
  get('export-file').textContent = fileName(
    drawingTitle(),
    format,
    kind === 'video' ? 'mp4' : select('still-type').value === 'png' ? 'png' : 'jpg',
    new Date(),
    kind === 'video' && pace !== 1 ? pace + 'x' : '',
  )
  get('export-file').title = get('export-file').textContent
}
button('kind-video').onclick = () => showKind('video')
button('kind-still').onclick = () => showKind('still')
for (const id of ['still-now', 'still-end'])
  button(id).onclick = () => {
    stillAt = id === 'still-now' ? 'now' : 'end'
    button('still-now').setAttribute('aria-checked', String(stillAt === 'now'))
    button('still-end').setAttribute('aria-checked', String(stillAt === 'end'))
    summarize()
  }
for (const control of exportDialog.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select'))
  control.addEventListener('change', () => {
    // A landscape format reframes the film; feed 4:5 is cut from a vertical one.
    if (control.name === 'format') {
      const format = control.value as Format
      orient(orientationOf(format, orientation()))
      chooseFormat(format)
    }
    showKind(kind)
    if (control.id === 'export-speed' && tracking === 'story') {
      art.configure(settings())
      draw(position)
    }
    saveSettings()
  })
function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}
// Copy the visible picture, or the finished drawing, at full resolution.
function still(at: 'now' | 'end', format: Format, type: string) {
  stop()
  const back = position, backTime = playhead
  if (at === 'end') {
    if (inking) leaveDrawing()
    if (inspecting) inspect(false)
    resetLift()
    draw(1)
  }
  const picture = orientations[orientation()]
  const area = crop(format, orientation())
  const out = document.createElement('canvas')
  out.width = area.width
  out.height = area.height
  const kx = canvas.width / picture.width,
    ky = canvas.height / picture.height
  out.getContext('2d')!.drawImage(canvas, area.x * kx, area.y * ky, area.width * kx, area.height * ky, 0, 0, out.width, out.height)
  if (at === 'end') draw(back, back === 1, undefined, backTime)
  return new Promise<Blob>((resolve, reject) =>
    out.toBlob((blob) => (blob ? resolve(blob) : reject(Error('Could not encode the still.'))), 'image/' + type, 0.93),
  )
}
async function saveStill(at: 'now' | 'end') {
  const format = chosenFormat()
  const type = select('still-type').value
  try {
    const name = fileName(drawingTitle(), format, type === 'png' ? 'png' : 'jpg', new Date(), at === 'end' ? 'final' : '')
    download(await still(at, format, type), name)
    get('status').textContent = 'Still saved · ' + name
  } catch (error) {
    get('status').textContent = error instanceof Error ? error.message : 'Could not save the still.'
  }
}
button('still').onclick = () => {
  if (pointer === undefined) void saveStill('now')
}
button('copy-still').onclick = async () => {
  try {
    const image = still(stillAt, chosenFormat(), 'png')
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])
    get('status').textContent = 'Still copied to the clipboard'
  } catch {
    get('status').textContent = 'The browser did not allow copying. Save the file instead.'
  }
}
button('guides').onclick = () => {
  toggle('guides', !pressed('guides'))
  get('overlay').toggleAttribute('hidden', !pressed('guides'))
  saveSettings()
}
get('overlay').toggleAttribute('hidden', !pressed('guides'))
button('export').onclick = () => {
  if (pointer !== undefined) return
  if (!controller) {
    stop()
    if (inking) leaveDrawing()
    if (inspecting) inspect(false)
    draw(position, position === 1)
    showKind(kind)
  }
  if (!exportDialog.open) {
    exportDialog.showModal()
    void showRenders()
  }
}
button('export-close').onclick = () => exportDialog.close()
button('export-cancel').onclick = () => {
  if (controller) controller.abort()
  else exportDialog.close()
}
get('help').onclick = () => get<HTMLDialogElement>('keys').showModal()
get('keys').querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => get<HTMLDialogElement>('keys').close()
for (const dialog of document.querySelectorAll('dialog'))
  dialog.addEventListener('click', (event) => {
    // A click on the backdrop closes the sheet unless a film is rendering.
    if (event.target === dialog && !controller) dialog.close()
  })
button('render').onclick = () => {
  if (kind === 'still') {
    void saveStill(stillAt).then(() => exportDialog.close())
    return
  }
  void exportVideo()
}
async function exportVideo() {
  if (controller || (!strokes.length && !art.lead) || pointer !== undefined) return
  stop()
  const film = strokes
  const emptyGlass = bare
  const format = chosenFormat()
  const quality = select('quality').value as Quality
  const pace = Number(select('export-speed').value)
  const { fps } = qualities[quality]
  const size = frameSize(format, quality)
  const shape = orientation()
  const picture = pictureSize(shape, quality)
  const scaleUp = picture.width / orientations[shape].width
  const cut = crop(format, shape)
  const area = { x: cut.x * scaleUp, y: cut.y * scaleUp, width: cut.width * scaleUp, height: cut.height * scaleUp }
  const edit = timing
  const rhythm = art.rhythm
  const seconds = Math.ceil((runtime() / pace) * fps) / fps
  const audio = pace === 1 && input('sound').checked
  const target = audio && input('loudness').checked ? loudnessTarget : undefined
  let leveled = ''
  const level = volume.valueAsNumber / 100
  const exportMix = { ...mix }
  const recordings = clips
  const soundCamera = art.soundCamera
  const score = art.score
  const backend = art.backend
  const setup = settings()
  const name = get('export-file').textContent || fileName(drawingTitle(), format, 'mp4')
  const create: CreateEngine = async (target) => {
    // Render the film's whole picture at the chosen resolution, then crop
    // it for the feed and square formats.
    const direct = format === fullFormat[shape]
    const full = direct ? target : document.createElement('canvas')
    if (!direct) {
      full.width = picture.width
      full.height = picture.height
    }
    const out = direct ? undefined : target.getContext('2d', { alpha: false })!
    if (out) out.imageSmoothingQuality = 'high'
    const playback = await replay(full, seconds * fps, backend)
    playback.configure(setup)
    playback.reset(film, 'replace', emptyGlass)
    return {
      async render(t) {
        const progress = t / seconds
        const time = progress * (edit?.seconds ?? seconds)
        playback.draw(edit ? edit.sourceAt(time) : progress, undefined, 0, undefined, { rhythm, acting: edit?.actingAt(time) })
        out?.drawImage(full, area.x, area.y, area.width, area.height, 0, 0, target.width, target.height)
      },
      dispose() {
        playback.dispose()
        if (!direct) full.width = full.height = 0
      },
    }
  }
  controller = new AbortController()
  const { signal } = controller
  main.inert = true
  const form = get<HTMLFieldSetElement>('export-form').querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
    'input, select, [role=tab], [role=radio]',
  )
  for (const control of form) control.disabled = true
  button('render').disabled = true
  button('export-cancel').textContent = 'Cancel export'
  get('export-progress').hidden = false
  get('export-error').textContent = ''
  const bar = get<HTMLProgressElement>('export-progress').querySelector('progress')!
  bar.value = 0
  const frames = Math.round(seconds * fps)
  const started = performance.now()
  let percent = -1
  const headerLabel = button('export').querySelector('span')!
  let saved: Awaited<ReturnType<typeof startRender>> | undefined
  try {
    const { encode } = await import('../export/index.ts')
    const movie: Movie = {
      duration: seconds,
      width: size.width,
      height: size.height,
      fps,
      audio: audio
        ? (length, trim) => {
            get('export-step').textContent = 'Mixing the soundtrack…'
            return renderSoundtrack(score, length, trim, level, exportMix, recordings, edit, signal, target, soundCamera).then(
              (sound) => {
                if (sound.before !== undefined && Number.isFinite(sound.before))
                  leveled = `${Math.round(sound.before)} → ${target} LUFS`
                return sound.pcm
              },
            )
          }
        : undefined,
    }
    const progress = (fraction: number) => {
      bar.value = fraction
      const done = Math.min(frames, Math.round(fraction * (frames + 1)))
      get('export-step').textContent = fraction ? `Frame ${done.toLocaleString()} of ${frames.toLocaleString()}` : 'Preparing…'
      const elapsed = (performance.now() - started) / 1000
      get('export-eta').textContent =
        fraction > 0.02 && elapsed > 3 ? 'about ' + formatTime(Math.max(1, (elapsed * (1 - fraction)) / fraction)) + ' left' : ''
      const next = Math.floor(100 * fraction)
      if (next === percent) return
      percent = next
      exporting = percent + '%'
      headerLabel.textContent = 'Exporting ' + percent + '%'
      document.title = exporting + ' · ' + drawingTitle() + ' · Lightbox'
    }
    // Stream the MP4 to browser storage where possible. Assembling a long
    // 1080p film in memory can take gigabytes and crash the tab.
    let file: Blob
    if (canSaveRenders()) {
      saved = await startRender(name)
      await encode(movie, create, progress, signal, saved.writable)
      signal.throwIfAborted()
      file = await saved.finish()
    } else file = await encode(movie, create, progress, signal)
    signal.throwIfAborted()
    if (!file.size) throw new Error('MP4 export produced an empty file.')
    download(file, name)
    get('status').textContent =
      `MP4 ready · ${size.width} × ${size.height} · ${formatBytes(file.size)}` + (leveled ? ' · sound ' + leveled : '')
    exportDialog.close()
  } catch (error) {
    await saved?.discard()
    const full = error instanceof DOMException && error.name === 'QuotaExceededError'
    const message = signal.aborted
      ? 'Export cancelled'
      : full
        ? 'Not enough browser storage for this film. Delete saved renders in Export and try again.'
        : error instanceof Error
          ? error.message
          : 'Export failed'
    get('status').textContent = message
    if (!signal.aborted) get('export-error').textContent = message
  } finally {
    main.inert = false
    controller = undefined
    exporting = ''
    for (const control of form) control.disabled = false
    button('render').disabled = false
    button('export-cancel').textContent = 'Cancel'
    get('export-progress').hidden = true
    headerLabel.textContent = 'Export'
    showKind(kind)
    refresh()
    void showRenders()
  }
}
// Each render stays in browser storage after it downloads. List them so
// they can be downloaded again or deleted, rather than filling the disk.
async function showRenders() {
  if (!canSaveRenders()) return
  let renders: Render[]
  try {
    renders = await listRenders()
  } catch (error) {
    console.error('Could not list saved renders', error)
    return
  }
  const act = (label: string, run: () => Promise<unknown>, failure: string) => {
    const control = document.createElement('button')
    control.type = 'button'
    control.className = 'link ' + label.toLowerCase()
    control.textContent = label
    control.onclick = async () => {
      control.disabled = true
      try {
        await run()
      } catch (error) {
        console.error(failure, error)
        get('status').textContent = failure
      }
      control.disabled = false
    }
    return control
  }
  get('renders-list').replaceChildren(
    ...renders.map((render) => {
      const row = document.createElement('li')
      const name = document.createElement('span')
      name.className = 'name'
      name.textContent = name.title = render.name
      const meta = document.createElement('small')
      meta.textContent =
        formatBytes(render.size) +
        ' · ' +
        new Date(render.created).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
      row.append(
        name,
        meta,
        act('Download', async () => download(await renderFile(render), render.name), 'Could not read the saved render.'),
        act('Delete', () => deleteRender(render).then(showRenders), 'Could not delete the saved render.'),
      )
      return row
    }),
  )
  const total = renders.reduce((sum, render) => sum + render.size, 0)
  get('renders-usage').textContent = renders.length
    ? `${renders.length} · ${formatBytes(total)}`
    : ''
  get('renders').hidden = !renders.length
}
button('renders-clear').onclick = async () => {
  const control = button('renders-clear')
  control.disabled = true
  try {
    await deleteAllRenders()
  } catch (error) {
    console.error('Could not delete saved renders', error)
    get('status').textContent = 'Could not delete the saved renders.'
  }
  control.disabled = false
  await showRenders()
}
// Also sweeps up anything a crashed or closed tab left half-written.
void showRenders()
// Drop a photo anywhere to plan a drawing from it.
let dragging = 0
const dropLayer = get('drop')
const files = (event: DragEvent) => [...(event.dataTransfer?.items ?? [])].some((item) => item.kind === 'file')
window.addEventListener('dragenter', (event) => {
  if (!files(event) || main.inert) return
  event.preventDefault()
  dragging++
  dropLayer.hidden = false
  get('photo-drop').classList.add('over')
})
window.addEventListener('dragover', (event) => {
  if (files(event)) event.preventDefault()
})
window.addEventListener('dragleave', () => {
  if (--dragging > 0) return
  dragging = 0
  dropLayer.hidden = true
  get('photo-drop').classList.remove('over')
})
window.addEventListener('drop', (event) => {
  dragging = 0
  dropLayer.hidden = true
  get('photo-drop').classList.remove('over')
  const file = [...(event.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/'))
  if (!files(event)) return
  event.preventDefault()
  if (!file || main.inert || pointer !== undefined) {
    if (!file) get('status').textContent = 'Drop a PNG or JPEG photo.'
    return
  }
  void openPhoto(file, false)
})
button('ink-done').onclick = () => button('ink').click()
// Paint each example as a small plan of its strokes.
for (const name of examples) paintThumb(document.querySelector(`[data-thumb=${name}]`)!, pattern({ ...firstDrawing, pattern: name }), false)
paintThumb(document.querySelector('[data-thumb=valley]')!, valley(), true)
paintThumb(document.querySelector('[data-thumb=crescent]')!, crescent(), true)
paintThumb(document.querySelector('[data-thumb=night-watch]')!, nightWatch()[0].strokes, true)
paintThumb(document.querySelector('[data-thumb=lotus]')!, lotus(), true)
paintThumb(document.querySelector('[data-thumb=breaker]')!, breaker(), true)
paintThumb(document.querySelector('[data-thumb=performance]')!, performanceScenes()[0].strokes, true)
const autoplay = !restored && !reducedMotion.matches
art.configure(settings())
art.reset(strokes, 'replace', bare, rehearsal)
rehearsal = undefined
draw(autoplay ? 0 : cameraPreview())
stop()
refresh()
ready = true
main.inert = false
// The storyboard opens once the page can take input.
button('storyboard-open').disabled = false
if (autoplay) play()

import '../style.css'
import './lightbox.css'
import { createIcons, Undo2, Redo2, Download, Hand, Wind, Fingerprint, SkipBack, Volume2, VolumeX } from 'lucide'
import type { CreateEngine } from '../contract.ts'
import { rake } from '../shots.ts'
import { replay, type FilmSettings } from './replay.ts'
import { materials, type Material } from './film.ts'
import { settlingTime } from './sweeps.ts'
import { width, height, type Stroke, type Point } from './sand.ts'
import { paris } from './paris.ts'
import { river } from './river.ts'
import { artifacts, type Artifact, left, top } from './stage.ts'
import { readModel, type TableModel } from './model.ts'
import { canShowHand } from './hand.ts'
import { lightboxAudio } from './foley.ts'
import { FilmMonitor } from './monitor.ts'
import { sandLevel } from '../audio/track.ts'

document.title = 'Lightbox · Sand Studio'
document.body.className = 'art'
const options = (choices: Record<string, string>) =>
  Object.entries(choices)
    .map(([value, name]) => `<option value="${value}">${name}</option>`)
    .join('')
document.body.innerHTML = `
<header>
  <a href="./"><img src="/mark.svg" width="28" alt=""> Sand Studio</a>
  <span class="divider"></span><h1>Lightbox</h1>
  <span id="solver">Settling sand…</span><div class="spacer"></div>
  <button disabled id="export" class="primary"><i data-lucide="download"></i>Export MP4</button>
</header>
<main inert>
  <section class="film" aria-label="Film preview">
    <div class="paper"><canvas width="1080" height="1920" aria-label="Draw on the illuminated glass"></canvas></div>
    <div class="film-strip">
      <button id="rewind" title="Return to start"><i data-lucide="skip-back"></i></button>
      <button class="bordered" id="replay">Replay</button>
      <button id="listen" title="Preview sound (M)" aria-label="Preview sound" aria-pressed="false">
        <i data-lucide="volume-x"></i><i data-lucide="volume-2"></i>
      </button>
      <div class="track">
        <input id="position" aria-label="Film position" type="range" min="0" max="1" step=".0001" value="0">
        <button hidden id="cut" title="Jump to drawing" aria-label="Jump to drawing"></button>
      </div>
      <span id="clock"></span>
    </div>
  </section>
  <aside class="kit">
    <div class="row"><h2>Drawing</h2><div class="spacer"></div>
      <button id="undo" title="Undo"><i data-lucide="undo-2"></i></button>
      <button id="redo" title="Redo"><i data-lucide="redo-2"></i></button>
    </div>
    <div class="row examples"><button id="river">Moon River</button><button id="paris">Paris</button><button id="new">Fresh sand</button></div>
    <button class="bordered" id="previous" hidden>Replay previous drawing with grains</button>
    <div class="brushes">
      <button data-tool="finger"><i data-lucide="fingerprint"></i>Finger</button>
      <button data-tool="blend"><i data-lucide="wind"></i>Blend</button>
      <button data-tool="palm"><i data-lucide="hand"></i>Palm</button>
    </div>
    <label for="size">Contact width <output id="width"></output></label>
    <input id="size" type="range" min="4" max="220" step="2" value="26">
    <div id="pressure-control">
      <label for="pressure">Pressure <output id="force"></output></label>
      <input id="pressure" type="range" min="5" max="100" step="5" value="100">
    </div>
    <p>Press lightly to shade or firmly to clear the glass. Blend pulls grains back into a clearing.</p>
    <div class="row guide">
      <button class="bordered" id="trace">Trace a photo</button>
      <input type="file" accept="image/*" id="photo" hidden>
      <button id="remove" hidden>Remove</button>
    </div>
    <div id="guide-controls" hidden>
      <label for="opacity">Guide opacity</label>
      <input type="range" min="0" max="80" value="35" id="opacity">
      <p>Visible while drawing only. The photo stays in this tab.</p>
    </div>
    <hr>
    <section class="setup">
      <h2>Scene</h2>
      <label for="material">Material <select id="material">${options(materials)}</select></label>
      <label for="artifact">Table object
        <select id="artifact">
          ${options(artifacts)}
          <option value="local" hidden></option>
          <option value="import">Open GLB…</option>
        </select>
      </label>
      <input id="model" type="file" accept=".glb,model/gltf-binary" hidden>
      <p id="model-note" hidden>This object stays in this tab.</p>
    </section>
    <hr>
    <section class="setup">
      <h2>Film</h2>
      <label for="duration">Duration <select id="duration"><option value="0">Natural</option><option value="10">10 s</option><option value="15">15 s</option><option value="24">24 s</option><option value="30">30 s</option></select></label>
      <label><input id="pour" type="checkbox" checked> Pour sand first</label>
      <label><input id="hand" type="checkbox" checked> Show hand</label>
      <label><input id="sound" type="checkbox" checked> Include sound in MP4</label>
      <label for="volume">Sound level <output id="level"></output></label>
      <input type="range" min="0" max="100" value="${sandLevel * 100}" id="volume" title="Preview and MP4 volume">
    </section>
    <p id="status" role="status"></p>
  </aside>
</main>`
createIcons({ icons: { Undo2, Redo2, Download, Hand, Wind, Fingerprint, SkipBack, Volume2, VolumeX } })
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const button = (id: string) => get<HTMLButtonElement>(id)
const input = (id: string) => get<HTMLInputElement>(id)
const select = (id: string) => get<HTMLSelectElement>(id)
const duration = () => Number(select('duration').value) || Math.ceil(art.duration)
const filmKey = 'sand-lightbox.film.1'
let model: TableModel | undefined
const prop = select('artifact')
let builtIn: Artifact = 'candle'
let useModel = false
const settings = (): FilmSettings => ({
  material: select('material').value as Material,
  artifact: useModel && model ? model : builtIn,
  pour: input('pour').checked,
  seconds: Number(select('duration').value),
})
select('material').value = 'river'
try {
  const saved = JSON.parse(localStorage.getItem(filmKey) || '{}')
  if (Object.hasOwn(artifacts, saved.artifact)) builtIn = saved.artifact
  for (const key of ['material', 'duration']) {
    if ([...select(key).options].some((option) => option.value === saved[key])) select(key).value = saved[key]
  }
  for (const key of ['pour', 'hand', 'sound']) {
    if (typeof saved[key] === 'boolean') input(key).checked = saved[key]
  }
  if (Number.isFinite(saved.volume) && saved.volume >= 0 && saved.volume <= 100)
    input('volume').valueAsNumber = saved.volume
} catch {
  // The drawing can still be restored independently of these preferences.
}
prop.value = builtIn
const localOption = prop.querySelector<HTMLOptionElement>('[value="local"]')!
const importOption = prop.querySelector<HTMLOptionElement>('[value="import"]')!
function chooseObject(local: boolean) {
  useModel = local
  prop.value = local ? 'local' : builtIn
  get('model-note').hidden = !local
}
const canvas = document.querySelector('canvas')!
if (!canShowHand) {
  input('hand').disabled = true
  input('hand').checked = false
  input('hand').parentElement!.append(' (requires WebGL 2)')
}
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
  label.textContent = (art.backend === '3d' ? '3D' : '2D') + ' · ' + (art.grainCount / 1e6).toFixed(2) + 'M grains'
  label.title =
    art.backend === '3d' ? 'Kare grain physics on WebGPU' : label.dataset.reason || '2D grain simulation'
}
showSolver()
art.configure(settings())
const storage = 'sand-lightbox.2'
let strokes = river()
let restored = false
try {
  const previous = localStorage.getItem('sand-lightbox.1')
  if (previous) {
    const old: Stroke[] = JSON.parse(previous).map((s: Stroke) => ({
      ...s,
      tool: String(s.tool) === 'dust' ? 'blend' : 'finger',
    }))
    button('previous').hidden = false
    button('previous').onclick = () => replace(old)
  }
  const saved = localStorage.getItem(storage)
  if (saved) {
    strokes = JSON.parse(saved)
    restored = true
  }
} catch {
  get('status').textContent = 'Unable to restore the drawing.'
}
let tool: Stroke['tool'] = 'finger'
let guide: HTMLImageElement | undefined
let position = 1,
  frame = 0
let pointer: number | undefined
const past: Stroke[][] = [],
  future: Stroke[][] = []
function updateRange(range: HTMLInputElement) {
  range.style.setProperty(
    '--v',
    (100 * (range.valueAsNumber - Number(range.min))) / (Number(range.max) - Number(range.min)) + '%',
  )
}
let settling = 0
function draw(at: number, editing = false, elapsed?: number) {
  if (settling && elapsed === undefined) {
    cancelAnimationFrame(settling)
    settling = 0
  }
  position = Math.min(1, at)
  art.draw(
    position,
    input('hand').checked,
    editing ? guide : undefined,
    input('opacity').valueAsNumber / 100,
    elapsed,
  )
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
  input('position').value = String(position)
  updateRange(input('position'))
  get('clock').textContent = (position * duration()).toFixed(1) + ' / ' + duration() + 's'
}
const preview = new FilmMonitor()
const volume = input('volume')
function setLevel() {
  get('level').textContent = volume.value + '%'
  volume.setAttribute('aria-valuetext', volume.value + '%')
  updateRange(volume)
  preview.setLevel(volume.valueAsNumber / 100)
}
volume.oninput = setLevel
volume.onchange = saveSettings
setLevel()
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
      preview.start(art.score, duration(), offset, audioUnavailable)
    } catch {
      audioUnavailable()
    }
  } else preview.stop()
  origin = performance.now() - offset * 1000
}
speaker.onclick = () => {
  speaker.setAttribute('aria-pressed', String(speaker.getAttribute('aria-pressed') !== 'true'))
  if (frame) syncPreview(position * duration())
}
document.addEventListener('keydown', (event) => {
  if (main.inert || event.ctrlKey || event.metaKey || event.altKey || event.repeat || pointer !== undefined) return
  if (event.key.toLowerCase() === 'm') speaker.click()
  else if (event.code === 'Space' && event.target === document.body) {
    event.preventDefault()
    button('replay').click()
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
  if (position === 1) draw(0)
  syncPreview(position * duration())
  function tick(now: number) {
    const clock = preview.time ?? (now - origin) / 1000
    draw(Math.max(0, clock / duration()))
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
  button('cut').hidden = !art.lead
  button('cut').style.left = (100 * art.lead) / art.duration + '%'
}
function save() {
  refresh()
  try {
    localStorage.setItem(storage, JSON.stringify(strokes))
    get('status').textContent = 'Drawing saved on this device.'
  } catch {
    get('status').textContent = 'Session only. Export before closing.'
  }
}
function replace(next: Stroke[], action: 'edit' | 'undo' | 'redo' | 'demo' = 'edit') {
  if (pointer !== undefined) return
  stop()
  if (action === 'undo') future.push(strokes)
  else past.push(strokes)
  if (action === 'edit' || action === 'demo') future.length = 0
  strokes = next
  art.reset(strokes)
  draw(action === 'demo' ? 0 : 1, true)
  stop()
  save()
  if (action === 'demo') play()
}
button('undo').onclick = () => {
  if (past.length && pointer === undefined) replace(past.pop()!, 'undo')
}
button('redo').onclick = () => {
  if (future.length && pointer === undefined) replace(future.pop()!, 'redo')
}
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
button('new').onclick = () => replace([], art.lead && !guide && !reducedMotion.matches ? 'demo' : 'edit')
button('paris').onclick = () => {
  if (guide) showGuide()
  replace(paris(), 'demo')
}
button('river').onclick = () => {
  if (guide) showGuide()
  replace(river(), 'demo')
}
button('replay').onclick = play
function seek(at: number) {
  preview.stop()
  draw(at)
  stop()
}
button('rewind').onclick = () => seek(0)
button('cut').onclick = () => seek(strokes.length ? art.lead / art.duration : 1)
input('position').oninput = () => seek(input('position').valueAsNumber)
function applySettings(control: string) {
  const resume = !!frame
  const restartSound = ['pour', 'material', 'duration'].includes(control)
  if (resume && restartSound) preview.stop()
  const elapsed = position * art.duration - art.lead
  const previous = art.lead
  art.configure(settings())
  if (previous !== art.lead && position > 0 && position < 1) {
    position = Math.max(0, (elapsed + art.lead) / art.duration)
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
        artifact: builtIn,
        pour: input('pour').checked,
        duration: select('duration').value,
        hand: input('hand').checked,
        sound: input('sound').checked,
        volume: volume.valueAsNumber,
      }),
    )
  } catch {
    get('status').textContent = 'Film settings are available for this session only.'
  }
}
for (const id of ['hand', 'pour', 'sound', 'duration', 'material']) get(id).onchange = () => applySettings(id)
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
const brushes = document.querySelectorAll<HTMLButtonElement>('[data-tool]')
for (const b of brushes)
  b.onclick = () => {
    tool = b.dataset.tool as Stroke['tool']
    get('pressure-control').hidden = tool === 'blend'
    input('size').value = tool === 'finger' ? '24' : tool === 'blend' ? '130' : '160'
    size()
    for (const item of brushes) item.setAttribute('aria-pressed', String(item === b))
  }
brushes[0].click()
function size() {
  get('width').textContent = input('size').value
  updateRange(input('size'))
}
function pressure() {
  get('force').textContent = input('pressure').value + '%'
  updateRange(input('pressure'))
}
input('pressure').oninput = pressure
pressure()
input('size').oninput = size
size()
function showGuide(image?: HTMLImageElement) {
  stop()
  guide = image
  button('remove').hidden = get('guide-controls').hidden = !guide
  button('trace').textContent = guide ? 'Change photo' : 'Trace a photo'
  updateRange(input('opacity'))
  draw(1, true)
  stop()
}
button('trace').onclick = () => input('photo').click()
button('remove').onclick = () => showGuide()
input('opacity').oninput = () => showGuide(guide)
input('photo').onchange = async () => {
  const file = input('photo').files?.[0]
  if (!file) return
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    showGuide(image)
  } catch {
    get('status').textContent = 'Could not read this photo. Try a PNG or JPEG.'
  } finally {
    URL.revokeObjectURL(url)
    input('photo').value = ''
  }
}
const point = (e: PointerEvent): Point => {
  const rect = canvas.getBoundingClientRect()
  return [
    Math.round(((e.clientX - rect.left) / rect.width) * 1080 - left),
    Math.round(((e.clientY - rect.top) / rect.height) * 1920 - top),
    e.pointerType === 'pen' ? 0.35 + e.pressure : 1,
  ]
}
canvas.onpointerdown = (e) => {
  if (e.button !== 0 || pointer !== undefined) return
  const p = point(e)
  if (p[0] < 0 || p[0] > width || p[1] < 0 || p[1] > height) return
  pointer = e.pointerId
  canvas.setPointerCapture(pointer)
  stop()
  past.push(strokes)
  if (past.length > 100) past.shift()
  future.length = 0
  strokes = [
    ...strokes,
    {
      points: [p],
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
  if (pointer !== e.pointerId) return
  const list = strokes.at(-1)!.points
  const events = e.getCoalescedEvents?.()
  for (const event of events?.length ? events : [e]) {
    const p = point(event),
      prev = list.at(-1)!
    p[0] = Math.max(-80, Math.min(width + 80, p[0]))
    p[1] = Math.max(-80, Math.min(height + 80, p[1]))
    if (Math.hypot(prev[0] - p[0], prev[1] - p[1]) >= 2) list.push(p)
  }
  art.reset(strokes, 'drag')
  draw(1, true)
}
canvas.onlostpointercapture = (e) => {
  if (pointer === e.pointerId) {
    pointer = undefined
    save()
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
  const film = strokes
  const seconds = duration()
  const fps = 60
  const visible = input('hand').checked
  const audio = input('sound').checked
  const level = volume.valueAsNumber / 100
  const score = art.score
  const backend = art.backend
  const setup = settings()
  const create: CreateEngine = async (target) => {
    const playback = await replay(target, seconds * fps, backend)
    playback.configure(setup)
    playback.reset(film)
    return {
      name: 'Lightbox',
      grains: playback.grainCount,
      async render(shot, t) {
        playback.draw(t / shot.duration, visible)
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
        customAudio: (length, trim) => lightboxAudio(score, length, trim, level),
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
art.reset(strokes)
draw(autoplay ? 0 : 1)
refresh()
ready = true
main.inert = false
if (autoplay) play()

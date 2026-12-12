import '../style.css'
import './lightbox.css'
import { createIcons, Undo2, Redo2, Download, Hand, Wind, Fingerprint } from 'lucide'
import type { CreateEngine } from '../contract.ts'
import { rake } from '../shots.ts'
import { replay } from './replay.ts'
import { settlingTime } from './sweeps.ts'
import { width, height, type Stroke, type Point } from './sand.ts'
import { paris } from './paris.ts'
import { river } from './river.ts'
import { left, top } from './stage.ts'
import { canShowHand } from './hand.ts'

document.title = 'Lightbox · Sand Studio'
document.body.className = 'art'
document.body.innerHTML = `
<header>
  <a href="./"><img src="/mark.svg" width="28" alt=""> Sand Studio</a>
  <span class="divider"></span><h1>Lightbox</h1>
  <span id="solver">Settling sand…</span><div class="spacer"></div>
  <button disabled id="export" class="primary"><i data-lucide="download"></i>Export MP4</button>
</header>
<main inert>
  <section class="paper"><canvas width="1080" height="1920" aria-label="Draw on the illuminated glass"></canvas></section>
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
    <p>Use light pressure for shading. Press firmly to reveal the glass. Blend pulls grains back across a clearing.</p>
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
    <div class="row"><h2>Replay</h2><div class="spacer"></div><select id="duration" aria-label="Film duration"><option value="0">Natural</option><option value="10">10 s</option><option value="15">15 s</option><option value="24">24 s</option><option value="30">30 s</option></select></div>
    <input id="position" aria-label="Drawing progress" type="range" min="0" max="1" step=".001" value="0">
    <div class="row"><button class="bordered" id="replay">Replay</button><div class="spacer"></div><span id="clock"></span></div>
    <label><input id="hand" type="checkbox" checked> Show hand</label>
    <label><input id="sound" type="checkbox" checked> Include sand sound in MP4</label>
    <p id="status" role="status"></p>
  </aside>
</main>`
createIcons({ icons: { Undo2, Redo2, Download, Hand, Wind, Fingerprint } })
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const button = (id: string) => get<HTMLButtonElement>(id)
const input = (id: string) => get<HTMLInputElement>(id)
const duration = () => Number(get<HTMLSelectElement>('duration').value) || Math.ceil(art.duration)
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
  input('position').value = String(position)
  updateRange(input('position'))
  get('clock').textContent = (position * duration()).toFixed(1) + ' / ' + duration() + 's'
}
function stop() {
  cancelAnimationFrame(frame)
  frame = 0
  button('replay').textContent = position === 1 ? 'Replay' : 'Play'
}
function play() {
  if (frame) {
    stop()
    return
  }
  const start = performance.now() - (position === 1 ? 0 : position) * duration() * 1000
  function tick(now: number) {
    draw(Math.max(0, (now - start) / (duration() * 1000)))
    if (position === 1) stop()
    else frame = requestAnimationFrame(tick)
  }
  button('replay').textContent = 'Pause'
  frame = requestAnimationFrame(tick)
}
function refresh() {
  button('undo').disabled = !past.length
  button('redo').disabled = !future.length
  button('replay').disabled = button('export').disabled = !strokes.length
  input('position').disabled = !strokes.length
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
button('new').onclick = () => replace([])
button('paris').onclick = () => {
  if (guide) showGuide()
  replace(paris(), 'demo')
}
button('river').onclick = () => {
  if (guide) showGuide()
  replace(river(), 'demo')
}
button('replay').onclick = play
input('position').oninput = () => {
  draw(input('position').valueAsNumber)
  stop()
}
input('hand').onchange = () => draw(position)
get('duration').onchange = () => {
  stop()
  draw(position)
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
  if (!strokes.length || pointer !== undefined) return
  stop()
  const film = strokes
  const seconds = duration()
  const fps = 60
  const visible = input('hand').checked
  const audio = input('sound').checked
  const backend = art.backend
  const create: CreateEngine = async (target) => {
    const playback = await replay(target, seconds * fps, backend)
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
  try {
    const { encode } = await import('../export/index.ts')
    const movie = await encode(
      { ...rake, duration: seconds },
      { width: 1080, height: 1920, fps, audio, scrapeGain: audio ? art.scrapeGain(seconds) : undefined },
      create,
      (fraction) => {
        get('status').textContent = 'Exporting · ' + Math.floor(100 * fraction) + '%'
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
const autoplay = !restored && !matchMedia('(prefers-reduced-motion: reduce)').matches
art.reset(strokes)
draw(autoplay ? 0 : 1)
refresh()
ready = true
main.inert = false
if (autoplay) play()

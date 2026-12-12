import '../style.css'
import './lightbox.css'
import { createIcons, Undo2, Redo2, Download, Hand, Wind, Paintbrush } from 'lucide'
import type { CreateEngine } from '../contract.ts'
import { rake } from '../shots.ts'
import { replay } from './replay.ts'
import { width, height, type Stroke, type Point } from './sand.ts'
import { paris } from './paris.ts'
import { tilt } from './stage.ts'

document.title = 'Lightbox · Sand Studio'
document.body.className = 'art'
document.body.innerHTML = `
<header>
  <a href="./"><img src="/mark.svg" width="28" alt=""> Sand Studio</a>
  <span class="divider"></span><h1>Lightbox</h1>
  <div class="spacer"></div>
  <button id="export" class="primary"><i data-lucide="download"></i>Export MP4</button>
</header>
<main>
  <section class="paper"><canvas width="1080" height="1920" aria-label="Draw on the illuminated glass"></canvas></section>
  <aside class="kit">
    <div class="row"><h2>Drawing</h2><div class="spacer"></div>
      <button id="undo" title="Undo"><i data-lucide="undo-2"></i></button>
      <button id="redo" title="Redo"><i data-lucide="redo-2"></i></button>
    </div>
    <div class="row examples"><button id="paris">Paris at dusk</button><button id="new">Blank tray</button></div>
    <div class="brushes">
      <button data-tool="scatter"><i data-lucide="paintbrush"></i>Sprinkle</button>
      <button data-tool="dust"><i data-lucide="wind"></i>Shade</button>
      <button data-tool="sweep"><i data-lucide="hand"></i>Sweep</button>
    </div>
    <label for="size">Brush width <output id="width"></output></label>
    <input id="size" type="range" min="4" max="136" step="2" value="26">
    <p>Draw with a mouse, pen or finger. Sweep sand aside to let the light through.</p>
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
    <div class="row"><h2>Replay</h2><div class="spacer"></div><select id="duration" aria-label="Film duration"><option>10</option><option>15</option><option selected>24</option><option>30</option></select> s</div>
    <input id="position" aria-label="Drawing progress" type="range" min="0" max="1" step=".001" value="0">
    <div class="row"><button class="bordered" id="replay">Replay</button><div class="spacer"></div><span id="clock"></span></div>
    <label><input id="hand" type="checkbox" checked> Show hand</label>
    <label><input id="sound" type="checkbox" checked> Include sand sound in MP4</label>
    <p id="status" role="status"></p>
  </aside>
</main>`
createIcons({ icons: { Undo2, Redo2, Download, Hand, Wind, Paintbrush } })
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const button = (id: string) => get<HTMLButtonElement>(id)
const input = (id: string) => get<HTMLInputElement>(id)
const duration = () => Number(get<HTMLSelectElement>('duration').value)
const canvas = document.querySelector('canvas')!
const art = replay(canvas)
const storage = 'sand-lightbox.1'
let strokes = paris()
let restored = false
try {
  const saved = localStorage.getItem(storage)
  if (saved) {
    strokes = JSON.parse(saved)
    restored = true
  }
} catch {
  get('status').textContent = 'Unable to restore the drawing.'
}
let tool: Stroke['tool'] = 'scatter'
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
function draw(at: number, editing = false) {
  position = Math.min(1, at)
  art.draw(position, input('hand').checked, editing ? guide : undefined, input('opacity').valueAsNumber / 100)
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
function replace(next: Stroke[], undo = false, redo = false) {
  if (pointer !== undefined) return
  stop()
  if (!undo) past.push(strokes)
  else future.push(strokes)
  if (!undo && !redo) future.length = 0
  strokes = next
  art.reset(strokes)
  draw(1, true)
  stop()
  save()
}
button('undo').onclick = () => {
  if (past.length && pointer === undefined) replace(past.pop()!, true)
}
button('redo').onclick = () => {
  if (future.length && pointer === undefined) replace(future.pop()!, false, true)
}
button('new').onclick = () => replace([])
button('paris').onclick = () => {
  if (guide) showGuide()
  replace(paris())
  play()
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
    for (const item of brushes) item.setAttribute('aria-pressed', String(item === b))
  }
brushes[0].click()
function size() {
  get('width').textContent = input('size').value
  updateRange(input('size'))
}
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
  const x = ((e.clientX - rect.left) / rect.width) * 1080 - 540,
    y = ((e.clientY - rect.top) / rect.height) * 1920 - 960
  const c = Math.cos(tilt),
    s = Math.sin(tilt)
  return [
    Math.round(width / 2 + x * c + y * s),
    Math.round(height / 2 + y * c - x * s),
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
  strokes = [...strokes, { points: [p], tool, radius: input('size').valueAsNumber / 2 }]
  art.reset(strokes, true)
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
  art.reset(strokes, true)
  draw(1, true)
}
canvas.onlostpointercapture = (e) => {
  if (pointer === e.pointerId) {
    pointer = undefined
    save()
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
  const visible = input('hand').checked
  const create: CreateEngine = async (target) => {
    const playback = replay(target)
    playback.reset(film)
    return {
      name: 'Lightbox',
      grains: 0,
      async render(shot, t) {
        playback.draw(t / shot.duration, visible)
      },
      dispose() {},
    }
  }
  controller = new AbortController()
  const { signal } = controller
  const main = document.querySelector('main')!
  main.inert = true
  const old = button('export').innerHTML
  button('export').textContent = 'Cancel'
  try {
    const { encode } = await import('../export/index.ts')
    const movie = await encode(
      { ...rake, duration: duration() },
      { width: 1080, height: 1920, fps: 60, audio: input('sound').checked },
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
art.reset(strokes)
draw(1)
refresh()
if (!restored && !matchMedia('(prefers-reduced-motion: reduce)').matches) play()

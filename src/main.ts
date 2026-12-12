import './style.css'
import { ideaBoard } from './ideas/board.ts'
import type { Shot } from './contract.ts'
import { presets, studies, parseTake, type Take } from './shots.ts'
import { dimensions, Player } from './player.ts'
import {
  el,
  input,
  select,
  button,
  icon,
  pressed,
  track,
  toast,
  gallery,
  library,
  inspector,
  show,
  download,
} from './view.ts'

type State = { take: Take; source: Take }
const history: State[] = []
const redo: State[] = []
let state: State = { take: presets[0], source: presets[0] }
let takes: Take[] = []
let moving = false

const player = new Player(state.take.shot, updateTime, toast)
const seed = () => 1 + Math.floor(Math.random() * 99999)
const dialog = (name: string) => el<HTMLDialogElement>('#' + name)
const playhead = input('playhead')
const fileName = (name = state.take.name) => name.replace(/[^\p{L}\p{N}_-]+/gu, '-').toLowerCase()

function updateTime() {
  const time = player.time
  track(playhead, time)
  el('#time').textContent = time.toFixed(2)
  el('#total').textContent = player.shot.duration.toFixed(2) + 's'
  icon('play', player.playing)
  icon('audio', player.sound)
  pressed(button('audio'), player.sound)
}

function persist() {
  try {
    localStorage.setItem('sand-studio.1', JSON.stringify({ ...state, takes, ratio: player.ratio }))
    // After the first edit, reload the saved draft instead of the linked preset.
    if (query.has('scene')) {
      query.delete('scene')
      const url = new URL(location.href)
      url.search = query.toString()
      window.history.replaceState(null, '', url)
    }
    el('#saved').textContent = 'Saved locally'
    return true
  } catch {
    el('#saved').textContent = 'Session only'
    toast('Local storage unavailable. Use Save scene → JSON to keep your work.')
    return false
  }
}
function restore() {
  try {
    const data = JSON.parse(localStorage.getItem('sand-studio.1') || 'null')
    if (!data) return
    const take = parseTake(data.take)
    const base = parseTake(data.source)
    takes = data.takes.map(parseTake)
    const source = presets.find((p) => JSON.stringify(p) === JSON.stringify(base)) ?? base
    state = { take, source }
    if (['9:16', '1:1', '16:9'].includes(data.ratio)) player.ratio = data.ratio
    select('ratio').value = player.ratio
    el('#saved').textContent = 'Saved locally'
  } catch {
    toast('Could not restore local scenes.')
  }
}
function refresh(fraction = player.time / player.shot.duration) {
  const { take, source } = state
  player.shot = take.shot
  show(take, source)
  syncPicks()
  button('undo').disabled = history.length === 0
  button('redo').disabled = redo.length === 0
  player.seek(fraction * take.shot.duration)
}
function remember() {
  history.push(state)
  if (history.length > 60) history.shift()
  redo.length = 0
}
function finish() {
  moving = false
  persist()
}
function edit(changes: Partial<Shot>, transient = false) {
  if (!moving) remember()
  moving = transient
  const { take } = state
  state = { ...state, take: { ...take, shot: { ...take.shot, ...changes } } }
  refresh()
  if (!transient) finish()
}
function load(take: Take) {
  remember()
  state = { take, source: take }
  refresh(player.playing ? 0 : 0.38)
  finish()
}
function navigate(from: State[], to: State[]) {
  const next = from.pop()
  if (!next) return
  to.push(state)
  state = next
  refresh()
  finish()
}
function list() {
  library(takes, load, (i) => {
    if (!confirm('Remove “' + takes[i].name + '” from My scenes?')) return
    takes.splice(i, 1)
    persist()
    list()
  })
}

restore()
// Open a featured scene without replacing an existing draft in storage.
const query = new URLSearchParams(location.search)
const selected = query.get('scene') ?? (query.has('relief') && state.take.shot.scene ? 'golden-spiral' : null)
if (selected) {
  const entry = [...presets, ...studies].find((p) => p.name.toLowerCase().replaceAll(' ', '-') === selected)
  if (entry) {
    remember()
    state = { take: entry, source: entry }
    player.ratio = select('ratio').value = '9:16'
  }
}
const syncPicks = ideaBoard(
  () => state.take,
  load,
  (on) => player.play(on),
  () => player.playing,
  openExport,
)
gallery(load)
list()
inspector(edit, finish)
refresh(state.take.shot.scene && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.24)
player.play(!matchMedia('(prefers-reduced-motion: reduce)').matches)
if (query.has('ideas')) {
  query.delete('ideas')
  const url = new URL(location.href)
  url.search = query.toString()
  window.history.replaceState(null, '', url)
  button('ideas').click()
}
button('undo').onclick = () => navigate(history, redo)
button('redo').onclick = () => navigate(redo, history)
button('reset').onclick = () => load(state.source)
button('reroll').onclick = () => edit({ seed: seed() })
button('swap').onclick = () => edit({ sand: state.take.shot.accent, accent: state.take.shot.sand })
button('shuffle').onclick = () => {
  const sample = presets[Math.floor(Math.random() * presets.length)]
  const accent = presets[Math.floor(Math.random() * presets.length)].shot.sand
  load({
    name: 'Variation ' + seed(),
    shot: {
      ...sample.shot,
      accent,
      seed: seed(),
      teeth: 1 + Math.floor(Math.random() * 7),
      mix: Math.round(Math.random() * 100) / 100,
      light: Math.floor(Math.random() * 360),
      turns: 2 + Math.floor(Math.random() * 6),
    },
  })
}
button('play').onclick = () => player.play(!player.playing)
button('restart').onclick = () => player.seek(0)
button('end').onclick = () => {
  player.play(false)
  player.seek(player.shot.duration)
}
button('loop').onclick = () => {
  player.loop = !player.loop
  pressed(button('loop'), player.loop)
}
button('audio').onclick = () => player.mute()
button('focus').onclick = () => icon('focus', document.body.classList.toggle('focus'))
button('shortcuts').onclick = () => dialog('keys').showModal()
button('still').onclick = () =>
  player.still((blob) => {
    if (blob) download(blob, fileName() + '.png')
    else toast('Could not save preview')
  })
playhead.oninput = () => {
  // Pausing synchronously refreshes the slider with the previous frame.
  const requested = playhead.valueAsNumber
  player.play(false)
  player.seek(requested)
}
select('ratio').onchange = () => {
  player.ratio = select('ratio').value
  player.seek(player.time)
  persist()
}
for (const node of document.querySelectorAll<HTMLButtonElement>('[data-close]'))
  node.onclick = () => node.closest('dialog')!.close()
button('save').onclick = button('title').onclick = () => {
  input('name').value = state.take.name
  dialog('save-dialog').showModal()
  input('name').select()
}
function named() {
  return { ...state.take, name: input('name').value.trim() || state.take.name }
}
button('json').onclick = () =>
  download(
    new Blob([JSON.stringify(named(), null, 2)], { type: 'application/json' }),
    fileName(named().name) + '.json',
  )
el('#save-form').onsubmit = (e) => {
  e.preventDefault()
  const copy = named()
  takes.unshift(copy)
  state = { take: copy, source: copy }
  refresh()
  dialog('save-dialog').close()
  if (persist()) toast('Saved to My scenes')
  list()
}
button('import').onclick = () => input('file').click()
input('file').onchange = async () => {
  const file = input('file').files?.[0]
  if (!file) return
  try {
    if (file.size > 65536) throw Error('Too large')
    const take = parseTake(JSON.parse(await file.text()))
    takes.unshift(take)
    load(take)
    list()
  } catch {
    toast('Choose a valid Sand Studio scene JSON file.')
  }
  input('file').value = ''
}

const exportDialog = dialog('export-dialog')
let controller: AbortController | undefined
let resume = false
let batchTakes: Take[] | undefined
button('export').onclick = () => openExport()
function openExport(group?: Take[]) {
  batchTakes = group
  el('#export-heading').textContent = group ? 'Export shortlist' : 'Export video'
  el('#export-action').textContent = group ? 'Export ZIP' : 'Export MP4'
  input('bounce').closest('label')!.hidden = !!group
  resume = player.playing
  player.play(false)
  const options = [540, 720, 1080].map((size) => {
    const { width, height } = dimensions(player.ratio, size)
    return new Option(width + ' × ' + height, String(size))
  })
  select('resolution').replaceChildren(...options)
  select('resolution').value = '1080'
  select('fps').value = group || player.shot.scene ? '60' : '30'
  if (group || player.shot.scene) input('bounce').checked = false
  input('sound').checked = !!group || player.sound || !!player.shot.scene
  el('#audio-label').textContent = group
    ? 'Include sound'
    : player.shot.scene === 'iris'
      ? 'Include chimes'
      : 'Include sand sound'
  el('#loop-length').textContent = 2 * player.shot.duration + ' s'
  el('#progress').hidden = true
  el('#error').textContent = ''
  el('#summary').textContent = group
    ? group.length +
      ' videos · ' +
      player.ratio +
      ' · Each MP4 includes a separate editable JSON file. The ZIP stays in memory until download.'
    : [state.take.name, player.shot.duration + ' s', 'H.264', el('#device').textContent].join(' · ')
  exportDialog.showModal()
}
exportDialog.onclose = () => {
  batchTakes = undefined
  if (resume) player.play(true)
}
exportDialog.oncancel = (e) => {
  if (controller) {
    e.preventDefault()
    controller.abort()
  }
}
button('cancel').onclick = () => (controller ? controller.abort() : exportDialog.close())
el('#export-form').onsubmit = async (e) => {
  e.preventDefault()
  if (controller) return
  const movie = {
    ...dimensions(player.ratio, Number(select('resolution').value)),
    fps: Number(select('fps').value) as 30 | 60,
    audio: input('sound').checked,
    bounce: input('bounce').checked,
  }
  const lock = (on: boolean) => {
    for (const n of [button('render'), select('resolution'), select('fps'), input('sound'), input('bounce')])
      n.disabled = on
    el('#progress').hidden = !on
    button('cancel').textContent = on ? 'Stop render' : 'Cancel'
  }
  const progress = (fraction: number, label = 'Rendering frames') => {
    el<HTMLProgressElement>('progress').value = fraction
    el('#progress p').textContent = label + ' · ' + Math.floor(fraction * 100) + '%'
  }
  controller = new AbortController()
  lock(true)
  progress(0)
  el('#error').textContent = ''
  try {
    const blob = batchTakes
      ? await (
          await import('./export/batch.ts')
        ).batch(batchTakes, movie, player.relief, progress, controller.signal)
      : await (
          await import('./export/index.ts')
        ).encode(player.shot, movie, player.factory, progress, controller.signal)
    if (!controller.signal.aborted) {
      download(blob, batchTakes ? 'sand-studio.zip' : fileName() + (movie.bounce ? '-loop' : '') + '.mp4')
      exportDialog.close()
      toast((batchTakes ? 'ZIP' : 'MP4') + ' ready · ' + (blob.size / 1e6).toFixed(1) + ' MB')
    }
  } catch (error) {
    if (controller.signal.aborted) return
    el('#error').textContent = error instanceof Error ? error.message : 'Could not export video'
  } finally {
    lock(false)
    controller = undefined
  }
}
window.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return
  const target = e.target
  if ((target instanceof HTMLInputElement && target.type !== 'range') || target instanceof HTMLSelectElement)
    return
  const key = e.key.toLowerCase()
  if (e.ctrlKey || e.metaKey) {
    if (key === 'z') button(e.shiftKey ? 'redo' : 'undo').click()
    else if (key === 's') button('save').click()
    else return
  } else if (key === 'arrowleft' || key === 'arrowright') {
    if (target instanceof HTMLInputElement && target !== playhead) return
    player.play(false)
    player.seek(player.time + (key === 'arrowleft' ? -1 : 1) / 30)
  } else if (key === ' ' && target instanceof HTMLButtonElement && target.matches(':focus-visible')) return
  else if (key === ' ') button('play').click()
  else if (key === 'f' || (key === 'escape' && document.body.classList.contains('focus'))) button('focus').click()
  else if (key === 'm') button('audio').click()
  else if (key === 'home') button('restart').click()
  else if (key === 'end') button('end').click()
  else return
  e.preventDefault()
})

import {
  createIcons,
  createElement,
  Sparkles,
  Heart,
  X,
  ChevronLeft,
  ChevronRight,
  Undo2,
  Redo2,
  BookmarkPlus,
  ArrowUpFromLine,
  Dices,
  FolderOpen,
  Keyboard,
  Pencil,
  RectangleVertical,
  Camera,
  Maximize,
  Minimize,
  VolumeX,
  Repeat,
  SkipBack,
  SkipForward,
  Play,
  Pause,
  Volume2,
  RotateCcw,
  ArrowLeftRight,
  Shuffle,
  Download,
  Trash2,
} from 'lucide'
import type { Shot, Motion } from './contract.ts'
import { materials, motions, presets, rake, ranges, type Take } from './shots.ts'
import { createSurface } from './relief.ts'
import { rendererFor } from './renderer.ts'
import { pose } from './motion.ts'

export const el = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelector<T>(selector)!
export const input = (name: string) => el<HTMLInputElement>('#' + name)
export const select = (name: string) => el<HTMLSelectElement>('#' + name)
export const button = (name: string) => el<HTMLButtonElement>('#' + name)
export function pressed(node: HTMLElement, value: boolean) {
  node.setAttribute('aria-pressed', String(value))
}
createIcons({
  icons: {
    Sparkles,
    Heart,
    X,
    ChevronLeft,
    ChevronRight,
    Undo2,
    Redo2,
    BookmarkPlus,
    ArrowUpFromLine,
    Dices,
    FolderOpen,
    Keyboard,
    Pencil,
    RectangleVertical,
    Camera,
    Maximize,
    VolumeX,
    Repeat,
    SkipBack,
    SkipForward,
    Play,
    Pause,
    RotateCcw,
    ArrowLeftRight,
    Shuffle,
    Download,
  },
})
for (const b of document.querySelectorAll<HTMLButtonElement>('button[title]'))
  b.setAttribute('aria-label', b.title)
export function icon(name: 'play' | 'audio' | 'focus', active: boolean) {
  const node = button(name)
  if (node.dataset.active === String(active)) return
  node.dataset.active = String(active)
  const icons = { play: [Play, Pause], audio: [VolumeX, Volume2], focus: [Maximize, Minimize] }
  node.replaceChildren(createElement(icons[name][Number(active)]))
}

export function track(node: HTMLInputElement, value: number) {
  node.value = String(value)
  node.style.setProperty('--v', ((value - Number(node.min)) / (Number(node.max) - Number(node.min))) * 100 + '%')
}

let timeout = 0
export function toast(message: string) {
  const node = el('#toast')
  node.hidden = false
  node.textContent = message
  clearTimeout(timeout)
  timeout = window.setTimeout(() => {
    node.hidden = true
  }, 3500)
}
export function download(blob: Blob, filename: string) {
  const anchor = document.createElement('a')
  anchor.download = filename
  anchor.href = URL.createObjectURL(blob)
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(anchor.href), 60000)
}

// Render all kinetic thumbnails with one small context and release it
// after each batch. The gallery never allocates a WebGL device per tile.
type Thumbnail = { shot: Shot; canvas: HTMLCanvasElement }
const queues: Partial<Record<NonNullable<Shot['scene']>, Thumbnail[]>> = {}
async function thumbnails(pending: Thumbnail[]) {
  const surface = document.createElement('canvas')
  surface.width = surface.height = 240
  try {
    const engine = await rendererFor(pending[0].shot)(surface)
    try {
      for (const { shot, canvas } of pending) {
        await engine.render({ ...shot, zoom: 0.93 }, (shot.duration * 0.38) / shot.turns)
        canvas.getContext('2d')?.drawImage(surface, 0, 0, canvas.width, canvas.height)
      }
    } finally {
      engine.dispose()
    }
  } catch {
    for (const { canvas, shot } of pending) canvas.style.background = shot.sand
  } finally {
    pending.length = 0
  }
}

function preview(shot: Shot, size: number, swatch = false) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  if (shot.scene && !swatch) {
    const pending = (queues[shot.scene] ??= [])
    pending.push({ shot, canvas })
    if (pending.length === 1) void thumbnails(pending)
    return canvas
  }
  const art = { ...shot, zoom: swatch ? 2.4 : 1.22 }
  void createSurface(canvas).then(async (engine) => {
    await engine.render(art, art.duration * 0.83)
    engine.dispose()
  })
  return canvas
}

function tile(take: Take, size: number, load: (take: Take) => void) {
  const item = document.createElement('button')
  const label = document.createElement('span')
  label.textContent = take.name
  item.title = take.name
  item.append(preview(take.shot, size), label)
  item.onclick = () => load(take)
  return item
}
export function gallery(load: (take: Take) => void) {
  for (const p of presets) el('#presets').append(tile(p, 224, load))
}
export function library(takes: Take[], load: (take: Take) => void, remove: (i: number) => void) {
  const list = el('#takes')
  list.textContent = takes.length ? '' : 'Save a scene to keep it here on this device.'
  for (const [i, take] of takes.entries()) {
    const row = document.createElement('div')
    row.className = 'row'
    const del = document.createElement('button')
    del.title = 'Delete ' + take.name
    del.setAttribute('aria-label', del.title)
    del.append(createElement(Trash2))
    del.onclick = () => remove(i)
    row.append(tile(take, 64, load), del)
    list.append(row)
  }
}

const sliders = [
  ['motion', 'turns', 'Turns'],
  ['motion', 'teeth', 'Teeth'],
  ['motion', 'depth', 'Depth'],
  ['motion', 'duration', 'Duration'],
  ['mix', 'mix', 'Accent mix'],
  ['mix', 'coarseness', 'Coarseness'],
  ['camera', 'zoom', 'Zoom'],
  ['camera', 'light', 'Light angle'],
] as const

function pathIcon(motion: Motion) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('viewBox', '-12 -12 24 24')
  const line = document.createElementNS(svg.namespaceURI, 'polyline')
  line.setAttribute('fill', 'none')
  line.setAttribute('stroke', 'currentColor')
  const shot = { ...rake, motion, teeth: 1, turns: { orbit: 1, spiral: 3, bloom: 6, wave: 2 }[motion] }
  line.setAttribute(
    'points',
    Array.from({ length: 181 }, (_, i) => {
      const { x, y } = pose(shot, ((shot.duration + 0.75) * i) / 180 - 0.75)
      return x * 11 + ',' + y * 11
    }).join(' '),
  )
  svg.append(line)
  return svg
}

export function inspector(edit: (p: Partial<Shot>, transient?: boolean) => void, finish: () => void) {
  for (const motion of Object.keys(motions) as Motion[]) {
    const b = document.createElement('button')
    b.append(pathIcon(motion), motions[motion])
    b.dataset.motion = motion
    b.onclick = () => edit({ motion })
    el('#paths').append(b)
  }
  for (const [name, sand] of Object.entries(materials)) {
    const b = document.createElement('button')
    b.title = name
    b.setAttribute('aria-label', name)
    b.dataset.color = sand
    b.style.setProperty('--glaze', sand)
    b.append(preview({ ...rake, sand, mix: 0, motion: 'orbit', turns: 1, teeth: 5 }, 80, true))
    b.onclick = () => edit({ sand })
    el('#materials').append(b)
  }
  for (const [group, key, label] of sliders) {
    const [min, max, step] = ranges[key]
    const wrap = document.createElement('div')
    wrap.className = 'slider'
    wrap.innerHTML = '<label for="' + key + '">' + label + '</label><output for="' + key + '"></output>'
    const range = document.createElement('input')
    Object.assign(range, { type: 'range', id: key, min, max, step })
    wrap.append(range)
    el('#' + group + '-controls').append(wrap)
    range.oninput = () => edit({ [key]: range.valueAsNumber }, true)
    range.onchange = finish
  }
  for (const key of ['sand', 'accent']) {
    input(key).oninput = () => edit({ [key]: input(key).value }, true)
    input(key).onchange = finish
  }
  input('seed').onchange = () => {
    const seed = input('seed')
    edit({ seed: Math.min(99999, Math.max(1, Math.round(seed.valueAsNumber || 1))) })
  }
}

export function show(take: Take, source: Take) {
  const { shot } = take
  const iris = shot.scene === 'iris'
  el('#paths').hidden = !!shot.scene
  el('#materials').classList.toggle('glazed', iris)
  el('#material-label').textContent = iris ? 'Ceramic glaze' : 'Sand'
  const labels: Record<string, string> =
    shot.scene === 'loom'
      ? { turns: 'Cycles', teeth: 'Strands', depth: 'Twist', coarseness: 'Grain size' }
      : shot.scene === 'vortex'
        ? { turns: 'Cycles', teeth: 'Spiral arms', depth: 'Funnel depth', coarseness: 'Grain size' }
        : shot.scene === 'blossom'
          ? { turns: 'Pulses', teeth: 'Petals', depth: 'Lift', coarseness: 'Grain size' }
          : shot.scene === 'sandfall'
            ? { turns: 'Colour cycles', teeth: 'Ridges', depth: 'Relief', coarseness: 'Grain size' }
            : {
                turns: 'Drops',
                teeth: 'Petals',
                depth: 'Ripple height',
                coarseness: 'Bead size',
              }
  for (const [, key, label] of sliders) {
    el('label[for="' + key + '"]').textContent = shot.scene ? (labels[key] ?? label) : label
  }
  el('#title strong').textContent = take.name
  for (const node of document.querySelectorAll<HTMLElement>('#paths button'))
    pressed(node, node.dataset.motion === shot.motion)
  for (const node of document.querySelectorAll<HTMLElement>('#materials button'))
    pressed(node, node.dataset.color === shot.sand)
  document
    .querySelectorAll<HTMLElement>('#presets button')
    .forEach((node, i) => pressed(node, presets[i] === source))
  for (const [, key] of sliders) {
    const n = shot[key]
    track(input(key), n)
    el('output[for="' + key + '"]').textContent =
      key === 'mix' || key === 'coarseness' || key === 'depth'
        ? Math.round(n * 100) + '%'
        : key === 'zoom'
          ? n.toFixed(2) + '×'
          : n + (key === 'light' ? '°' : key === 'duration' ? ' s' : '')
  }
  input('seed').value = String(shot.seed)
  input('sand').value = shot.sand
  input('accent').value = shot.accent
  input('playhead').max = String(shot.duration)
  const ticks = shot.duration % 4 === 0 ? 4 : 5
  el('#ruler').replaceChildren(
    ...Array.from({ length: ticks + 1 }, (_, i) => {
      const mark = document.createElement('span')
      mark.textContent = Number(((shot.duration * i) / ticks).toFixed(1)) + 's'
      return mark
    }),
  )
}

import type { Frame } from './imageFilm.ts'
import { sceneLimit, type BoardEdit } from '../ai/storyboard.ts'
import type { Entrance } from '../photo/continuity.ts'

// Seconds the arm may spend on each scene, at its natural speed.
export const sceneLengths = [30, 60, 90, 120, 180]
export const defaultSceneLength = 90
export const lengthOptions = sceneLengths.map(s =>
  `<option value="${s}"${s === defaultSceneLength ? ' selected' : ''}>${s < 120 ? s + ' s' : s / 60 + ' min'}</option>`).join('')

export const sandEngines = { classic: 'Classic', orbit: 'Mica Orbit', local: 'Local AI', director: 'AI Director' }

// A scene is a frame of the film plus its place on the canvas. Film order is
// the order of the list. Positions only lay the cards out.
export type Scene = Frame & {
  id: string
  left: number
  top: number
  // Names the stored picture, so an unchanged one is never written twice.
  picture?: string
  // The prompt a generated picture was made from. Uploads have none.
  made?: string
}
export type Note = { id: string; text: string; by: 'you' | 'studio'; left: number; top: number }
export type Board = { title: string; idea: string; scenes: Scene[]; notes: Note[] }
export type Message = { role: 'user' | 'assistant'; text: string; edits?: string[] }

export const entrances: Record<Entrance, string> = {
  auto: 'Auto', carry: 'Carry', isolate: 'Keep part', clear: 'Clear',
}
export const card = { width: 300, height: 400 }
export const sticky = { width: 200, height: 132 }
const pitch = { x: card.width + 108, y: card.height + 76 }
// Short films read larger in three columns. Long ones stay on one screen.
const columnsFor = (count: number) => count <= 6 ? 3 : count <= 12 ? 4 : 6

export const newId = () => Math.random().toString(36).slice(2, 8).padEnd(6, '0')
export const blank = (): Board => ({ title: 'Untitled film', idea: '', scenes: [], notes: [] })
export const newScene = (title: string, prompt = ''): Scene =>
  ({ id: newId(), title, prompt, x: 50, y: 50, zoom: 100, left: 0, top: 0 })

const slot = (i: number, columns: number) => ({ left: (i % columns) * pitch.x, top: Math.floor(i / columns) * pitch.y })
export const isTidy = (scenes: Scene[]) => scenes.every((s, i) => {
  const { left, top } = slot(i, columnsFor(scenes.length))
  return s.left === left && s.top === top
})

type Box = { left: number; top: number }
const overlaps = (a: Box, w: number, h: number, b: Box) =>
  a.left < b.left + card.width + 16 && a.left + w + 16 > b.left && a.top < b.top + card.height + 16 && a.top + h + 16 > b.top

const below = (board: Board) => Math.max(0, ...board.scenes.map(s => s.top + card.height)) + 40

// Rows in film order, read like a comic. Notes keep their place unless a
// card lands on them.
export function tidy(board: Board) {
  board.scenes.forEach((scene, i) => Object.assign(scene, slot(i, columnsFor(board.scenes.length))))
  for (const note of board.notes)
    if (board.scenes.some(s => overlaps(note, sticky.width, sticky.height, s))) note.top = below(board)
}

// A new note goes in the free space beside the last scene, then below.
export function placeNote(board: Board): Box {
  const last = board.scenes.at(-1)
  const spots: Box[] = []
  if (last) for (let i = 0; i < 4; i++)
    spots.push({ left: last.left + card.width + 60 + Math.floor(i / 2) * (sticky.width + 20), top: last.top + (i % 2) * (sticky.height + 20) })
  for (let i = 0; i < 40; i++) spots.push({ left: i * (sticky.width + 20), top: below(board) })
  return spots.find(spot =>
    !board.scenes.some(s => overlaps(spot, sticky.width, sticky.height, s)) &&
    !board.notes.some(n => Math.abs(n.left - spot.left) < sticky.width && Math.abs(n.top - spot.top) < sticky.height)) ?? spots[0]
}

// Keep a tidy board tidy. On a hand-arranged one, put the scene in the
// first free place beside the one it follows and move nothing else.
export function insertScene(board: Board, scene: Scene, index = board.scenes.length) {
  const neat = isTidy(board.scenes)
  const before = board.scenes[index - 1] ?? board.scenes[index]
  if (!neat && before) {
    scene.left = before.left + pitch.x
    scene.top = before.top
    while (board.scenes.some(s => overlaps(scene, card.width, card.height, s))) scene.top += pitch.y
  }
  board.scenes.splice(index, 0, scene)
  if (neat) tidy(board)
}

export function moveScene(board: Board, id: string, index: number) {
  const from = board.scenes.findIndex(s => s.id === id)
  if (from < 0) return
  const neat = isTidy(board.scenes)
  const [scene] = board.scenes.splice(from, 1)
  board.scenes.splice(Math.max(0, Math.min(board.scenes.length, index)), 0, scene)
  if (neat) tidy(board)
}

export function removeScene(board: Board, id: string) {
  const neat = isTidy(board.scenes)
  board.scenes = board.scenes.filter(s => s.id !== id)
  if (neat) tidy(board)
}

export const copyBoard = (board: Board): Board => ({
  ...board, scenes: board.scenes.map(s => ({ ...s })), notes: board.notes.map(n => ({ ...n })),
})

export const outdated = (scene: Scene) =>
  !!scene.picture && scene.made !== undefined && scene.made.trim() !== scene.prompt.trim()

// Apply the AI's edits to a copy. An edit that names a scene which has since
// gone is skipped and counted, so one slip never loses the whole reply.
export function applyEdits(current: Board, edits: BoardEdit[]) {
  const board = copyBoard(current)
  const ids = new Map<string, string>()
  const touched = new Set<string>()
  const lines: string[] = []
  let skipped = 0
  const find = (id: string | null) => board.scenes.find(s => s.id === (ids.get(id ?? '') ?? id))
  const follow = (after: string | null) => {
    if (after === 'start') return 0
    const scene = find(after)
    return scene ? board.scenes.indexOf(scene) + 1 : board.scenes.length
  }
  function write(scene: Scene, edit: BoardEdit) {
    const changed: string[] = []
    const set = <K extends keyof Scene>(key: K, value: Scene[K], name: string) => {
      if (scene[key] === value) return
      scene[key] = value
      changed.push(name)
    }
    if (edit.title?.trim()) set('title', edit.title.trim().slice(0, 48), 'title')
    if (edit.prompt?.trim()) set('prompt', edit.prompt.trim().slice(0, 1200), 'description')
    if (edit.direction !== null) set('direction', edit.direction.trim().slice(0, 500) || undefined, 'direction')
    if (edit.entrance) set('entrance', edit.entrance === 'auto' ? undefined : edit.entrance, 'entrance')
    if (edit.hold !== null) set('hold', Math.max(1, Math.min(12, Math.round(edit.hold))), 'hold')
    return changed
  }
  for (const edit of edits) {
    const scene = find(edit.id)
    if (edit.do === 'add') {
      if (board.scenes.length >= sceneLimit || !edit.prompt?.trim() && !edit.title?.trim()) { skipped++; continue }
      const added = newScene('Scene ' + (board.scenes.length + 1))
      write(added, edit)
      insertScene(board, added, follow(edit.after))
      if (edit.id) ids.set(edit.id, added.id)
      touched.add(added.id)
      lines.push('Added “' + added.title + '”')
    } else if (edit.do === 'note') {
      if (!edit.text?.trim()) { skipped++; continue }
      const note: Note = { id: newId(), text: edit.text.trim().slice(0, 500), by: 'studio', ...placeNote(board) }
      board.notes.push(note)
      touched.add(note.id)
      lines.push('Left a note')
    } else if (edit.do === 'film') {
      if (edit.title?.trim() && edit.title.trim() !== board.title) {
        board.title = edit.title.trim().slice(0, 48)
        lines.push('Named the film “' + board.title + '”')
      }
      if (edit.text?.trim() && edit.text.trim() !== board.idea) {
        board.idea = edit.text.trim()
        lines.push('Wrote the story brief')
      }
    } else if (!scene) skipped++
    else if (edit.do === 'remove') {
      removeScene(board, scene.id)
      touched.delete(scene.id)
      lines.push('Removed “' + scene.title + '”')
    } else if (edit.do === 'move') {
      const index = edit.after === scene.id ? board.scenes.indexOf(scene) : follow(edit.after)
      const from = board.scenes.indexOf(scene)
      moveScene(board, scene.id, index > from ? index - 1 : index)
      touched.add(scene.id)
      lines.push('Moved “' + scene.title + '” to ' + (board.scenes.findIndex(s => s.id === scene.id) + 1))
    } else {
      const name = scene.title
      const changed = write(scene, edit)
      if (!changed.length) continue
      touched.add(scene.id)
      lines.push('Changed “' + name + '” · ' + changed.join(', '))
    }
  }
  if (skipped) lines.push(skipped + (skipped === 1 ? ' edit' : ' edits') + ' could not be applied')
  return { board, touched, lines }
}

// Everything the sand depends on. Titles and holds are left out because a
// finished film can take new ones without being drawn again.
export function filmKey(board: Board, method: string, length = defaultSceneLength) {
  const directed = method === 'director'
  return JSON.stringify(['shaded', length, method, directed ? board.idea : '', board.scenes.map((s, i) => [
    s.picture, s.x, s.y, s.zoom, i ? s.entrance ?? 'auto' : '',
    i && s.entrance === 'isolate' ? s.subject : null, directed ? [s.prompt, s.direction ?? ''] : null,
  ])])
}

// The selectors belong to the next drawing. A saved film can predate
// both the selected engine and the scene length control.
export function savedDrawing(key?: string) {
  if (!key) return ''
  let parts: unknown
  try {
    parts = JSON.parse(key)
  } catch {
    return ''
  }
  if (!Array.isArray(parts)) return ''
  const timed = ['shaded', 'gather', 'carved'].includes(parts[0])
  const engine = parts[timed ? 2 : 0]
  // Retired engines can still identify an existing film.
  const labels = { ...sandEngines, fidelity: 'Fidelity' }
  if (typeof engine !== 'string' || !Object.hasOwn(labels, engine)) return ''
  const pace = timed && sceneLengths.includes(parts[1]) ? ' · ' + parts[1] + ' s per scene' : ''
  return 'Saved film · ' + labels[engine as keyof typeof labels] + pace
}

// The board as the AI reads it.
export function describeBoard(board: Board, selected?: string, film = 'none') {
  return JSON.stringify({
    title: board.title, brief: board.idea, film,
    selected: board.scenes.some(s => s.id === selected) ? selected : null,
    scenes: board.scenes.map((s, i) => ({
      number: i + 1, id: s.id, title: s.title, prompt: s.prompt, direction: s.direction ?? '',
      entrance: i ? s.entrance ?? 'auto' : 'opening', hold: s.hold ?? 'auto',
      picture: !s.picture ? 'none' : outdated(s) ? 'outdated' : s.made === undefined ? 'uploaded' : 'made',
    })),
    notes: board.notes.filter(n => n.text.trim()).map(n => ({ by: n.by === 'you' ? 'user' : 'you', text: n.text })),
  })
}

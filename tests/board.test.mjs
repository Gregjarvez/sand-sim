import assert from 'node:assert/strict'
import test from 'node:test'
import {
  applyEdits, blank, describeBoard, filmKey, insertScene, isTidy, moveScene, newScene, outdated, placeNote, removeScene, savedDrawing, tidy,
} from '../src/storyboard/board.ts'
import { sceneLimit } from '../src/ai/storyboard.ts'
import { labelFilm, scenes, compositionId, compositionTitle, finishScene } from '../src/story/composition.ts'

const edit = (change) => ({ do: 'change', id: null, after: null, title: null, prompt: null, direction: null, entrance: null, hold: null, text: null, ...change })
function film(...titles) {
  const board = blank()
  for (const title of titles) insertScene(board, newScene(title, title + ' prompt'))
  return board
}
const names = (board) => board.scenes.map(s => s.title).join('')

test('an AI reply plans a film, naming its own new scenes to place later ones', () => {
  const { board, touched, lines } = applyEdits(blank(), [
    edit({ do: 'film', title: 'First flight', text: 'Quiet and warm.' }),
    edit({ do: 'add', id: 'n1', title: 'A', prompt: 'One' }),
    edit({ do: 'add', id: 'n2', after: 'n1', title: 'C', prompt: 'Three', hold: 40, entrance: 'clear' }),
    edit({ do: 'add', id: 'n3', after: 'n1', title: 'B', prompt: 'Two' }),
    edit({ do: 'add', after: 'start', title: '0', prompt: 'Zero' }),
    edit({ do: 'note', text: 'A feather?' }),
  ])
  assert.equal(names(board), '0ABC')
  assert.equal(board.title, 'First flight')
  assert.equal(board.idea, 'Quiet and warm.')
  assert.equal(board.scenes[3].hold, 12)
  assert.equal(board.scenes[3].entrance, 'clear')
  assert.equal(board.notes[0].by, 'studio')
  assert.ok(isTidy(board.scenes))
  assert.equal(touched.size, 5)
  assert.equal(lines.length, 7)
})

test('edits change only what they name and skip scenes that have gone', () => {
  const before = film('A', 'B', 'C')
  const [a, b, c] = before.scenes
  b.picture = 'p1'
  b.made = b.prompt
  const { board, lines, touched } = applyEdits(before, [
    edit({ id: b.id, prompt: 'A new B' }),
    edit({ do: 'move', id: c.id, after: 'start' }),
    edit({ do: 'remove', id: a.id }),
    edit({ id: 'gone', title: 'Z' }),
  ])
  assert.equal(names(board), 'CB')
  assert.equal(board.scenes[1].picture, 'p1', 'the picture stays until you redo it')
  assert.ok(outdated(board.scenes[1]))
  assert.ok(!touched.has(a.id))
  assert.equal(lines.at(-1), '1 edit could not be applied')
  assert.equal(names(before), 'ABC', 'the board before the reply is untouched, so it can be undone')
  assert.equal(before.scenes[1].prompt, 'B prompt')
})

test('a full board takes no more scenes', () => {
  const full = film(...Array.from({ length: sceneLimit }, () => 'x'))
  const { board, lines } = applyEdits(full, [edit({ do: 'add', title: 'One more', prompt: 'x' })])
  assert.equal(board.scenes.length, sceneLimit)
  assert.equal(lines.length, 1)
})

test('a tidy board reflows, a hand-arranged one keeps its places', () => {
  const board = film('A', 'B', 'C')
  moveScene(board, board.scenes[2].id, 0)
  assert.equal(names(board), 'CAB')
  assert.ok(isTidy(board.scenes))
  board.scenes[1].left += 900
  board.scenes[1].top += 40
  const placed = board.scenes.map(s => [s.left, s.top])
  insertScene(board, newScene('D'), 1)
  assert.equal(names(board), 'CDAB')
  assert.deepEqual(board.scenes.filter(s => s.title !== 'D').map(s => [s.left, s.top]), placed)
  for (const a of board.scenes) for (const b of board.scenes)
    assert.ok(a === b || Math.abs(a.left - b.left) >= 300 || Math.abs(a.top - b.top) >= 400, 'no cards overlap')
  removeScene(board, board.scenes[1].id)
  assert.ok(!isTidy(board.scenes))
  tidy(board)
  assert.ok(isTidy(board.scenes))
})

test('new notes never cover a card or each other', () => {
  const board = film('A', 'B', 'C', 'D')
  for (let i = 0; i < 8; i++) board.notes.push({ id: 'n' + i, text: 'x', by: 'you', ...placeNote(board) })
  for (const note of board.notes) {
    for (const s of board.scenes)
      assert.ok(note.left >= s.left + 300 || note.left + 200 <= s.left || note.top >= s.top + 400 || note.top + 132 <= s.top)
    for (const other of board.notes)
      assert.ok(note === other || Math.abs(note.left - other.left) >= 200 || Math.abs(note.top - other.top) >= 132)
  }
})

test('only changes that reach the sand make a film out of date', () => {
  const board = film('A', 'B')
  board.scenes.forEach((s, i) => { s.picture = 'p' + i })
  const key = (method = 'classic', length) => filmKey(board, method, length)
  const drawn = key()
  board.title = 'Renamed'
  board.scenes[0].title = 'Dawn'
  board.scenes[1].hold = 9
  board.scenes[1].left += 400
  board.scenes[1].prompt = 'Other words'
  board.scenes[1].direction = 'Eyes last'
  assert.equal(key(), drawn)
  assert.notEqual(key('local'), drawn)
  assert.notEqual(key('classic', 30), drawn)
  const directed = key('director')
  board.scenes[1].direction = 'Feet last'
  assert.notEqual(key('director'), directed)
  board.scenes[1].zoom = 120
  assert.notEqual(key(), drawn)
})

test('the saved film identifies its own engine and pace across planner versions', () => {
  const key = filmKey(film('Day', 'Night'), 'classic', 90)
  const previous = key.replace('"shaded"', '"gather"')
  assert.notEqual(key, previous)
  assert.equal(savedDrawing(previous), 'Saved film · Classic · 90 s per scene')
  assert.equal(savedDrawing('["shaded",90,"fidelity","",[]]'), 'Saved film · Fidelity · 90 s per scene')
  assert.equal(savedDrawing(key), savedDrawing(previous))
  assert.equal(savedDrawing('["carved",30,"director","",[]]'), 'Saved film · AI Director · 30 s per scene')
  assert.equal(savedDrawing('["local","",[]]'), 'Saved film · Local AI')
  for (const invalid of [undefined, 'older', '{}', '["unknown"]']) assert.equal(savedDrawing(invalid), '')
})

test('the AI sees which pictures exist and which scene is selected', () => {
  const board = film('A', 'B', 'C')
  board.scenes[0].picture = 'p'
  board.scenes[1].picture = 'q'
  board.scenes[1].made = 'older words'
  const seen = JSON.parse(describeBoard(board, board.scenes[1].id))
  assert.deepEqual(seen.scenes.map(s => s.picture), ['uploaded', 'outdated', 'none'])
  assert.equal(seen.selected, board.scenes[1].id)
  assert.equal(JSON.parse(describeBoard(board, 'gone')).selected, null)
})

test('a library film takes current names and holds without changing a stroke', () => {
  const mark = (x) => ({ points: [[x, 10], [x, 40]], radius: 8, tool: 'finger' })
  let strokes = finishScene([mark(10), mark(20)], 'One', 3, 1, 'Old')
  strokes = finishScene(strokes.concat(mark(30)), 'Two', 4)
  const film = labelFilm(strokes, 'id-1', 'New name', [{ title: 'Dawn', hold: 6 }, { title: 'Dusk', hold: 2 }])
  assert.equal(compositionTitle(film), 'New name')
  assert.equal(compositionId(film), 'id-1')
  assert.deepEqual(scenes(film).map(s => [s.title, s.hold]), [['Dawn', 6], ['Dusk', 2]])
  assert.deepEqual(film.map(s => s.points), strokes.map(s => s.points))
  assert.equal(compositionId(finishScene(film, 'Dawn', 5, 1)), 'id-1', 'editing a scene keeps its board')
  // An earlier film with a different number of scenes keeps its own names.
  assert.equal(scenes(labelFilm(strokes, 'id-1', 'New', [{ title: 'Dawn', hold: 6 }]))[0].title, 'One')
})

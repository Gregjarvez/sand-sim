import assert from 'node:assert/strict'
import test from 'node:test'
import { gestures } from '../src/tools/gesture.ts'
import { applyContact, bareSeed, grains } from '../src/sand/grains.ts'
import { aiCols, aiRows } from '../src/photo/guidance.ts'
import { height, width } from '../src/sand/sand.ts'
import { clearTray } from '../src/photo/continuity.ts'
import { chooseEntrance, planEntrance, storyboardTray } from '../src/photo/entrance.ts'

const tray = () => grains(width, height, bareSeed())
const blank = () => new Uint8ClampedArray(aiCols * aiRows * 4).fill(255)
const options = { entrance: 'auto', contrast: 1.1, seconds: 90 }
const pour = { action: 'pour', tool: 'finger', radius: 50, points: [[780, 260], [1270, 540]] }

function play(bed, strokes) {
  gestures(strokes).samples.forEach((s, i, all) => applyContact(bed, s, all[i - 1]))
}

test('Auto protects legibility, shared shape and grains before rating a quick visible change', () => {
  const gentle = { fit: 1, detail: 1, continuity: 1, kept: 1, burst: 0.1, duration: 10 }
  const expressive = { ...gentle, fit: 0.9, detail: 0.9, continuity: 0.92, kept: 0.9, burst: 0.2 }
  const fast = { ...gentle, burst: 0.9 }
  const choices = [gentle, expressive, { ...fast, fit: 0.89 }, { ...fast, detail: 0.89 },
    { ...fast, continuity: 0.91 }, { ...fast, kept: 0.89 }, { ...expressive, burst: 0.3, duration: 40 }]
  assert.equal(chooseEntrance(choices), expressive)
})

test('forking a settled tray preserves partial pickup, recycled grains and future random draws', () => {
  const bed = tray()
  play(bed, [pour, { ...pour, action: 'lift', radius: 28, pressure: 0.35 }])
  const trial = grains(width, height, bed.settledSeed())
  const next = [{ ...pour, action: undefined, pressure: 0.42 }, pour]
  play(trial, next)
  play(bed, next)
  assert.deepEqual(trial.settledSeed(), bed.settledSeed())
  trial.reset()
  play(trial, next)
  assert.deepEqual(trial.coverage, bed.coverage)
})

test('a redraw starts on the incoming grains and only the chosen hand reaches the next scene', () => {
  for (const redrawn of [false, true]) {
    const board = storyboardTray(), replay = tray()
    const picture = blank()
    const frame = { ...options, entrance: 'carry', marks: [pour] }
    const opening = board.advance(picture, frame)
    play(replay, opening.hand)
    assert.throws(() => board.redraw(frame), /No scene/)
    const first = board.advance(picture, frame, undefined, true)
    const mark = { ...pour, points: [[100, 400], [600, 500]], radius: 24 }
    const revised = board.redraw({ contrast: 1.3, marks: [mark] })
    assert.throws(() => board.redraw(frame), /No scene/)
    assert.notDeepEqual(first.surface.loads, revised.surface.loads)
    board.select(redrawn)
    const chosen = redrawn ? revised : first
    play(replay, chosen.hand)
    assert.deepEqual(chosen.surface.coverage, replay.coverage)
    const next = board.advance(picture, frame)
    play(replay, next.hand)
    assert.deepEqual(next.surface.loads, replay.loads)
    assert.deepEqual(next.surface.coverage, replay.coverage)
  }
})

test('a shared figure survives, then a blank target clears in six passes on the same grains as playback', () => {
  const picture = blank()
  for (let y = 160; y < 270; y++) picture.fill(20, 4 * (aiCols * y + 154), 4 * (aiCols * y + 247))
  const planner = tray(), replay = tray()
  const first = planEntrance(picture, options, undefined, planner)
  play(planner, [pour])
  const next = planEntrance(picture, options, undefined, planner)
  assert.equal(next.entrance, 'carry')
  play(replay, first.hand.concat(pour, next.hand))
  assert.deepEqual(replay.settledSeed(), planner.settledSeed())
  const last = planEntrance(blank(), options, undefined, planner)
  assert.equal(last.entrance, 'clear')
  assert.equal(last.hand.length, 6)
  assert.ok(last.hand.every(s => s.action === 'lift'))
  play(replay, last.hand)
  assert.equal(replay.count, 0)
  assert.deepEqual(replay.settledSeed(), planner.settledSeed())
})

test('a pinned entrance bypasses automatic comparison and uses the selected circle', () => {
  const subject = { x: 73, y: 46, radius: 14 }
  for (const entrance of ['isolate', 'clear', 'carry']) {
    const bed = tray()
    play(bed, [pour])
    const choice = planEntrance(blank(), { ...options, entrance, subject, marks: [pour] }, undefined, bed)
    assert.equal(choice.entrance, entrance)
    if (entrance === 'isolate') {
      const pinned = clearTray(subject)
      assert.deepEqual(choice.hand.slice(0, pinned.length), pinned)
    }
    assert.equal(choice.hand.at(-1).action, 'pour')
    const replay = tray()
    play(replay, [pour, ...choice.hand])
    assert.deepEqual(replay.settledSeed(), bed.settledSeed())
  }
})

test('Auto rehearses a large change without replacing the bed with its clean reference', () => {
  const picture = right => {
    const pixels = blank()
    const start = right ? 370 : 60
    for (let y = 150; y < 295; y++) {
      for (let x = start; x < start + 200; x++) {
        const i = 4 * (aiCols * y + x)
        pixels.fill(20, i, i + 3)
      }
    }
    return pixels
  }
  const quick = { ...options, seconds: 30 }
  const planner = tray(), replay = tray()
  const before = picture(false)
  const first = planEntrance(before, quick, undefined, planner)
  const original = planner.count
  const next = planEntrance(picture(true), { ...quick, before }, undefined, planner)
  assert.ok(original > 0 && planner.count >= original)
  assert.equal(next.entrance, 'carry')
  assert.ok(next.hand.some(s => s.expression?.gather))
  assert.ok(next.hand.every(s => s.action !== 'lift'))
  play(replay, first.hand.concat(next.hand))
  assert.deepEqual(replay.settledSeed(), planner.settledSeed())
})

// Several short passes round a shape have to run into each other. The square
// ends of a thin lip would notch its rim.
test('a planned scene opens and moves its shapes with the felt edge of the blade', () => {
  const eyes = blank(), tree = blank()
  for (let y = 0; y < aiRows; y++) for (let x = 0; x < aiCols; x++) {
    const i = 4 * (aiCols * y + x)
    const eye = Math.min(Math.hypot(x - 225, y - 215), Math.hypot(x - 455, y - 215))
    if (Math.hypot(x - 340, y - 210) > 165 || (Math.abs(x - 320) < 14 && y > 120)) tree.fill(15, i, i + 3)
    if (eye < 38 || y > 300) eyes.fill(15, i, i + 3)
  }
  const bed = tray()
  const choice = { ...options, subject: { x: 50, y: 45, radius: 22 } }
  const blades = [...planEntrance(tree, { ...choice, entrance: 'carry' }, undefined, bed).hand,
    ...planEntrance(eyes, { ...choice, entrance: 'isolate', before: tree }, undefined, bed).hand]
    .filter(s => s.tool === 'palm')
  assert.ok(blades.some(s => s.points.length === 2) && blades.some(s => s.points.length > 2), 'both short and long passes')
  assert.ok(blades.every(s => s.expression.lip === false))
})

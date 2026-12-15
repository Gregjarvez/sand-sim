import assert from 'node:assert/strict'
import test from 'node:test'
import { appendScene, compose, compositionTitle, finishScene, scenes, sceneTimes } from '../src/lightbox/composition.ts'
import { schedule } from '../src/lightbox/changer.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { pourHeight } from '../src/lightbox/pivot.ts'
import { timeline } from '../src/lightbox/prelude.ts'
import { cols, rows, interpret } from '../src/lightbox/photo.ts'

const tap = { tool: 'finger', points: [[300, 300]], radius: 10 }
const pour = { ...tap, action: 'pour', points: [[500, 300], [710, 300]] }
test('the scene editor keeps the original drawing immutable and never adds empty scenes', () => {
  const first = [tap]
  const pair = appendScene(first, [pour])
  assert.equal(compositionTitle(first), undefined)
  assert.equal(tap.hold, undefined)
  assert.deepEqual(scenes(pair).map(s => s.end), [0, 1])
  assert.equal(appendScene(pair, []), pair)
  const edited = finishScene(pair, 'Dawn', 6, 0)
  assert.equal(scenes(pair)[0].hold, 3)
  assert.equal(scenes(edited)[0].hold, 6)
  assert.deepEqual(scenes(appendScene(edited, [tap])).map(s => s.title), ['Dawn', 'Scene 2', 'Scene 3'])
})

test('the reveal lands inside the parked interval before the tool exchange and refill', () => {
  const marks = compose('Tides', [{ title: 'Water', strokes: [tap] }, { title: 'Sky', strokes: [pour] }])
  const motion = gestures(marks)
  const tools = schedule(motion.samples, 'sleeve', pourHeight)
  const film = timeline(motion, false, true, 1, tools)
  const cues = sceneTimes(marks, motion.samples, film.firstContact, film.duration)
  const parked = motion.samples[0].parkedAt
  assert.ok(Math.abs(cues[0].reveal * film.duration - film.firstContact - parked - 2) < 1e-6)
  assert.equal(cues[1].reveal, 1)
})

test('a bright next image reshapes existing grains while identical bare glass needs no work', () => {
  const pixels = new Uint8ClampedArray(cols * rows * 4).fill(255)
  const options = { detail: 0.85, contrast: 1, texture: 0, relief: 0, passes: 2, material: 'river' }
  assert.equal(interpret(pixels, options).strokes.length, 0)
  const previous = [{ ...pour, radius: 60, points: [[120, 310], [1240, 310]] }]
  const result = interpret(pixels, { ...options, previous })
  assert.ok(result.strokes.some(s => s.tool === 'palm' && s.expression))
  assert.ok(result.strokes.every(s => s.action !== 'pour'))
  assert.ok(result.errors.at(-1) < result.errors[0])
})

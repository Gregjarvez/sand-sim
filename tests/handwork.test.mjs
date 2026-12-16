import assert from 'node:assert/strict'
import test from 'node:test'
import { applyContact, bareSeed, grains } from '../src/lightbox/grains.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { handwork } from '../src/lightbox/handwork.ts'
import { aiCols, aiRows } from '../src/lightbox/photo.ts'
import { height, width } from '../src/lightbox/sand.ts'

// A dark figure, body and head, on pale ground.
function figure(at) {
  const pixels = new Uint8ClampedArray(aiCols * aiRows * 4).fill(255)
  for (let y = 0; y < aiRows; y++) for (let x = 0; x < aiCols; x++) {
    const body = Math.abs(x - at) < 22 && y > 170 && y < 360
    const head = (x - at) ** 2 + (y - 145) ** 2 < 24 ** 2
    if (body || head) pixels.fill(25, 4 * (y * aiCols + x), 4 * (y * aiCols + x) + 3)
  }
  return pixels
}
const focus = at => ({
  focus: Float32Array.from({ length: aiCols * aiRows }, (_, i) => Number(Math.abs(i % aiCols - at) < 45 && Math.floor(i / aiCols) > 110)),
  contour: new Float32Array(aiCols * aiRows),
})
const options = { contrast: 1.1, seconds: 90 }
const tray = () => grains(width, height, bareSeed())
function play(bed, strokes) {
  const { samples } = gestures(strokes)
  samples.forEach((s, i) => applyContact(bed, s, samples[i - 1] ?? s))
}
function depth(bed, x, y, r = 12) {
  let sum = 0, n = 0
  for (let v = y - r; v <= y + r; v++) for (let u = x - r; u <= x + r; u++, n++) sum += bed.coverage[v * width + u] / 256
  return sum / n
}

test('a figure is carved out of a plain bed of sand in a few gestures', () => {
  const bed = tray()
  const { strokes } = handwork(figure(300), options, focus(300), bed)
  assert.ok(strokes.length > 2 && strokes.length < 60, strokes.length + ' strokes')
  assert.ok(gestures(strokes).duration < options.seconds)
  assert.ok(strokes.every(s => (s.speed ?? 1) <= 2))
  // Before the hand goes in, the sand beside the figure is as deep as in it.
  const carved = strokes.findIndex(s => s.action !== 'pour')
  assert.ok(carved > 0 && strokes.slice(carved).every(s => s.action !== 'pour' || s.radius < 5))
  const laid = tray()
  play(laid, strokes.slice(0, carved))
  assert.ok(depth(laid, 600, 520) > 1.5)
  assert.ok(depth(laid, 665, 520) > 0.6 * depth(laid, 600, 520))
  // Afterwards the figure is what was left standing.
  assert.ok(depth(bed, 600, 520) > 1.5)
  assert.ok(depth(bed, 600, 290) > 1.5)
  assert.ok(depth(bed, 665, 520) < 0.3)
  assert.ok(depth(bed, 900, 520) < 0.1)
})

test('playing the strokes gives exactly the sand that was planned', () => {
  const planned = tray(), played = tray()
  play(played, handwork(figure(300), options, focus(300), planned).strokes)
  assert.deepEqual(played.coverage, planned.coverage)
})

test('the next scene wipes what moved and leaves the rest alone', () => {
  const bed = tray()
  handwork(figure(200), options, focus(200), bed)
  const again = handwork(figure(200), options, focus(200), bed).strokes
  assert.ok(again.length < 6, again.length + ' strokes for the same picture')
  const { strokes } = handwork(figure(480), options, focus(480), bed)
  assert.ok(strokes.some(s => s.action === 'lift'))
  assert.ok(depth(bed, 400, 520) < 0.3)
  assert.ok(depth(bed, 960, 520) > 1.5)
})

test('a shorter scene gets fewer marks, not a faster hand', () => {
  const busy = figure(300)
  for (let k = 0; k < 24; k++) for (let y = 40; y < 420; y++) for (let x = 380 + 12 * k; x < 386 + 12 * k; x++)
    busy.fill(30, 4 * (y * aiCols + x), 4 * (y * aiCols + x) + 3)
  const draw = seconds => handwork(busy, { ...options, seconds }, focus(300), tray()).strokes
  const short = draw(15), long = draw(120)
  assert.ok(short.length < long.length)
  assert.deepEqual(new Set(short.map(s => s.speed)), new Set(long.map(s => s.speed)))
})

test('an empty picture leaves the glass clear', () => {
  const blank = new Uint8ClampedArray(aiCols * aiRows * 4).fill(255)
  assert.deepEqual(handwork(blank, options, undefined, tray()).strokes, [])
})

test('a stream piles to a firm edge and a throw lands in streaks', () => {
  const line = grip => {
    const bed = tray()
    play(bed, [{ action: 'pour', tool: 'finger', grip, radius: 40, pressure: 0.6, points: [[200, 460], [1100, 460]] }])
    // Mean depth of each row across the pour.
    return Array.from({ length: 121 }, (_, j) => {
      let sum = 0
      for (let x = 400; x < 900; x++) sum += bed.coverage[(400 + j) * width + x] / 256 / 500
      return sum
    })
  }
  const stream = line('stream'), sifted = line(undefined), thrown = line('throw')
  assert.ok(stream[60 - 30] > 0.6 * stream[60])
  assert.ok(sifted[60 - 30] < 0.5 * sifted[60])
  assert.ok(stream[60 - 50] < 0.05 * stream[60])
  const rough = rows => rows.slice(40, 80).reduce((sum, v, i, all) => sum + (i ? Math.abs(v - all[i - 1]) : 0), 0) / Math.max(...rows)
  assert.ok(rough(thrown) > 1.3 * rough(sifted), rough(thrown) + ' against ' + rough(sifted))
})

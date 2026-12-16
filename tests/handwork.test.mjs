import assert from 'node:assert/strict'
import test from 'node:test'
import { applyContact, bareSeed, grains } from '../src/lightbox/grains.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { handwork } from '../src/lightbox/handwork.ts'
import { aiCols, aiRows } from '../src/lightbox/photo.ts'
import { unit } from '../src/lightbox/pour.ts'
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

test('a change of position carries the original grains all the way to the new figure', () => {
  const bed = tray()
  handwork(figure(200), options, focus(200), bed)
  const again = handwork(figure(200), options, focus(200), bed).strokes
  assert.ok(again.length < 6, again.length + ' strokes for the same picture')
  const count = bed.count
  const { strokes } = handwork(figure(480), options, focus(480), bed)
  assert.ok(strokes.some(s => s.expression?.gather))
  assert.ok(strokes.some(s => s.tool === 'blend'))
  assert.ok(strokes.every(s => !s.action))
  assert.equal(bed.count, count)
  let transferred = 0
  for (let i = 0; i < count; i++) {
    if (Math.abs(bed.x[i] / unit - 960) < 48 && Math.abs(bed.y[i] / unit - 480) < 245) transferred++
  }
  assert.ok(transferred > count * 0.95, transferred + ' of ' + count)
  assert.ok(depth(bed, 400, 520) < 0.3)
  assert.ok(depth(bed, 960, 520) > 1.5)
})

test('the worker can leave one figure completely still while it moves another', () => {
  const bed = tray()
  const first = figure(115)
  const pair = x => figure(x).map((v, i) => Math.min(v, first[i]))
  const before = pair(301)
  handwork(before, options, undefined, bed)
  const count = bed.count, x = bed.x.slice(0, count), y = bed.y.slice(0, count)
  const { strokes } = handwork(pair(520), { ...options, before }, undefined, bed)
  assert.ok(strokes.some(s => s.expression?.gather))
  assert.ok(strokes.every(s => !s.action))
  assert.equal(bed.count, count)
  let still = 0
  for (let i = 0; i < count; i++) if (x[i] < 335 * unit) {
    assert.equal(bed.x[i], x[i])
    assert.equal(bed.y[i], y[i])
    still++
  }
  assert.ok(still > 50000)
  assert.ok(depth(bed, 602, 510) < 0.3)
  assert.ok(depth(bed, 1040, 510) > 1.5)
})

test('a directed highlight moves sand and only an explicit clear empties the tray', () => {
  const bed = tray(), before = figure(300)
  handwork(before, options, undefined, bed)
  const count = bed.count
  const mark = { action: 'lift', tool: 'finger', points: [[600, 460], [600, 560]], radius: 15 }
  const { strokes } = handwork(before, { ...options, before, marks: [mark] }, undefined, bed)
  assert.equal(strokes.length, 1)
  assert.equal(mark.action, 'lift')
  assert.equal(strokes[0].action, undefined)
  assert.equal(bed.count, count)
  assert.ok(depth(bed, 600, 510, 5) < 0.1)
  const blank = new Uint8ClampedArray(before.length).fill(255)
  const fresh = handwork(blank, { ...options, before, clear: true }, undefined, bed)
  assert.ok(fresh.strokes.every(s => s.action === 'lift'))
  assert.equal(bed.count, 0)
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

function crescentPixels(angle) {
  const pixels = new Uint8ClampedArray(aiCols * aiRows * 4).fill(255)
  const cx = 310 + 55 * Math.cos(angle), cy = 230 + 55 * Math.sin(angle)
  for (let y = 0; y < aiRows; y++) for (let x = 0; x < aiCols; x++) {
    const i = (y * aiCols + x) * 4
    if (Math.hypot(x - 310, y - 230) < 122 && Math.hypot(x - cx, y - cy) > 113) pixels.fill(20, i, i + 3)
  }
  return pixels
}

test('a dark crescent on bare glass is poured along its middle in one pass', () => {
  const pixels = crescentPixels(0.6)
  const bed = tray()
  const { strokes } = handwork(pixels, options, undefined, bed)
  assert.equal(strokes.length, 1)
  assert.equal(strokes[0].grip, 'stream')
  assert.ok(strokes[0].expression.pace)
  assert.ok(depth(bed, 430, 460) > 2)
  assert.ok(depth(bed, 620, 460) < 0.01)
  const replay = tray()
  play(replay, strokes)
  assert.deepEqual(bed.coverage, replay.coverage)
})

test('the quick pour yields to a fuller drawing when a separate detail would be lost', () => {
  const pixels = crescentPixels(0.6)
  for (let y = 135; y < 166; y++) for (let x = 435; x < 466; x++) {
    const i = (y * aiCols + x) * 4
    if (Math.hypot(x - 450, y - 150) < 15) pixels.fill(20, i, i + 3)
  }
  const bed = tray()
  const { strokes } = handwork(pixels, options, undefined, bed)
  assert.ok(strokes.length > 1)
  assert.ok(depth(bed, 900, 300, 6) > 1)
})

test('a backlit crescent is cut tip to tip with one rolling blade and a separate pinpoint survives', () => {
  const light = crescentPixels(0.6).map((v, i) => i % 4 === 3 ? v : 255 - v)
  for (let y = 135; y < 166; y++) for (let x = 435; x < 466; x++) {
    const i = (y * aiCols + x) * 4
    if (Math.hypot(x - 450, y - 150) < 15) light.fill(239, i, i + 3)
  }
  const bed = tray()
  const { strokes } = handwork(light, options, undefined, bed)
  const turns = strokes.filter(s => s.expression?.gather)
  assert.equal(turns.length, 1)
  const { samples } = gestures(turns)
  assert.ok(samples[0].r < 8 && samples.at(-1).r < 8)
  assert.ok(samples.some(s => s.r > 50) && samples.every(s => s.r <= 128))
  assert.ok(strokes.slice(strokes.indexOf(turns[0])).every(s => !s.action))
  assert.ok(depth(bed, 430, 460) < 0.05)
  assert.ok(depth(bed, 620, 460) > 0.6)
  assert.ok(depth(bed, 900, 300, 6) < 0.05)
})

test('a crescent, tilted five-point star and tiny glint keep their own strokes in either light', () => {
  const pixels = crescentPixels(0.6)
  const angle = 0.27
  for (let y = 0; y < aiRows; y++) for (let x = 0; x < aiCols; x++) {
    const a = Math.atan2(y - 174, x - 486) + Math.PI / 2 - angle
    const t = Math.abs(a - Math.round(5 * a / (2 * Math.PI)) * 2 * Math.PI / 5)
    const point = Math.hypot(x - 486, y - 174) * (Math.cos(t) + 2.4 * Math.sin(t)) < 53
    const i = 4 * (y * aiCols + x)
    if (point || Math.hypot(x - 85, y - 209) < 3.5) pixels.fill(20, i, i + 3)
  }
  for (const bright of [false, true]) {
    const input = bright ? pixels.map((v, i) => i % 4 === 3 ? v
      : v < 128 ? 246 : 14 + 68 * (Math.floor(i / 4 / aiCols) / aiRows)) : pixels
    const bed = tray()
    const { strokes } = handwork(input, options, undefined, bed)
    const shapes = bright ? strokes.filter(s => !s.action) : strokes
    assert.equal(shapes.length, 3)
    assert.ok(bright ? shapes[0].expression.gather : shapes[0].expression.pace)
    assert.ok(shapes.some(s => s.points.length === 10))
    assert.ok(strokes.every(s => s.action !== 'lift'))
    for (let i = 0; i < 10; i++) {
      const t = angle + Math.PI * i / 5
      const value = depth(bed, Math.round(972 + 70 * Math.sin(t)), Math.round(348 - 70 * Math.cos(t)), 3)
      if (bright === (i % 2 === 0)) assert.ok(value < 0.1, [bright, i, value])
      else assert.ok(value > 0.35, [bright, i, value])
    }
    assert.equal(depth(bed, 170, 418, 2) < 0.1, bright)
  }
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { gestures } from '../src/tools/gesture.ts'
import { applyContact, bareSeed, grains } from '../src/sand/grains.ts'
import { height, width } from '../src/sand/sand.ts'
import { cols, rows } from '../src/photo/shapeField.ts'
import { planEntrance } from '../src/photo/entrance.ts'

const tray = () => grains(width, height, bareSeed())
const settings = { entrance: 'carry', contrast: 1.1, seconds: 90 }
function replay(bed, hand) {
  const { samples } = gestures(hand)
  samples.forEach((s, i) => applyContact(bed, s, samples[i - 1]))
}

// The same four shaded boards cross both scenes. A star stays fixed
// on the left while a dark panel opens to reveal a small eye on the right.
function picture(open) {
  const result = new Uint8ClampedArray(cols * rows * 4).fill(255)
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const lane = Math.floor(x / 85)
    let value = [45, 98, 158, 212][lane % 4] + 8 * Math.sin(y / 32 + lane)
    if (x % 85 < 2) value = 18
    const ray = Math.atan2(y - 104, x - 42)
    if (Math.hypot(x - 42, y - 104) < 22 + 9 * Math.cos(5 * ray)) value = 255
    if (x > 375 && x < 640 && y > 45 && y < 383) {
      const eye = Math.hypot((x - 520) / 1.7, y - 221)
      value = !open ? 23 : eye < 12 ? 11 : eye < 35 ? 252 : eye < 39 ? 22 : 192
    }
    const index = 4 * (y * cols + x)
    result.fill(value, index, index + 3)
  }
  return result
}

function mass(bed, x, y, r = 7) {
  let sum = 0
  for (let v = 2 * (y - r); v < 2 * (y + r); v++)
    for (let u = 2 * (x - r); u < 2 * (x + r); u++) sum += bed.coverage[v * width + u]
  return sum / (256 * (4 * r) ** 2)
}

for (const guided of [false, true]) test((guided ? 'Guided' : 'Classic') + ' keeps midtones and edits just the changed drawing', () => {
  const bed = tray(), played = tray()
  const before = picture(false), after = picture(true)
  const guide = guided ? { focus: new Float32Array(cols * rows).fill(0.8), contour: new Float32Array(cols * rows) } : undefined
  const first = planEntrance(before, settings, guide, bed)
  const shades = [42, 127, 212, 297].map(x => mass(bed, x, 275, 16))
  assert.ok(shades.every((v, i) => !i || shades[i - 1] > v + 0.12), shades.join(', '))
  assert.ok(mass(bed, 42, 104) < 0.25 * shades[0], 'small bright star')
  const full = bed.count
  replay(played, first.hand)
  assert.deepEqual(bed.coverage, played.coverage)
  const next = planEntrance(after, { ...settings, before }, guide, bed)
  assert.equal(next.entrance, 'carry')
  const grey = mass(bed, 460, 100)
  assert.ok(grey > 0.08 && grey < 0.5, 'the pale panel should retain a wash of sand, got ' + grey)
  assert.ok(next.hand.some(s => s.action === 'lift'))
  assert.ok(bed.count < full * 0.85, 'the old panel must give up excess sand')
  for (let y = 0; y < height; y++) {
    const i = y * width
    assert.deepEqual(bed.coverage.subarray(i, i + 400), played.coverage.subarray(i, i + 400))
  }
  assert.ok(mass(bed, 520, 221, 5) > mass(bed, 560, 221, 5) + 0.35, 'pupil surrounded by light')
  replay(played, next.hand)
  assert.deepEqual(bed.settledSeed(), played.settledSeed())
  assert.deepEqual(planEntrance(after, { ...settings, before: after }, guide, bed).hand, [])
})

test('a subtle change and a directed glint can each alter a shaded scene', () => {
  const bed = tray(), before = picture(false)
  planEntrance(before, settings, undefined, bed)
  const after = before.slice()
  // This lightens a small part of the panel by less than the difference
  // used to decide whether the outline of a silhouette has moved.
  for (let y = 120; y < 300; y++) for (let x = 435; x < 575; x++) {
    const i = 4 * (y * cols + x)
    after.fill(42, i, i + 3)
  }
  const dark = mass(bed, 500, 210, 32)
  const edit = planEntrance(after, { ...settings, before, entrance: 'auto' }, undefined, bed)
  assert.equal(edit.entrance, 'carry')
  assert.ok(mass(bed, 500, 210, 32) < dark - 0.1)
  const mark = { action: 'lift', tool: 'finger', points: [[1000, 410], [1000, 430]], radius: 14 }
  const glint = planEntrance(after, { ...settings, before: after, marks: [mark] }, undefined, bed)
  assert.equal(glint.hand.length, 1)
  assert.equal(glint.hand[0].action, 'lift')
  assert.ok(mass(bed, 500, 210, 3) < 0.1)
})

test('a simple figure can emerge from shading without keeping the old dark panel', () => {
  const before = picture(false), bed = tray()
  const short = planEntrance(before, { ...settings, seconds: 30 }, undefined, tray())
  const full = planEntrance(before, settings, undefined, bed)
  assert.ok(gestures(short.hand).duration < gestures(full.hand).duration)
  assert.ok(short.hand.length < full.hand.length)
  const figure = new Uint8ClampedArray(before.length).fill(255)
  for (let y = 80; y < 360; y++) for (let x = 70; x < 175; x++) {
    const i = 4 * (y * cols + x)
    figure.fill(18, i, i + 3)
  }
  const edit = planEntrance(figure, { ...settings, before }, undefined, bed)
  assert.equal(edit.entrance, 'carry')
  assert.ok(mass(bed, 520, 200, 24) < 0.1)
  assert.ok(mass(bed, 110, 200, 24) > 1)
})

test('even a reversal of light and shade builds the new scene before the old one fades', () => {
  const before = picture(false)
  const after = before.map((v, i) => i % 4 === 3 ? v : 255 - v)
  const bed = tray()
  planEntrance(before, settings, undefined, bed)
  const played = grains(width, height, bed.settledSeed())
  const initial = played.count
  const edit = planEntrance(after, { ...settings, before }, undefined, bed)
  let least = initial
  const { samples } = gestures(edit.hand)
  for (const [i, sample] of samples.entries()) {
    applyContact(played, sample, samples[i - 1])
    least = Math.min(least, played.count)
  }
  assert.ok(least > 0.4 * Math.min(initial, played.count), 'there must be no near-empty frame')
  assert.deepEqual(played.coverage, bed.coverage)
})

test('Mica Orbit carries a shared patch through a local change and replays the same grains', () => {
  const bed = tray(), played = tray()
  const before = picture(false), after = picture(true)
  const options = { ...settings, orbit: true, entrance: 'auto' }
  const first = planEntrance(before, options, undefined, bed)
  const arc = first.hand.find(s => s.action === 'pour' && s.points.length > 100)
  assert.ok(arc)
  const distances = arc.points.map(([x, y]) => Math.hypot((x - width / 2) / width, (y - height / 2) / height))
  assert.ok(Math.max(...distances) - Math.min(...distances) < 0.001)
  replay(played, first.hand)
  const previous = mass(bed, 460, 100)
  const next = planEntrance(after, { ...options, before }, undefined, bed)
  assert.equal(next.entrance, 'carry')
  assert.ok(next.hand.some(s => s.action === 'lift'))
  assert.ok(mass(bed, 460, 100) < previous / 2)
  for (let row = 0; row < height; row++) {
    const i = row * width
    assert.deepEqual(bed.coverage.subarray(i, i + 400), played.coverage.subarray(i, i + 400))
  }
  replay(played, next.hand)
  const repeat = planEntrance(after, { ...options, before: after }, undefined, bed)
  assert.ok(repeat.hand.length)
  replay(played, repeat.hand)
  assert.deepEqual(bed.settledSeed(), played.settledSeed())
})

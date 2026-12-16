import assert from 'node:assert/strict'
import test from 'node:test'
import { aiCols, aiRows } from '../src/photo/guidance.ts'
import { interpret } from '../src/photo/photo.ts'
import { revealZones } from '../src/photo/reveal.ts'

const options = { detail: 0.85, contrast: 1.1, texture: 0.6, relief: 0, passes: 3, material: 'river' }

// A pale head and body on white, with two dark eyes high on the head and a
// dark band across the ground. The subject map covers the head and body.
function portrait() {
  const count = aiCols * aiRows
  const pixels = new Uint8ClampedArray(count * 4).fill(255)
  const focus = new Float32Array(count),
    contour = new Float32Array(count)
  const luma = new Float32Array(count),
    edges = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const x = i % aiCols,
      y = Math.floor(i / aiCols)
    const head = Math.hypot(x - 340, y - 160) / 90
    const body = Math.hypot((x - 340) / 1.4, y - 330) / 100
    const eye = Math.min(Math.hypot(x - 305, y - 145), Math.hypot(x - 375, y - 145)) < 18
    let v = y > 420 ? 70 : 250
    if (head < 1 || body < 1) {
      v = 200
      focus[i] = 1
    }
    if (eye) v = 30
    if ((Math.abs(head - 1) < 0.02 && body > 1) || (Math.abs(body - 1) < 0.015 && head > 1)) {
      v = 60
      contour[i] = 1
    }
    if (eye && Math.min(Math.hypot(x - 305, y - 145), Math.hypot(x - 375, y - 145)) > 15) contour[i] = 1
    luma[i] = v / 255
    pixels.fill(v, 4 * i, 4 * i + 3)
  }
  for (let i = 0; i < count; i++) {
    const x = i % aiCols,
      y = Math.floor(i / aiCols)
    const around = (luma[x ? i - 1 : i] + luma[x < aiCols - 1 ? i + 1 : i] + luma[y ? i - aiCols : i] + luma[y < aiRows - 1 ? i + aiCols : i]) / 4
    edges[i] = Math.abs(luma[i] - around)
  }
  return { pixels, focus, contour, luma, edges }
}
const zoneAt = (mask, x, y) => mask[y * aiCols + x]

test('the setting, the body and a face are staged in that order', () => {
  const { focus, contour, luma, edges } = portrait()
  const zones = revealZones(luma, edges, aiCols, aiRows, focus, contour)
  assert.ok(zones)
  assert.equal(zoneAt(zones.mask, 60, 450), 0, 'the ground is setting')
  assert.equal(zoneAt(zones.mask, 340, 380), 1, 'the body is subject')
  for (const x of [305, 375]) assert.equal(zoneAt(zones.mask, x, 145), 2, 'both eyes are held back')
  assert.ok(Math.abs(zones.shares.reduce((a, b) => a + b) - 1) < 1e-6)
  assert.ok(zones.shares.every(share => share > 0.05))
})

test('a small figure without a subject map is found by its detail and kept back whole', () => {
  const count = aiCols * aiRows
  const luma = new Float32Array(count).fill(0.1),
    edges = new Float32Array(count),
    contour = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const x = i % aiCols,
      y = Math.floor(i / aiCols)
    const moon = Math.hypot(x - 340, y - 200) / 150
    if (moon < 1) luma[i] = 0.95
    if (Math.abs(moon - 1) < 0.01) contour[i] = 1
    // A jagged figure against the moon: dense contours over a small area.
    if (x > 380 && x < 440 && y > 250 && y < 330 && (x + y) % 9 < 2) {
      luma[i] = 0.1
      contour[i] = 1
      edges[i] = 0.4
    }
  }
  const zones = revealZones(luma, edges, aiCols, aiRows, new Float32Array(count), contour)
  assert.equal(zoneAt(zones.mask, 410, 290), 2)
  assert.equal(zoneAt(zones.mask, 340, 80), 0)
  assert.equal(zones.shares[1], 0)
})

test('a local conversion keeps the face for last and the reveal can be turned off', () => {
  const { pixels, focus, contour } = portrait()
  const maps = { focus, contour }
  const near = ([x, y]) => Math.min(Math.hypot(x - 610, y - 290), Math.hypot(x - 750, y - 290)) < 40
  const touches = s => s.points.some(near)
  const { strokes } = interpret(pixels, options, maps)
  const first = strokes.findIndex(touches)
  assert.ok(first > strokes.length * 0.5, 'the eyes stay empty for most of the film')
  assert.ok(strokes.slice(0, first).some(s => s.points.some(([, y]) => y > 860)), 'the ground goes down first')
  const plain = interpret(pixels, { ...options, reveal: false }, maps).strokes
  assert.ok(plain.findIndex(touches) < first)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { tones } from '../src/lightbox/tone.ts'

const cols = 120,
  rows = 80
// A disc of one colour on a ground of another.
function picture(ground, subject) {
  const pixels = new Uint8ClampedArray(cols * rows * 4)
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const i = 4 * (y * cols + x)
      pixels.set(Math.hypot(x - 60, y - 40) < 20 ? subject : ground, i)
      pixels[i + 3] = 255
    }
  return pixels
}
const luma = ([r, g, b]) => (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
const centre = 40 * cols + 60,
  corner = 0

test('grey pictures keep their luma exactly', () => {
  const pixels = picture([200, 200, 200], [40, 40, 40])
  const { luma: tone } = tones(pixels, cols, rows)
  assert.ok(Math.abs(tone[corner] - 200 / 255) < 1e-6)
  assert.ok(Math.abs(tone[centre] - 40 / 255) < 1e-6)
})

test('a subject that differs from its ground only in hue gains tone contrast', () => {
  // A green ribbon in a blue sky of about the same luma.
  const sky = [40, 90, 200],
    aurora = [30, 105, 90]
  assert.ok(Math.abs(luma(sky) - luma(aurora)) < 0.03)
  const { luma: tone, ground } = tones(picture(sky, aurora), cols, rows)
  assert.ok(Math.abs(ground.tone - luma(sky)) < 0.01)
  assert.ok(Math.abs(tone[corner] - luma(sky)) < 1e-6, 'the ground keeps its tone')
  // On a dark ground the subject opens towards the light.
  assert.ok(tone[centre] - tone[corner] > 0.2)
})

test('a red-lit face on black becomes lighter, never darker', () => {
  const { luma: tone } = tones(picture([6, 4, 4], [200, 30, 25]), cols, rows)
  assert.ok(tone[centre] > luma([200, 30, 25]) + 0.15)
  assert.ok(tone[corner] <= luma([6, 4, 4]) + 1e-6)
})

test('colour never reduces the tone step against the ground', () => {
  // A white paw on an orange card stays lighter than the card.
  const card = [255, 195, 87]
  const { luma: tone } = tones(picture(card, [255, 255, 255]), cols, rows)
  assert.ok(tone[centre] - tone[corner] >= 1 - luma(card) - 1e-6)
  // A dark red heart on the same card only gets darker.
  const heart = tones(picture(card, [200, 50, 60]), cols, rows).luma
  assert.ok(heart[corner] - heart[centre] >= luma(card) - luma([200, 50, 60]) - 1e-6)
})

test('strong luma contrast is left nearly as it was', () => {
  // A dark blue figure on white: luma already carries the separation.
  const pixels = picture([250, 250, 250], [20, 25, 60])
  const { luma: tone } = tones(pixels, cols, rows)
  assert.ok(Math.abs(tone[centre] - luma([20, 25, 60])) < 0.03)
  assert.ok(Math.abs(tone[corner] - luma([250, 250, 250])) < 1e-6)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { cols, rows, interpret } from '../src/lightbox/photo.ts'

const options = { detail: 0.85, contrast: 1.1, texture: 0.6, relief: 0, passes: 3, material: 'river' }
function image(value) {
  const pixels = new Uint8ClampedArray(cols * rows * 4).fill(255)
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const i = 4 * (y * cols + x)
      pixels.fill(value(x, y), i, i + 3)
    }
  return pixels
}

test('refinement reduces transmission error across curved highlights and shaded slopes', () => {
  const input = image((x, y) =>
    y < 80 + 30 * Math.sin(x * 0.02) || Math.abs(x - 175 - 70 * Math.cos(y * 0.04)) < 5 ? 255 : 30 + x * 0.5,
  )
  const plan = interpret(input, options)
  assert.equal(plan.errors.length, 4)
  assert.ok(plan.errors.at(-1) < plan.errors[0] * 0.65)
  assert.ok(plan.strokes.some((s) => s.action === 'lift'))
  assert.ok(plan.strokes.every((s) => !s.clump && s.pressure > 0 && s.pressure <= 1))
  assert.deepEqual(interpret(input, options), plan)
})
test('blank glass stays empty and malformed pixel grids are rejected', () => {
  assert.equal(
    interpret(
      image(() => 255),
      { ...options, contrast: 0.5 },
    ).strokes.length,
    0,
  )
  assert.throws(() => interpret(new Uint8ClampedArray(), options), /Invalid image size/)
})

test('raised details stay on a textured foreground bank, away from matching sky silhouettes', () => {
  const input = image((x, y) => {
    if (y < 55 || y > 180) return 255
    if ((y === 57 || y === 178) && x % 8 === 0) return 155
    return 44
  })
  const { strokes } = interpret(input, { ...options, relief: 0.6 })
  const accents = strokes.filter((s) => s.clump)
  assert.ok(accents.length >= 5)
  assert.ok(accents.every(({ points: [[, y]] }) => y > 700 && y < 730))
})

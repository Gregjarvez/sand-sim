import assert from 'node:assert/strict'
import test from 'node:test'
import { gestures } from '../src/lightbox/gesture.ts'
import { applyContact, grains } from '../src/lightbox/grains.ts'
import { sweeps } from '../src/lightbox/sweeps.ts'

const pass = { tool: 'palm', radius: 22, points: [[45, 60], [230, 60]] }

function simulate(stroke) {
  const bed = grains(300, 120)
  const count = bed.count
  const { samples } = gestures([stroke])
  for (const [i, s] of samples.entries()) applyContact(bed, s, samples[i - 1] ?? s)
  assert.equal(bed.count, count)
  assert.equal(bed.coverage.reduce((sum, value) => sum + value, 0), count * 256)
  return bed
}

test('a broad blade carries a bank ahead while a quicker pass spreads more sand to the sides', () => {
  const swipe = (angle, speed, pressure = 1) => simulate({ ...pass, speed, pressure, expression: { angle: [angle] } })
  const slow = swipe(Math.PI / 2, 0.02)
  const fast = swipe(Math.PI / 2, 2)
  const glancing = swipe(0, 0.02)
  const skim = swipe(Math.PI / 2, 0.02, 0.2)
  const count = (bed, left, right) =>
    bed.x.filter((x, i) => x > left * 16 && x < right * 16 && Math.abs(bed.y[i] / 16 - 60) < 15).length
  assert.ok(count(slow, 65, 200) < count(glancing, 65, 200) / 10)
  assert.ok(count(slow, 65, 200) < count(skim, 65, 200) / 10)
  assert.ok(count(slow, 230, 260) > count(fast, 230, 260) * 1.1)
  assert.ok(count(fast, 230, 260) > count(glancing, 230, 260) * 1.5)
})

test('a turning blade interpolates its pressure and overlaps the edge through a tight turn', () => {
  const stroke = {
    ...pass,
    points: [[0, 60], [60, 60], [60, 0]],
    expression: { pressure: [1, 0.15] },
  }
  const { samples } = gestures([stroke])
  const steps = sweeps(samples).steps.filter(Boolean)
  assert.ok(steps.length > samples.length)
  assert.equal(steps[0].pressure, 1)
  assert.ok(Math.abs(steps.at(-1).pressure - 0.15) < 1e-6)
  for (const [i, step] of steps.entries()) {
    assert.ok(Number.isFinite(step.velocity))
    if (i) assert.ok(Math.abs(step.angle - steps[i - 1].angle) < 0.3)
  }
  const first = simulate(stroke)
  const second = simulate(stroke)
  assert.deepEqual(first.x, second.x)
  assert.deepEqual(first.y, second.y)
})

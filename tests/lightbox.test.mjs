import test from 'node:test'
import assert from 'node:assert/strict'
import { grains } from '../src/lightbox/grains.ts'

test('contact clears a path, builds banks and lets a later pass move those grains back', () => {
  const bed = grains(144, 96)
  function count(lo, hi) {
    let sum = 0
    for (let i = 0; i < bed.count; i++) {
      if (bed.x[i] >= 32 * 16 && bed.x[i] < 112 * 16 && bed.y[i] >= lo * 16 && bed.y[i] < hi * 16) sum++
    }
    return sum
  }
  const before = count(58, 70) + count(26, 38)
  for (let x = 14; x <= 130; x += 2) bed.push(x, 48, 12, 2, 0, 'finger')
  assert.equal(count(39, 57), 0)
  assert.ok(count(58, 70) + count(26, 38) > before * 1.45)
  const cleared = bed.coverage.slice()
  bed.push(64, 48, 6, 0, 0, 'finger')
  assert.deepEqual(bed.coverage, cleared)
  for (let y = 70; y >= 38; y -= 2) bed.push(72, y, 28, 0, -2, 'blend')
  assert.ok(count(39, 57) > 100)
})

test('replaying strokes at walls and corners preserves grain mass and reproduces the same positions', () => {
  const bed = grains(124, 96)
  function perform() {
    for (const tool of ['palm', 'blend', 'finger']) {
      for (let x = -20; x < 150; x += 4) bed.push(x, 6, 21, 4, 0, tool)
      for (let y = 0; y < 105; y += 2) bed.push(119, y, 24, 0, 2, tool)
    }
    assert.equal(
      bed.coverage.reduce((a, b) => a + b, 0),
      bed.count * 256,
    )
    assert.ok(bed.coverage.every((m) => m >= 0))
    assert.ok(bed.x.every((x) => x < 124 * 16) && bed.y.every((y) => y < 96 * 16))
    return [bed.x.slice(), bed.y.slice(), bed.coverage.slice()]
  }
  const a = perform()
  bed.reset()
  assert.deepEqual(perform(), a)
})

test('grazing the bed shifts only part of the sand before a firm pass clears it', () => {
  const bed = grains(128, 96)
  const centre = () => {
    let n = 0
    for (let i = 0; i < bed.count; i++) {
      if (Math.hypot(bed.x[i] / 16 - 64, bed.y[i] / 16 - 48) < 12) n++
    }
    return n
  }
  const initial = centre()
  bed.push(64, 48, 20, 0, 0, 'finger', 0.25)
  assert.ok(centre() > 0 && centre() < initial)
  bed.push(64, 48, 20, 0, 0, 'finger', 1)
  assert.equal(centre(), 0)
  assert.equal(bed.coverage.reduce((a, b) => a + b, 0), bed.count * 256)
})

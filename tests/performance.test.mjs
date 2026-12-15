import assert from 'node:assert/strict'
import test from 'node:test'
import { gestures } from '../src/lightbox/gesture.ts'
import { applyContact, bareSeed, grains } from '../src/lightbox/grains.ts'
import { performanceScenes } from '../src/lightbox/performance.ts'
import { height, width } from '../src/lightbox/sand.ts'

test('the skiff persists under the new beam and the lamp becomes an eye on the same glass', () => {
  const [water, beacon, night] = performanceScenes()
  const bed = grains(width, height, bareSeed())
  function play(scene) {
    const { samples } = gestures(scene.strokes)
    for (const [i, s] of samples.entries()) {
      assert.notEqual(s.action, 'lift')
      applyContact(bed, s, samples[i - 1] ?? s)
    }
  }
  // Sample grains per pixel over a patch so small runout changes are harmless.
  function depth(x, y, r = 12) {
    let mass = 0
    for (let row = y - r; row < y + r; row++)
      for (let col = x - r; col < x + r; col++) mass += bed.coverage[row * width + col]
    return mass / (256 * 4 * r * r)
  }
  play(water)
  const mast = depth(461, 472)
  assert.ok(mast > 1)
  assert.ok(depth(855, 354) < 0.1)
  assert.ok(depth(442, 185) > 0.5)
  play(beacon)
  assert.equal(depth(461, 472), mast)
  assert.ok(depth(855, 354) < 0.1)
  assert.ok(depth(442, 185) < 0.1)
  assert.ok(depth(855, 199) > 2)
  play(night)
  for (const x of [505, 855]) {
    assert.ok(depth(x, 354) > 4)
    assert.ok(depth(x - 18, 337, 6) < 0.1)
  }
})

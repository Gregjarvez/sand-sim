import test from 'node:test'
import assert from 'node:assert/strict'
import { bareSeed, grains } from '../src/lightbox/grains.ts'
import { layerOrder } from '../src/lightbox/mineral.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { valley } from '../src/lightbox/valley.ts'

const sum = values => values.reduce((total, value) => total + value, 0)

test('mixed coverage follows grains through rolling, blending, lifting and reuse', () => {
  const bed = grains(128, 128, bareSeed())
  const pour = kind => bed.sprinkle(64, 64, 14, 0, 0.55, 'precision', { at: 0, x: 64, y: 64, lag: 0, run: 0 }, kind)
  pour()
  const unpinned = bed.count
  pour('quartz')
  pour('river')
  pour('basalt')
  function check() {
    const counts = [0, 0, 0, 0]
    bed.composition.forEach((n, i) => { counts[i % 4] += n })
    assert.equal(sum(bed.coverage), sum(counts) * 256)
    assert.deepEqual(bed.layers.map(sum), counts.slice(1).map(n => n * 256))
    for (const layer of bed.layers) assert.ok(layer.every(v => v >= 0))
    return counts
  }
  const settled = check()
  assert.equal(settled[0], unpinned)
  assert.ok(settled.every(n => n > 0))
  bed.expose(0.012, () => assert.ok(sum(check()) < bed.count))
  assert.deepEqual(check(), settled)
  bed.push(64, 64, 25, 12, 0, 'blend')
  bed.push(64, 64, 20, 3, 6, 'finger')
  assert.deepEqual(check(), settled)
  bed.push(64, 64, 120, 0, 0, 'finger', 1, true)
  assert.deepEqual(check(), [0, 0, 0, 0])
  pour('basalt')
  assert.deepEqual(check(), [0, 0, 0, bed.count])
  bed.reset()
  assert.deepEqual(check(), [0, 0, 0, 0])
})

test('Valley carries the chosen mineral through every sample of each pour', () => {
  const strokes = valley()
  assert.deepEqual([...new Set(strokes.filter(s => s.action === 'pour').map(s => s.material))],
    ['quartz', 'river', 'basalt'])
  let i = -1
  for (const sample of gestures(strokes).samples) {
    if (sample.start) i++
    assert.equal(sample.material, strokes[i].material)
  }
})

test('all ten mineral layers agree with the packed close-up counts after mixing and seeking', () => {
  const bed = grains(128, 128, bareSeed())
  const draw = () => {
    for (const kind of [...layerOrder].reverse())
      bed.sprinkle(64, 64, 14, 0, 0.55, 'precision', { at: 0, x: 64, y: 64, lag: 0, run: 0 }, kind)
    bed.push(64, 64, 25, 12, 0, 'blend')
    return layerOrder.map((_, i) => {
      const channel = i + 1
      const offset = (channel >> 2) * 4 * bed.loads.length + (channel & 3)
      let count = 0
      for (let cell = 0; cell < bed.loads.length; cell++) count += bed.composition[offset + 4 * cell]
      assert.ok(count > 0)
      assert.equal(sum(bed.layers[i]), count * 256)
      return count
    })
  }
  const counts = draw()
  assert.equal(sum(counts), bed.count)
  bed.reset()
  assert.deepEqual(draw(), counts)
})

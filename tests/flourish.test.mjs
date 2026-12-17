import assert from 'node:assert/strict'
import test from 'node:test'
import { artist } from '../src/drawing/artist.ts'
import { breaker } from '../src/drawing/examples/breaker.ts'
import { flourish, guideStroke } from '../src/drawing/flourish.ts'
import { gestures } from '../src/tools/gesture.ts'
import { applyContact, bareSeed, grains } from '../src/sand/grains.ts'
import { lotus } from '../src/drawing/examples/lotus.ts'
import { width, height } from '../src/sand/sand.ts'

const line = [[50, 100], [350, 100]]
function play(bed, samples) {
  samples.forEach((s, i) => applyContact(bed, s, samples[i - 1] ?? s))
}

test('beads pulse without lifting or leaking through the closed gate', () => {
  const { samples } = gestures([artist('beads', line, 10)])
  assert.equal(samples.filter(s => s.start).length, 1)
  assert.ok(samples.every(s => s.attachment === 'precision'))
  const bed = grains(400, 200, bareSeed())
  play(bed, samples)
  const onAxis = x => bed.coverage[100 * 400 + x]
  for (let x = 50; x < 350; x += 50) {
    assert.equal(onAxis(x), 0)
    assert.ok(onAxis(x + 25) > 500)
  }
  const closed = samples.filter((s, i) => s.touch === 0 && i && samples[i - 1].touch === 0)
  assert.ok(closed.every(s => !s.r))
  const tap = gestures([artist('beads', [line[0]], 10)]).samples[0]
  assert.ok(tap.dose > 0)
})

test('curl banks real grains on the opposite side when travel reverses', () => {
  for (const reverse of [false, true]) {
    const bed = grains(400, 200)
    const count = bed.count, before = bed.coverage.slice()
    const { samples } = gestures([artist('curl', reverse ? [...line].reverse() : line, 25)])
    play(bed, samples)
    assert.equal(bed.count, count)
    let above = 0, below = 0
    bed.coverage.forEach((v, i) => {
      if (i % 400 < 120 || i % 400 > 280) return
      if (i < 40000) above += Math.max(0, v - before[i])
      else below += Math.max(0, v - before[i])
    })
    assert.ok(reverse ? above > 2 * below : below > 2 * above)
  }
})

test('cast spreads as it accelerates and pluck rolls off at a point', () => {
  const cast = gestures([artist('cast', line, 48)]).samples
  assert.ok(cast.every(s => s.attachment === 'diffuser' && s.grip === 'throw'))
  const a = cast.find(s => s.x === 100), b = cast.find(s => s.x === 250)
  assert.ok(b.velocity > a.velocity && b.r > a.r && b.touch < a.touch)
  assert.equal(cast.at(-1).touch, 0)
  const pull = gestures([artist('pluck', line, 10)]).samples
  assert.ok(pull.at(-1).r < 1 && pull.every(s => s.r > 0))
})

test('a guide opens into five unequal strands, alternating reflections or paired leaves', () => {
  const vertical = [[680, 230], [680, 590]]
  const draw = kind => flourish(kind, guideStroke(kind, vertical, 12))
  const fan = draw('fan')
  assert.equal(fan.length, 5)
  const ends = fan.map(s => s.points.at(-1))
  assert.equal(new Set(ends.map(p => p[0])).size, 5)
  assert.ok(ends[2][1] > ends[0][1])
  const ripples = draw('ripples')
  assert.ok(ripples.length >= 4)
  ripples.forEach(({ points }, i) => assert.equal(points[0][0] > points.at(-1)[0], i % 2 === 0))
  const leaves = draw('frond')
  assert.ok(leaves.length >= 6 && leaves.every(s => s.grip === 'stream'))
  assert.ok(leaves[1].points.at(-1)[0] > 680 && leaves[2].points.at(-1)[0] < 680)
  const dense = [vertical[0], [680, 270], [680, 280], vertical[1]]
  const retraced = flourish('frond', guideStroke('frond', dense, 12))
  assert.equal(retraced.length, leaves.length)
  leaves.slice(1).forEach(({ points }, i) => {
    const replay = retraced[i + 1].points
    assert.equal(replay.length, points.length)
    points.forEach(([x, y], j) => assert.ok(Math.hypot(x - replay[j][0], y - replay[j][1]) < 1e-8))
  })
})

test('the performances use one run per tool, keep the boat intact and replay the saved score', () => {
  for (const [strokes, tools] of [[breaker(), ['diffuser', 'precision', 'blade', 'stylus']],
    [lotus(), ['diffuser', 'precision', 'stylus']]]) {
    const { samples } = gestures(strokes)
    assert.deepEqual(gestures(JSON.parse(JSON.stringify(strokes))).samples, samples)
    assert.ok(samples.every(s => s.x >= 0 && s.x <= width && s.y >= 0 && s.y <= height))
    assert.deepEqual(samples.filter((s, i) => s.attachment !== samples[i - 1]?.attachment).map(s => s.attachment), tools)
    assert.ok(samples.every(s => s.action !== 'lift'))
    if (!tools.includes('blade')) continue
    const bed = grains(width, height, bareSeed())
    const firstCut = samples.findIndex(s => !s.action)
    play(bed, samples.slice(0, firstCut))
    const sail = () => Array.from({ length: 180 }, (_, j) => bed.coverage.slice((421 + j) * width + 985, (421 + j) * width + 1175))
    const before = sail()
    assert.ok(before[100].some(v => v > 256))
    play(bed, samples.slice(firstCut))
    assert.deepEqual(sail(), before)
  }
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { checks } from '../src/studio/review.ts'
import { contrast, diagnose, difference, luma, reviewPlan } from '../src/studio/timeline.ts'

const film = {
  runtime: 10, firstSand: 1.2, reveal: 8,
  shots: [
    { name: 'Mica', from: 0, to: 2 },
    { name: 'Detail', from: 2, to: 5 },
    { name: 'Side', from: 5, to: 5.4 },
    { name: 'Wide', from: 5.4, to: 8 },
    { name: 'Reveal', from: 8, to: 10 },
  ],
  beats: [], holds: [{ title: 'Pause', from: 5.5, to: 7.5 }],
}
const review = (film, measure, jump = 0) => {
  const plan = reviewPlan(film)
  const samples = new Map(plan.times.map(t => [t, { change: 1, pip: { x: 0.5, y: 0.4, width: 0.1 }, ...measure(t) }]))
  const jumps = new Map(plan.passages.map(p => [p.t, jump]))
  return diagnose(plan, samples, jumps, { scout: true, vertical: false }).filter(r => !r.protected)
}

test('the local timeline flags short inserts only across two visible cuts and protects a shared boom', () => {
  const [issue] = review(film, () => ({}), 0.101)
  assert.equal(issue.title, 'Abrupt cutaway')
  assert.deepEqual(issue.evidence, [4.96, 5.2, 5.44])
  assert.deepEqual(review(film, () => ({}), 0.1), [])
  const continuous = { ...film, shots: film.shots.map(s => ({ ...s, continuous: true })) }
  assert.deepEqual(review(continuous, () => ({}), 1), [])
  assert.deepEqual(checks(continuous, [], { vertical: false, scout: true }), [])
  const acting = { ...film, beats: [{ from: 5.3, to: 6 }] }
  assert.deepEqual(review(acting, () => ({}), 1), [])
})

test('changes under 0.3% across a sustained run exclude portraits, reveals, beats and scene holds', () => {
  const still = () => ({ change: 0.0029 })
  const [issue] = review(film, still)
  assert.equal(issue.title, 'Little movement')
  assert.ok(issue.from > 2 && issue.to < 5)
  assert.deepEqual(review({ ...film, beats: [{ from: 3.23, to: 3.82 }] }, still), [])
  assert.deepEqual(review(film, () => ({ change: 0.003 })), [])
})

test('framing and contrast checks still apply during protected shots and follow screen order', () => {
  const measurement = () => ({ eyes: [-0.1, 0.2, 0.2, 0.5], contrast: 23,
    drawing: { box: [0, 0, 1, 1], visible: 0.8 } })
  const rows = review(film, measurement)
  assert.deepEqual(rows.map(r => r.title), ['Visor cropped', 'Low contrast', 'Drawing cropped'])
  assert.deepEqual(rows.map(r => r.time), [1, 9, 9.95])
})

test('brightness comparison reads the projected region, clips it and ignores isolated highlights', () => {
  const black = new Uint8Array(1000)
  const pixels = black.slice()
  pixels.fill(200, 0, 500)
  pixels[0] = 255
  assert.equal(contrast(pixels, 50, [-2, 0, 2, 0.5]), 0)
  assert.equal(contrast(pixels, 50, [0, 0, 1, 1]), 200)
  assert.equal(contrast(pixels, 50, [0, 0, 0.1, 0.1]), undefined)
  assert.deepEqual([...luma(Uint8ClampedArray.of(255, 0, 0, 255, 0, 255, 0, 255))], [54, 182])
  assert.equal(difference(black, pixels), (200 * 500 + 55) / 1000 / 255)
})

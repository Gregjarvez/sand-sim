import assert from 'node:assert/strict'
import test from 'node:test'
import { gestures } from '../src/tools/gesture.ts'
import { timeline } from '../src/tools/prelude.ts'
import { schedule } from '../src/tools/changer.ts'
import { pourHeight } from '../src/robot/pivot.ts'
import { compose, finishScene, sceneTimes } from '../src/story/composition.ts'
import { crescent } from '../src/drawing/examples/crescent.ts'
import { threeTools } from './fixtures/three-tools.ts'
import { retimeScan, sameMarks, sandChange } from '../src/story/sandChange.ts'

function film(strokes) {
  const motion = gestures(strokes), { samples } = motion
  const clock = timeline(motion, false, true, 1, schedule(samples, 'sleeve', pourHeight))
  const scenes = sceneTimes(strokes, samples, clock.firstContact, clock.duration)
  return { clock: { duration: clock.duration, firstContact: clock.firstContact, samples }, scan: () => sandChange(samples, clock, true, scenes) }
}

test('a longer hold shifts what the sand looked like instead of drawing it again', () => {
  const strokes = compose('Two', [{ title: 'A', strokes: crescent() }, { title: 'B', strokes: threeTools() }])
  const longer = finishScene(strokes, 'A', 9, crescent().length - 1)
  assert.ok(sameMarks(strokes, longer))
  assert.ok(!sameMarks(strokes, longer.slice(1)) && !sameMarks(strokes, longer.map(s => ({ ...s, size: 30 }))))
  const before = film(strokes), after = film(longer)
  assert.ok(after.clock.duration > before.clock.duration + 4.9)
  const moved = retimeScan(before.scan(), before.clock, after.clock), drawn = after.scan()
  assert.equal(moved.dt, drawn.dt)
  assert.equal(moved.amount.length, drawn.amount.length)
  const sum = list => list.reduce((a, b) => a + b, 0)
  assert.ok(sum(drawn.amount) > 1000)
  for (const key of ['amount', 'fresh', 'cleared'])
    assert.ok(Math.abs(sum(moved[key]) - sum(drawn[key])) <= sum(drawn[key]) * 0.02 + 5, key)
  // The camera follows half a second of change at a time.
  const halves = list => Array.from({ length: Math.ceil(list.length / 10) }, (_, i) => sum(list.slice(i * 10, i * 10 + 10)))
  const a = halves(moved.amount), b = halves(drawn.amount)
  assert.ok(sum(a.map((v, i) => Math.abs(v - b[i]))) < 0.06 * sum(b))
  assert.equal(moved.reveals.length, drawn.reveals.length)
  moved.reveals.forEach((r, i) => {
    for (const key of ['first', 'outline', 'detail', 'until'])
      if (r[key] !== undefined) assert.ok(Math.abs(r[key] - drawn.reveals[i][key]) * after.clock.duration < 0.15, key)
  })
})

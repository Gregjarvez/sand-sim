import test from 'node:test'
import assert from 'node:assert/strict'
import { schedule } from '../src/lightbox/changer.ts'
import { crescent } from '../src/lightbox/crescent.ts'
import { framing } from '../src/lightbox/framing.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { pivotPath, pourHeight } from '../src/lightbox/pivot.ts'
import { timeline } from '../src/lightbox/prelude.ts'
import { attentionMap, direct, readStory } from '../src/lightbox/story.ts'
import { storyTime } from '../src/lightbox/storyTime.ts'

test('each real cartridge lock is framed, followed by context and a short finishing close-up', () => {
  const motion = gestures(crescent())
  const rack = schedule(motion.samples, 'wheel', pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const path = pivotPath(motion.samples, clock, { head: 'wheel', elbow: 'right', clearance: 14 })
  const take = framing(path, clock, 'story', 'right', 'still', clock.duration)
  for (const event of rack.exchanges.filter((e) => e.to)) {
    const lock = event.stops.find((s) => s.phase === 'Lock')
    const progress = lock.t / clock.duration
    const i = take.shots.findIndex((s) => s.end > progress)
    assert.equal(take.shots[i].name, 'Tool')
    assert.equal(take.shots[i].tool, event.to.attachment)
    assert.equal(take.shots[i + 1].name, 'Wide')
    assert.deepEqual(take(progress), take(progress - 0.1 / clock.duration))
  }
  const close = take.shots.filter((s) => s.name === 'Detail')
  assert.ok(close.length >= 2)
  for (const s of close) assert.ok((s.end - s.start) * clock.duration < 2.7)
  assert.equal(take.shots.at(-1).name, 'Reveal')
})

test('subject maps steer detail selection within the same tool path', () => {
  const path = { lifted: 12, spindle: (t) => ({ x: t * 100, y: 350, pressure: 1 }) }
  const clock = { duration: 14, firstContact: 0, lead: 0 }
  function start(side) {
    const focus = Float32Array.from({ length: 680 * 462 }, (_, i) => Number(i % 680 > 270 === side))
    const attention = attentionMap({ focus, contour: new Float32Array(focus.length) })
    const shots = direct(path, clock, 14, false, attention)
    return shots.find((s) => s.name === 'Detail').start
  }
  assert.ok(start(true) > start(false))
})

test('story time maps offsets both ways, keeps the final frame and rejects invalid saved cuts', () => {
  const markers = [
    { start: 0, name: 'Wide', speed: 2 },
    { start: 0.5, name: 'Detail', speed: 0.5 },
  ]
  const time = storyTime(markers, 8)
  assert.equal(time.seconds, 10)
  assert.equal(time.sourceAt(2), 0.5)
  for (let i = 0; i <= 100; i++) assert.ok(Math.abs(time.sourceAt(time.screenAt(i / 100)) - i / 100) < 1e-9)
  assert.deepEqual(readStory({ markers }).markers, markers)
  assert.equal(readStory({ markers: markers.slice().reverse() }).markers, undefined)
  assert.equal(readStory({ markers: [{ start: 0, name: 'Wide', speed: 0 }] }).markers, undefined)
})

test('image emphasis changes shot choices and pacing while alternative cuts stay repeatable', () => {
  const path = { lifted: 20, spindle: (t) => ({ x: t * 65, y: 350, pressure: 1 }) }
  const clock = { duration: 22, firstContact: 0, lead: 0 }
  const plan = (left, variation = 0) =>
    direct(
      path,
      clock,
      22,
      true,
      Array.from({ length: 714 }, (_, i) => Number(i % 34 < 12 === left) * 255),
      variation,
    )
  const a = plan(true),
    b = plan(false),
    alternate = plan(true, 1)
  assert.notDeepEqual(
    a.map((s) => s.name),
    b.map((s) => s.name),
  )
  assert.notDeepEqual(
    a.map((s) => s.start),
    b.map((s) => s.start),
  )
  assert.notDeepEqual(alternate, a)
  assert.deepEqual(alternate, plan(true, 1))
  for (const shots of [a, b, alternate]) {
    assert.equal(shots[0].start, 0)
    assert.equal(shots.at(-1).name, 'Reveal')
    assert.equal(shots.at(-1).start, 20 / 22)
    for (let i = 0; i < shots.length - 1; i++) {
      // As played: close-ups are slowed.
      const length = ((shots[i + 1].start - shots[i].start) * 22) / (shots[i].speed ?? 1)
      assert.ok(length >= 1.14)
      if (shots[i].name === 'Detail') assert.ok(length <= 2.71)
    }
  }
})

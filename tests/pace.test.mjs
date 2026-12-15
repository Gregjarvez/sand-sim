import test from 'node:test'
import assert from 'node:assert/strict'
import { schedule } from '../src/lightbox/changer.ts'
import { finishScene, sceneTimes } from '../src/lightbox/composition.ts'
import { framing } from '../src/lightbox/framing.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { filmPace } from '../src/lightbox/pace.ts'
import { defaults, pivotPath, pourHeight } from '../src/lightbox/pivot.ts'
import { timeline } from '../src/lightbox/prelude.ts'
import { randomSource } from '../src/lightbox/sand.ts'
import { cues, readStory } from '../src/lightbox/story.ts'
import { storyTime } from '../src/lightbox/storyTime.ts'
import { directShots, filmShots } from '../src/studio/direction.ts'

// Two busy scenes: broad pours first, then many fine marks.
function film(count = 900, hold = 6) {
  const random = randomSource(5)
  const point = () => [80 + 1200 * random(), 80 + 760 * random()]
  const scene = () => Array.from({ length: count }, (_, i) => {
    const [x, y] = point()
    return { action: 'pour', tool: 'finger', radius: i < count / 10 ? 39 : 2, points: [[x, y], [x + 60, y + 20]] }
  })
  let strokes = finishScene(scene(), 'One', hold)
  strokes = finishScene(strokes.concat(scene()), 'Two', hold)
  const motion = gestures(strokes)
  const rack = schedule(motion.samples, 'sleeve', pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const scenes = sceneTimes(strokes, motion.samples, clock.firstContact, clock.duration)
  const path = pivotPath(motion.samples, clock, { ...defaults, scout: true })
  return { strokes, motion, clock, scenes, path, pace: length => filmPace(scenes, motion.samples, clock.firstContact, clock.duration, length) }
}

test('a paced film fits its scene length, keeps every hold and never plays slower than the arm', () => {
  const { motion, clock, scenes, pace } = film()
  assert.ok(clock.duration > 300)
  for (const length of [30, 60]) {
    const p = pace(length)
    // The opening, before the first mark, is extra.
    const opening = clock.firstContact + motion.samples[0].t
    assert.ok(Math.abs(p.seconds - opening - 2 * length) < 1e-6, length + ' s a scene runs ' + p.seconds)
    for (const s of scenes)
      assert.ok(Math.abs((p.toScreen(s.until) - p.toScreen(s.from)) * p.seconds - (s.until - s.from) * clock.duration) < 1e-6)
    for (let i = 0; i < 400; i++) {
      const a = i / 400, b = (i + 1) / 400
      assert.ok((p.toScreen(b) - p.toScreen(a)) * p.seconds <= (b - a) * clock.duration + 1e-6)
      assert.ok(p.toScreen(b) > p.toScreen(a))
      assert.ok(Math.abs(p.toSource(p.toScreen(a)) - a) < 1e-9)
    }
    assert.equal(p.toScreen(1), 1)
    assert.equal(p.toSource(1), 1)
  }
  // A short film is left alone.
  assert.equal(film(4).pace(120), undefined)
})

test('broad pours get more of a scene than their share of the work', () => {
  const { motion, clock, pace } = film()
  const p = pace(30)
  const fine = motion.samples.find(s => s.r < 5).t + clock.firstContact
  const share = p.toScreen(fine / clock.duration) / p.toScreen(p.toSource(p.scenes[0].from))
  assert.ok(share > 1.4 * fine / (clock.duration * p.toSource(p.scenes[0].from)))
})

test('paced shots last their screen seconds and survive a save', () => {
  const { clock, path, pace } = film()
  const p = pace(30)
  const take = framing(p.path(path), p.clock(clock), 'story', 'right', 'still', p.seconds, 'pivot', {}, 'landscape')
  assert.ok(take.shots.length < 30)
  const shot = { phase: 'drawing', at: 40, seconds: 4, angle: 'Detail', motion: 'push', zoom: 110, light: 'keep', speed: 'natural' }
  const score = p.score(clock.score('river', () => ({ scoop: 0, flow: 0, impact: 0 })))
  const markers = directShots(score, take.shots, filmShots(score, p.scenes, [[], [shot]])).map(p.onSource)
  assert.deepEqual(readStory({ markers, pace: 30 }), { ...readStory({ markers }), pace: 30 })
  assert.equal(readStory({ pace: 7 }).pace, undefined)
  const insert = cues(markers).find(m => m.zoom === 1.1)
  const time = storyTime([{ name: 'Artwork', start: 0 }], clock.duration, true, p)
  assert.ok(Math.abs(time.screenAt(insert.end) - time.screenAt(insert.start) - 4) < 1e-3)
  assert.ok(time.screenAt(insert.start) > time.screenAt(p.toSource(p.scenes[0].until)))
  // The same clock seeks both ways, with or without a camera story.
  assert.equal(storyTime(undefined, clock.duration, true, p).seconds, p.seconds)
  for (const at of [0.1, 0.5, 0.93]) assert.ok(Math.abs(time.sourceAt(time.screenAt(at)) - at) < 1e-9)
})

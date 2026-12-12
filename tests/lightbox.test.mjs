import test from 'node:test'
import assert from 'node:assert/strict'
import { gestures } from '../src/lightbox/gesture.ts'
import { grains } from '../src/lightbox/grains.ts'
import { sweeps } from '../src/lightbox/sweeps.ts'
import { wakeSteps } from '../src/engine/tray.ts'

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
  assert.equal(
    bed.coverage.reduce((a, b) => a + b, 0),
    bed.count * 256,
  )
})

test('retiming preserves grain contacts and a lifted hand never draws between strokes', () => {
  const strokes = [
    {
      points: [
        [0, 10],
        [100, 10],
        [100, 85],
      ],
      radius: 10,
      tool: 'finger',
    },
    { points: [[170, 130]], radius: 80, tool: 'palm' },
    { points: [[170, 130]], radius: 6, tool: 'finger' },
  ]
  const film = gestures(strokes)
  const slow = gestures(strokes.map((s) => ({ ...s, speed: 0.2 })))
  assert.ok(slow.duration > film.duration)
  const contacts = (motion) => motion.samples.map(({ x, y, r, start }) => [x, y, r, start])
  assert.deepEqual(contacts(film), contacts(slow))
  const { samples, pose } = film
  for (const [i, sample] of samples.entries()) {
    const pad = pose(sample.t)
    assert.equal(pad.lift, 0)
    assert.equal(pad.x, sample.x)
    assert.equal(pad.y, sample.y)
    if (i) assert.ok(sample.t > samples[i - 1].t)
    if (i && sample.start) {
      const middle = (samples[i - 1].t + sample.t) / 2
      assert.ok(pose(middle).lift > 0)
    }
  }
  assert.equal(pose(film.duration - film.intro), undefined)
  assert.equal(gestures([]).pose(0), undefined)
})

test('the live GPU path is a stable prefix and lifting settles before the next contact', () => {
  const stroke = {
    tool: 'palm',
    radius: 68,
    pressure: 0.25,
    points: [
      [50, 20, 0.2],
      [51, 21, 0.3],
      [84, 67],
      [86, 68],
      [86, 48],
      [105, 116, 1.2],
    ],
  }
  const plan = (strokes, live = false) => sweeps(gestures(strokes).samples, live)
  // The hand can change the timing, but cannot change any physical push
  // already committed while the pen was down.
  const path = (steps) =>
    steps.map((s) => s && [s.a.x, s.a.y, s.a.r, s.b.x, s.b.y, s.b.r, s.tool, s.pressure, s.angle])
  const whole = plan([stroke])
  for (let n = 1; n <= stroke.points.length; n++) {
    const live = plan([{ ...stroke, points: stroke.points.slice(0, n) }], true)
    assert.ok(live.steps.every(Boolean))
    assert.deepEqual(path(live.steps), path(whole.steps.slice(0, live.steps.length)))
  }
  const next = plan([stroke, { points: [[320, 2]], tool: 'finger', radius: 5 }])
  assert.deepEqual(path(next.steps.slice(0, whole.steps.length)), path(whole.steps))
  assert.ok(whole.steps.slice(1 - wakeSteps).every((s) => s === null))
  assert.ok(next.times.every((t, i) => i === 0 || t > next.times[i - 1]))
  const tap = next.steps[whole.steps.length]
  assert.equal(tap.a.x, 320)
  assert.equal(tap.b.x, 320)
  for (const step of whole.steps)
    if (step) {
      assert.ok(Math.hypot(step.a.x - step.b.x, step.a.y - step.b.y) <= 10.001)
      assert.equal(step.pressure, 0.25)
    }
  assert.deepEqual(path(plan([{ ...stroke, speed: 0.25 }]).steps), path(whole.steps))
})

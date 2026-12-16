import test from 'node:test'
import assert from 'node:assert/strict'
import { artist } from '../src/lightbox/artist.ts'
import { park, schedule } from '../src/lightbox/changer.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { rackView } from '../src/lightbox/framing.ts'
import { direct } from '../src/lightbox/story.ts'
import { drive } from '../src/lightbox/machine.ts'
import { pivotPath, pourHeight } from '../src/lightbox/pivot.ts'
import { timeline } from '../src/lightbox/prelude.ts'

const line = [[200, 340], [220, 340], [900, 340]]
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)

test('expressive contacts follow distance, carry authored speed and align the robot blade', () => {
  const stroke = artist('sweep', line, 50, { pressure: [0.1, 1, 0.25], angle: [0.5, 1.5] })
  const motion = gestures([stroke])
  const { samples } = motion
  const middle = samples.find(s => s.x === 550)
  close(middle.pressure, 1)
  close(middle.angle, 1)
  close(samples.at(-1).x, 900)
  close(samples.at(-1).pressure, 0.25)
  close(drive(motion.pose, middle.t).yaw, 1)
  const prefixed = gestures([artist('dab', [[50, 60]], 10, { hold: 7 }), stroke])
  assert.deepEqual(prefixed.samples.slice(1).map(s => s.velocity), samples.map(s => s.velocity))
  const slow = gestures([{ ...stroke, speed: 0.2 }])
  assert.ok(slow.samples.find(s => s.x === 550).velocity < middle.velocity)
  const plan = schedule(samples, 'sleeve', pourHeight)
  const clock = timeline(motion, false, true, 1, plan)
  const arm = pivotPath(samples, clock)
  close(arm.pose(middle.t).heading + Math.PI / 2, middle.angle)
  assert.deepEqual(gestures([JSON.parse(JSON.stringify(stroke))]).samples, gestures([stroke]).samples)
  const legacy = gestures([{ points: line, tool: 'palm', radius: 50 }])
  assert.ok(legacy.samples.every(s => s.angle === undefined && s.velocity === undefined))
})

test('reveal holds clear the picture, with or without a tool change or refill', () => {
  for (const bridge of [false, true]) {
    for (const next of ['sweep', 'carve', 'pour']) {
      const motion = gestures([artist('sweep', line, 30, { hold: 3 }), artist(next, line, 15)])
      const plan = schedule(motion.samples, 'sleeve', pourHeight, 'river', bridge)
      const event = plan.exchanges.find(e => e.from?.hold)
      const end = event.stops.find(s => s.phase === 'Park')
      close(event.from.parkedAt + 3, end.t)
      const clock = timeline(motion, false, !bridge, 1, plan)
      const arm = pivotPath(motion.samples, clock)
      const shots = direct(arm, clock, clock.duration, !bridge)
      assert.ok(shots.every((s, i) => !i || s.start > shots[i - 1].start))
      assert.equal(shots.findLast(s => s.start <= (clock.firstContact + end.t - 1) / clock.duration).name, 'Reveal')
      for (const t of [end.t - 0.01, end.t - 2.99, end.t - 1]) {
        const pose = bridge ? clock.pose(t + clock.firstContact) : arm.pose(t)
        assert.equal(rackView(clock, t + clock.firstContact), undefined)
        close(pose.x, park.x)
        close(pose.y, park.y)
        assert.ok(bridge ? pose.lift > 0 : pose.z > 50)
        assert.ok(!pose.flow)
      }
      close(event.end, event.to.t)
      assert.equal(motion.samples.filter(s => s.start).length, 2)
    }
  }
})

test('final hold extends the film exactly once with no phantom deposit', () => {
  for (const mode of ['flat', 'pivot', 'bridge']) {
    function take(hold) {
      const m = gestures([artist('dab', [[480, 280]], 18, { hold })])
      const tools = mode === 'flat' ? undefined : schedule(m.samples, 'sleeve', pourHeight, 'river', mode === 'bridge')
      assert.equal(m.samples.length, 1)
      return timeline(m, false, mode === 'pivot', 1, tools)
    }
    close(take(5).duration - take(0).duration, 5)
  }
})

test('blade rotation limits physical speed on tight corners', () => {
  const { samples } = gestures([artist('sweep', [[290, 380], [470, 380], [470, 600]], 25)])
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i]
    assert.ok(Math.abs(b.angle - a.angle) <= 2 * Math.PI * (b.t - a.t) + 1e-8)
    close(b.velocity, Math.hypot(b.x - a.x, b.y - a.y) / (b.t - a.t))
  }
})

test('a whip opens by distance, accelerates through the turn and closes before coming to rest', () => {
  const mark = artist('whip', line, 50)
  const { samples } = gestures([mark])
  const at = x => samples.find(s => s.x === x)
  assert.equal(samples[0].touch, 0)
  close(at(550).r, 50)
  assert.ok(at(300).r < 15 && at(800).r < 15)
  assert.ok(at(800).velocity > 2 * at(300).velocity)
  const dry = samples.find(s => s.x > 550 && s.touch === 0)
  assert.ok(dry.velocity > 600 && dry.x < 880)
  close(dry.dose, samples.at(-1).dose)
  assert.deepEqual(samples, gestures([JSON.parse(JSON.stringify(mark))]).samples)
  const sparse = gestures([artist('whip', [line[0], line.at(-1)], 50)]).samples
  samples.forEach((s, i) => {
    close(s.r, sparse[i].r)
    close(s.t, sparse[i].t)
  })
})

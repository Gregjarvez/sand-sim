import assert from 'node:assert/strict'
import test from 'node:test'
import { backlight } from '../src/lightbox/backlight.ts'
import { park, schedule } from '../src/lightbox/changer.ts'
import { dialAt, dialVisit, knobs, lampAt, lightAt, opening } from '../src/lightbox/dial.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { hinges, links, pivotPath, pourHeight, shoulder } from '../src/lightbox/pivot.ts'
import { timeline } from '../src/lightbox/prelude.ts'

const target = { hue: 195, tint: 75 }

test('the visit has the same length for every colour and returns to the park', () => {
  const a = dialVisit(10, park)
  const b = dialVisit(10, park)
  assert.equal(a.end, b.end)
  assert.ok(a.end - a.start > 5 && a.end - a.start < 12)
  const last = dialAt(a, a.end)
  assert.deepEqual([last.x, last.y, last.z], [park.x, park.y, park.z])
  assert.equal(dialAt(a, a.start - 0.01), undefined)
})

test('the light opens warm, sweeps colour then tint, and only relights while turning', () => {
  const plan = dialVisit(4, park)
  const lamp = backlight(target.hue, target.tint)
  assert.deepEqual(lightAt(plan, 0, target), opening)
  const [hue, tint] = plan.turns
  assert.equal(hue.knob, 'hue')
  assert.ok(tint.start > hue.end)
  const middle = lightAt(plan, (hue.start + hue.end) / 2, target)
  assert.ok(middle.hue > opening.hue && middle.hue < target.hue)
  assert.equal(middle.tint, opening.tint)
  assert.deepEqual(lightAt(plan, plan.end, target), target)
  // The same object outside the turns lets the bed skip relighting.
  assert.equal(lampAt(plan, plan.end, target, lamp), lamp)
  assert.equal(lampAt(plan, 0, target, lamp), lampAt(plan, 1, target, lamp))
  assert.equal(lampAt(undefined, 0, target, lamp), lamp)
})

test('the chuck is seated and locked on each knob while it turns', () => {
  const plan = dialVisit(0, park)
  for (const turn of plan.turns) {
    const pose = dialAt(plan, (turn.start + turn.end) / 2)
    const knob = knobs[turn.knob]
    assert.equal(pose.knob, turn.knob)
    assert.equal(pose.lock, 1)
    assert.ok(Math.hypot(pose.x - knob.x, pose.y - knob.y) < 1e-6)
  }
})

test('both knobs are within the pivot arm’s reach', () => {
  for (const knob of Object.values(knobs)) {
    assert.ok(Math.hypot(knob.x - shoulder.x, knob.y - shoulder.y) < links.upper + links.fore - 20)
    const { x, y } = hinges(knob.x, knob.y, 'right')
    assert.ok(Math.hypot(x - knob.x, y - knob.y) < 1e-6)
  }
})

test('a machine-free visit turns the knobs on their own', () => {
  const plan = dialVisit(2, park, false)
  assert.equal(plan.stops.length, 0)
  assert.equal(dialAt(plan, 3), undefined)
  assert.deepEqual(lightAt(plan, plan.end, target), target)
})

test('an opening visit sets the light before the first pickup and holds back every contact', () => {
  const marks = [
    { tool: 'finger', radius: 12, points: [[300, 330], [360, 400]] },
    { tool: 'finger', radius: 12, action: 'pour', points: [[500, 330], [520, 400]] },
  ]
  const plain = gestures(marks)
  const without = schedule(plain.samples, 'sleeve', pourHeight)
  const motion = gestures(marks)
  const dial = dialVisit(0, park)
  const tools = schedule(motion.samples, 'sleeve', pourHeight, 'river', false, dial.end)
  assert.equal(tools.exchanges[0].start, dial.end)
  const lead = dial.end
  motion.samples.forEach((s, i) => assert.ok(Math.abs(s.t - plain.samples[i].t - lead) < 1e-9))
  assert.ok(Math.abs(tools.end - without.end - lead) < 1e-9)
  // The knobs finish turning before anything touches the glass.
  assert.ok(dial.turns.at(-1).end < motion.samples[0].t)
  assert.deepEqual(lightAt(dial, motion.samples[0].t, target), target)
  const clock = timeline(motion, false, true, 1, tools, dial)
  const arm = pivotPath(motion.samples, clock, { head: 'sleeve', clearance: 14, elbow: 'right' })
  const [hue] = dial.turns
  const turning = arm.pose(clock.firstContact + (hue.start + hue.end) / 2)
  assert.equal(turning.knob, 'hue')
  // The arm leaves the knobs from its park, exactly where the first pickup starts.
  const before = arm.pose(clock.firstContact + dial.end - 1e-6),
    after = arm.pose(clock.firstContact + dial.end + 1e-6)
  for (const axis of ['x', 'y', 'z']) assert.ok(Math.abs(before[axis] - after[axis]) < 0.01, axis)
})

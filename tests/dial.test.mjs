import assert from 'node:assert/strict'
import test from 'node:test'
import { backlight } from '../src/lightbox/backlight.ts'
import { park } from '../src/lightbox/changer.ts'
import { dialAt, dialVisit, knobs, lampAt, lightAt, opening } from '../src/lightbox/dial.ts'
import { hinges, links, shoulder } from '../src/lightbox/pivot.ts'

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

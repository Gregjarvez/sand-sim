import { clusters } from '../src/lightbox/clumps.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { grains } from '../src/lightbox/grains.ts'
import { gestures, fallTime } from '../src/lightbox/gesture.ts'
import { pivotPath } from '../src/lightbox/pivot.ts'
import { timeline } from '../src/lightbox/prelude.ts'
import { wheelOffset } from '../src/lightbox/dispenser.ts'

test('a local pour adds mass, a lift removes it and the same marks replay exactly', () => {
  const bed = grains(180, 160, { packed: new Uint32Array(), state: 1234 })
  const mass = () => bed.coverage.reduce((sum, n) => sum + n, 0)
  const pour = () => bed.sprinkle(90, 80, 48, 0, 0.8)
  const lift = () => bed.push(90, 80, 42, 0, 0, 'finger', 0.75, true)
  assert.equal(mass(), 0)
  pour()
  const light = mass()
  pour()
  pour()
  pour()
  assert.ok(mass() > 3 * light)
  const dark = mass()
  lift()
  assert.ok(mass() < dark)
  assert.equal(mass(), bed.count * 256)
  pour()
  const after = bed.coverage.slice()
  assert.equal(mass(), bed.count * 256)
  bed.reset()
  assert.equal(mass(), 0)
  for (let i = 0; i < 4; i++) pour()
  lift()
  pour()
  assert.deepEqual(bed.coverage, after)
})

test('the arm closes its outlet across gaps and changes to pickup after the pour lands', () => {
  const motion = gestures([
    {
      action: 'pour',
      tool: 'finger',
      radius: 20,
      points: [
        [300, 130],
        [710, 130],
      ],
    },
    {
      action: 'lift',
      tool: 'finger',
      radius: 15,
      points: [
        [710, 130],
        [320, 130],
      ],
    },
  ])
  const clock = timeline(motion, false, true)
  const firstLift = motion.samples.findIndex((s) => s.action === 'lift')
  const last = motion.samples[firstLift - 1],
    lift = motion.samples[firstLift]
  assert.ok(lift.t > last.t + fallTime)
  for (const head of ['wheel', 'sleeve']) {
    const arm = pivotPath(motion.samples, clock, { head, elbow: 'right', clearance: 14 })
    const pouring = arm.pose(0.1)
    assert.ok(pouring.gate > 0 && pouring.z > 30)
    const sample = motion.samples[3]
    assert.ok(Math.abs(arm.pose(sample.t).x + (head === 'wheel' ? wheelOffset : 0) - sample.x) < 1e-6)
    assert.equal(arm.pose(last.t + fallTime).gate, 0)
    assert.equal(arm.pose(lift.t).pickup, 1)
    assert.equal(arm.pose(lift.t).z, 0)
  }
})

test('clumped pours replay the same raised grains and respond to partial and full lifts', () => {
  const bed = clusters()
  const [pour] = gestures([
    { action: 'pour', clump: true, tool: 'finger', radius: 12, points: [[200, 300]] },
  ]).samples
  assert.equal(pour.clump, true)
  bed.add(pour, 0, 1)
  const first = structuredClone(bed.pieces)
  assert.ok(first.length > 1)
  bed.add({ ...pour, start: false }, 1, 2)
  assert.deepEqual(bed.pieces, first)
  bed.disturb({ ...pour, action: 'lift', r: 80, touch: 0.45 })
  assert.ok(bed.pieces[0].r < first[0].r)
  bed.disturb({ ...pour, action: 'lift', r: 80, touch: 1 })
  assert.equal(bed.pieces.length, 0)
  bed.reset()
  bed.add(pour, 0, 1)
  assert.deepEqual(bed.pieces, first)
})

test('a drawing dose lands progressively and rolls outward without changing the settled print', () => {
  const bed = grains(180, 160, { packed: new Uint32Array(), state: 1234 })
  bed.sprinkle(90, 80, 48, 0, 0.8, 'diffuser', { at: 1, x: 90, y: 80, lag: 0, run: 0 })
  const settled = bed.coverage.slice()
  const loads = bed.loads.slice()
  function frame(time) {
    let mass = 0, moment = 0
    bed.expose(time, () => {
      for (const [i, value] of bed.coverage.entries()) {
        assert.ok(value >= 0)
        mass += value
        moment += value * ((i % 180 - 90) ** 2 + (Math.floor(i / 180) - 80) ** 2)
      }
      assert.equal(mass, bed.loads.reduce((sum, n) => sum + n, 0) * 256)
    })
    assert.deepEqual(bed.coverage, settled)
    assert.deepEqual(bed.loads, loads)
    return { mass, moment }
  }
  const early = frame(1.02)
  const landing = frame(1.05)
  const rolling = frame(1.12)
  assert.deepEqual(frame(1.05), landing)
  const rest = frame(1.25)
  assert.ok(early.mass > 0 && early.mass < landing.mass)
  assert.equal(landing.mass, bed.count * 256)
  assert.equal(rolling.mass, rest.mass)
  assert.ok(landing.moment < rolling.moment && rolling.moment < rest.moment)
  bed.reset()
  bed.sprinkle(90, 80, 48, 0, 0.8)
  assert.deepEqual(bed.coverage, settled)
})

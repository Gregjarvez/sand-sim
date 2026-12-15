import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera } from 'three'
import { aim, inFrame } from '../src/lightbox/camera.ts'
import { schedule } from '../src/lightbox/changer.ts'
import { wheelOffset } from '../src/lightbox/dispenser.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { drive, reach } from '../src/lightbox/machine.ts'
import { pivotPath, pourHeight } from '../src/lightbox/pivot.ts'
import { timeline } from '../src/lightbox/prelude.ts'
import { bowlAt, capacity, fullBowls, order, pickup } from '../src/lightbox/reservoir.ts'
import { framing } from '../src/lightbox/framing.ts'

const pour = (material, points = [[410, 300]], radius = 24) =>
  ({ action: 'pour', tool: 'finger', radius, points, material })
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, a + ' differs from ' + b)

function plan(strokes, machine) {
  const motion = gestures(strokes)
  const bridge = machine === 'bridge'
  const head = bridge ? 'sleeve' : machine
  const tools = schedule(motion.samples, head, pourHeight, 'quartz', bridge)
  const clock = timeline(motion, false, !bridge, 1, tools)
  const path = pivotPath(motion.samples, clock, { head, clearance: 14, elbow: 'right' })
  const state = t => tools.tank.at(t, path.spindle(t + clock.firstContact).dose ?? 0)
  return { tools, path, state, clock, samples: motion.samples }
}

for (const machine of ['sleeve', 'wheel', 'bridge']) {
  test(machine + ' returns leftovers and draws from the matching bowl without redundant trips', () => {
    const { tools, path, state, clock, samples } = plan([
      pour('quartz'), pour(), pour('basalt'), pour('river'),
    ], machine)
    assert.deepEqual(tools.tank.visits.map(v => [v.material, Math.sign(v.amount)]), [
      ['quartz', 1], ['quartz', -1], ['basalt', 1], ['basalt', -1], ['river', 1],
    ])
    const initial = state(0)
    assert.equal(initial.held, 0)
    assert.deepEqual(initial.levels, fullBowls())
    for (const visit of tools.tank.visits) {
      const { x, y } = pickup
      const t = (visit.start + visit.end) / 2
      const time = t + clock.firstContact
      if (machine === 'bridge') {
        const rig = drive(clock.pose, time)
        close(rig.bridge + reach, x)
        close(rig.carriage, y)
        assert.ok(rig.spout < 70)
      } else {
        const p = path.pose(time)
        close(p.x + (machine === 'wheel' ? wheelOffset : 0), x)
        close(p.y, y)
        assert.equal(p.changer.phase, visit.amount < 0 ? 'Return' : 'Refill')
      }
      const mid = state(t)
      assert.equal(mid.material, visit.material)
      close(mid.held, (visit.held + visit.amount / 2) / capacity)
      const before = state(visit.start), after = state(visit.end)
      assert.equal(Math.sign(after.levels[visit.material] - before.levels[visit.material]), Math.sign(visit.amount))
      for (const k of order)
        if (k !== visit.material) close(before.levels[k], after.levels[k])
      assert.deepEqual(state(t), mid)
    }
    const last = samples.at(-1)
    close(state(last.t).held * capacity + last.dose, tools.tank.visits.reduce((n, v) => n + v.amount, 0))
    assert.deepEqual(initial, state(0))
  })
}
test('a long continuous pour refills at the last deposit and preserves segment time and mass', () => {
  const strokes = [pour('river', [[80, 80], [1280, 80], [1280, 850], [80, 850]], 95)]
  const original = gestures(strokes).samples
  const { tools, samples, path, state } = plan(strokes, 'wheel')
  assert.equal(tools.tank.rotations.length, 0)
  assert.ok(tools.tank.visits.length >= 3)
  assert.equal(samples.length, original.length)
  let pauses = 0
  for (const [i, s] of samples.entries()) {
    assert.equal(s.dose, original[i].dose)
    assert.equal(s.start, original[i].start)
    const p = path.pose(s.t)
    close(p.x + wheelOffset, s.x)
    close(p.y, s.y)
    close(state(s.t).held * capacity + s.dose,
      tools.tank.visits.filter(v => v.end <= s.t).reduce((n, v) => n + v.amount, 0))
    if (!s.resume) continue
    pauses++
    const prev = samples[i - 1]
    const resume = path.pose(s.resume)
    close(resume.x + wheelOffset, prev.x)
    close(resume.y, prev.y)
    close(resume.dose, prev.dose)
    close(s.t - s.resume, original[i].t - original[i - 1].t)
    close(path.pose((prev.t + s.resume) / 2).gate, 0)
  }
  assert.equal(pauses, tools.tank.visits.length - 1)
})

test('automatic story shows the bowls during the first fill and subsequent material changes', () => {
  const { tools, path, clock } = plan([pour('river'), pour('basalt')], 'sleeve')
  const camera = framing(path, clock, 'story', 'right', 'still', clock.duration)
  for (const visit of tools.tank.visits) {
    const view = camera((visit.start + visit.end) / (2 * clock.duration))
    const frame = aim(new PerspectiveCamera(), view)
    assert.ok(inFrame(frame, pickup.x, pickup.y).every(c => c > 0.05 && c < 0.95))
  }
})

for (const machine of ['sleeve', 'wheel', 'bridge']) {
  test(machine + ' indexes every sand at the same point with the nozzle clear', () => {
    const { tools, state } = plan(order.map(k => pour(k)), machine)
    assert.equal(tools.tank.rotations.length, 10)
    for (const { start, end, from, delta } of tools.tank.rotations) {
      const t = (start + end) / 2
      const pose = tools.at(t).pose
      assert.equal(pose.phase, 'Rotate')
      assert.ok(pose.z >= 90)
      assert.ok(Math.abs(delta) <= Math.PI)
      close(state(t).angle, from + delta / 2)
      close(state(start).angle, from)
      close(state(end).angle, from + delta)
      close(state(t).angle, from + delta / 2)
    }
    for (const v of tools.tank.visits) {
      const angle = state(v.end).angle
      close(angle, state(v.start - 0.28).angle)
      close(angle, state(v.end + 0.28).angle)
      const dish = bowlAt(v.material, angle)
      close(dish.x, pickup.x)
      close(dish.y, pickup.y)
    }
  })
}

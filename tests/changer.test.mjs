import test from 'node:test'
import assert from 'node:assert/strict'
import { dock, schedule, slots, pours } from '../src/lightbox/changer.ts'
import { wheelOffset } from '../src/lightbox/dispenser.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { pivotPath, pourHeight } from '../src/lightbox/pivot.ts'
import { timeline } from '../src/lightbox/prelude.ts'
import { grains, bareSeed } from '../src/lightbox/grains.ts'

const marks = [
  {},
  { tip: 'ball' },
  { tip: 'rake' },
  { tool: 'blend' },
  { tool: 'palm' },
  { action: 'lift' },
  { action: 'pour', radius: 42 },
  { action: 'pour' },
  { action: 'pour', radius: 4 },
  { action: 'pour', clump: true },
].map((s, i) => ({
  tool: 'finger',
  radius: 12,
  points: [
    [220 + i * 60, 330],
    [245 + i * 60, 400],
  ],
  ...s,
}))
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-5, `${a} differs from ${b}`)
for (const head of ['wheel', 'sleeve'])
  test(head + ' couples only while seated, clears the rack and returns every tool', () => {
    const motion = gestures(marks)
    const plan = schedule(motion.samples, head, pourHeight)
    const clock = timeline(motion, false, true, 1, plan)
    const path = pivotPath(motion.samples, clock, { head, clearance: 14, elbow: 'right' })
    assert.deepEqual(
      motion.samples.filter((s) => s.start).map((s) => s.attachment),
      slots,
    )
    assert.equal(plan.clicks.length, slots.length * 2)
    const offset = (tool) => (head === 'wheel' && pours(tool) ? wheelOffset : 0)
    for (const s of motion.samples) {
      const p = path.pose(s.t)
      assert.equal(p.changer.mounted, s.attachment)
      close(p.x + offset(s.attachment), s.x)
      close(p.y, s.y)
      close(p.z, s.action === 'pour' ? pourHeight : 0)
    }
    for (const event of plan.exchanges) {
      const stops = event.stops
      for (const stop of stops) {
        if (!['Lock', 'Release'].includes(stop.phase)) continue
        const tool = stop.phase === 'Lock' ? event.to.attachment : event.from.attachment
        const seat = dock(tool)
        const before = path.pose(stop.t - 0.09),
          after = path.pose(stop.t + 0.05)
        for (const p of [before, after]) {
          close(p.x + offset(tool), seat.x)
          close(p.y, seat.y)
          close(p.z, seat.z)
          close(p.gate, 0)
        }
        close(before.changer.lock, 0.5)
        assert.equal(after.changer.mounted, stop.phase === 'Lock' ? tool : undefined)
        assert.deepEqual(path.pose(stop.t - 0.09), before)
      }
      for (let t = event.start + 0.01; t < event.end - 0.01; t += 0.017) {
        const p = path.pose(t)
        if (t - event.start > 0.045) close(p.gate, 0)
        if (['Approach', 'Traverse'].includes(p.changer.phase)) assert.ok(p.z >= 95)
      }
    }
    assert.equal(path.pose(clock.duration).changer.mounted, undefined)
    assert.equal(path.pose(clock.duration).changer.phase, 'Park')
  })
test('repeated strokes with the same cartridge stay over the glass', () => {
  const m = gestures([marks[0], marks[0]])
  const before = m.samples.map((s) => s.t)
  const plan = schedule(m.samples, 'sleeve', pourHeight)
  assert.equal(plan.exchanges.length, 2)
  m.samples.forEach((s, i) => close(s.t - before[i], plan.exchanges[0].end))
})
test('smaller bores tighten the footprint at the same metered dose', () => {
  function spread(tool) {
    const bed = grains(260, 260, bareSeed())
    bed.sprinkle(130, 130, 22, 10, 0.75, tool)
    const moment = bed.coverage.reduce(
      (n, m, i) => n + m * (((i % 260) - 130) ** 2 + (Math.floor(i / 260) - 130) ** 2),
      0,
    )
    return { moment, count: bed.count }
  }
  const fine = spread('precision'),
    micro = spread('micro'),
    wide = spread('diffuser')
  assert.equal(wide.count, micro.count)
  assert.ok(micro.moment < fine.moment && fine.moment < wide.moment)
})

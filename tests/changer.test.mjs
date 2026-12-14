import test from 'node:test'
import assert from 'node:assert/strict'
import { scale } from '../src/lightbox/film.ts'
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
      close(p.z, s.action === 'pour' ? (head === 'sleeve' ? 9 * scale : pourHeight) : 0)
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

test('guided deposits hold the wrist level and drain before a separate 14 mm stroke', () => {
  const motion = gestures([300, 300 + 25 * scale, 560].map(x => ({
    action: 'pour', tool: 'finger', radius: 10, points: [[x, 400]],
  })))
  const tools = schedule(motion.samples, 'sleeve', pourHeight)
  const clock = timeline(motion, false, true, 1, tools)
  const arm = pivotPath(motion.samples, clock, { head: 'sleeve', elbow: 'right', clearance: 24, scout: true })
  const [a, b, c] = motion.samples
  const depart = b.t + 0.09 + Math.sqrt(18 / 9810)
  close(arm.pose(a.t).gate, 0)
  close(arm.pose(a.t + 0.045).gate, 1)
  close(arm.pose(a.t + 0.09).gate, 0)
  const inspect = arm.pose(a.t + 0.045, 1)
  close(inspect.gate, 0)
  close(inspect.extension, 0)
  close(inspect.z, 23 * scale)
  close(arm.pose(a.t + 0.045).gate, 1)
  close(arm.pose(depart).z, 9 * scale)
  close(arm.pose(depart + 0.12).z, 16 * scale)
  close(arm.pose(depart + 0.24).z, 23 * scale)
  close(arm.pose(c.t - 0.12).z, 16 * scale)
  const saved = arm.pose(depart + 0.12)
  for (let t = a.t; t < c.t; t += 0.002) {
    const p = arm.pose(t)
    close(p.z + p.extension, 23 * scale)
    if (t <= depart) close(p.z, 9 * scale)
    if (t > b.t && t <= depart + 0.24) close(p.x, b.x)
    if (t > depart + 0.24 && t < c.t - 0.24) close(p.z, 23 * scale)
    if (t > c.t - 0.24) close(p.x, c.x)
    if (t > b.t + 0.09) close(p.gate, 0)
  }
  assert.deepEqual(arm.pose(depart + 0.12), saved)
  close(arm.pose(c.t + 0.045).gate, 1)
  close(arm.pose(c.t + 0.1).z, 9 * scale)
  close(arm.pose(c.t + 0.4).extension ?? 0, 0)
})

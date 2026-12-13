import assert from 'node:assert/strict'
import test from 'node:test'
import { gestures } from '../src/lightbox/gesture.ts'
import { blade, drive, parked, reach, travel } from '../src/lightbox/machine.ts'
import { preparation, release, spoutAt, streamDuration, timeline } from '../src/lightbox/prelude.ts'
import { river } from '../src/lightbox/river.ts'
import { height, width } from '../src/lightbox/sand.ts'

const stroke = (points, radius, tool = 'finger') => ({ points, radius, tool })
const near = (a, b, tolerance = 1e-6) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`)

test('the blade meets the sand on the mark and turns to the width of the stroke', () => {
  for (const radius of [5, 30, 80]) {
    const motion = gestures([
      stroke(
        [
          [300, 460],
          [1000, 460],
        ],
        radius,
        radius > 40 ? 'palm' : 'finger',
      ),
    ])
    const t = motion.samples[Math.floor(motion.samples.length / 2)].t
    const pose = motion.pose(t)
    const rig = drive(motion.pose, t)
    near(rig.bridge - reach, pose.x)
    near(rig.carriage, pose.y)
    assert.equal(rig.lift, 0)
    assert.equal(rig.pouring, 0)
    // Travelling along x, the blade's extent across the travel is the mark.
    near(Math.abs(Math.sin(rig.yaw)) * blade, 2 * pose.radius, 3)
  }
})

test('the blade never swings into the long rails and lifts clear between marks', () => {
  const film = timeline(gestures(river()), false)
  let lifted = 0
  for (let t = 0; t < film.duration; t += 1 / 30) {
    const pose = film.pose(t)
    if (!pose) continue
    const rig = drive(film.pose, t)
    const reachY = (Math.abs(Math.sin(rig.yaw)) * blade) / 2
    if (rig.lift < 1 && pose.y > 0 && pose.y < height) {
      assert.ok(pose.y - reachY > -1e-6 && pose.y + reachY < height + 1e-6, `blade over the rail at ${t}s`)
    }
    if (pose.lift > 0.99) lifted++
    assert.ok(rig.lift >= 0 && rig.lift <= parked.lift)
    assert.ok(rig.bridge >= travel.left && rig.bridge <= travel.right)
    assert.ok(rig.carriage >= travel.far && rig.carriage <= travel.near)
  }
  assert.ok(lifted > 10)
  assert.deepEqual(drive(film.pose, film.duration + 1), parked)
  assert.deepEqual(drive(gestures([]).pose, 0), parked)
})

test('the dipper visits the bowl, then leads the falling sand with the blade stowed', () => {
  const film = timeline(gestures(river()), true)
  const dip = drive(film.pose, 1.13)
  assert.equal(dip.pouring, 1)
  assert.ok(dip.carriage < -150, 'the carriage is out over the bowl')
  assert.ok(dip.spout < 60, 'the spout is below the surface of the sand')
  assert.equal(dip.lift, parked.lift)
  for (const u of [0.1, 0.5, 0.9]) {
    const t = release + u * streamDuration
    const rig = drive(film.pose, t)
    const spout = spoutAt(t)
    near(rig.bridge + reach, Math.min(travel.right + reach, spout.x))
    near(rig.carriage, spout.y)
    assert.ok(rig.spout > 150)
    near(Math.abs(rig.yaw), Math.PI / 2)
  }
  // Moving on from the pour to the first mark, nothing jumps.
  let previous = drive(film.pose, release)
  for (let t = release; t < preparation + 2; t += 1 / 120) {
    const rig = drive(film.pose, t)
    assert.ok(Math.abs(rig.bridge - previous.bridge) < 24, `bridge jumps at ${t}s`)
    assert.ok(Math.abs(rig.carriage - previous.carriage) < 24, `carriage jumps at ${t}s`)
    assert.ok(Math.abs(rig.spout - previous.spout) < 12 && Math.abs(rig.lift - previous.lift) < 12)
    previous = rig
  }
  assert.ok(width > 0)
})

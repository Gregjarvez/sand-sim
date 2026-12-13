import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { aim } from '../src/lightbox/camera.ts'
import { wheelOffset } from '../src/lightbox/dispenser.ts'
import { left, top } from '../src/lightbox/film.ts'
import { framing } from '../src/lightbox/framing.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { firstDrawing, pattern } from '../src/lightbox/patterns.ts'
import { pivotPath } from '../src/lightbox/pivot.ts'
import { release, spoutAt, stream, streamDuration, timeline } from '../src/lightbox/prelude.ts'
import { valley } from '../src/lightbox/valley.ts'

const tap = { tool: 'finger', radius: 7, points: [[1320, 850]] }
const corners = [
  [22, 22],
  [1338, 902],
  [1338, 22],
  [22, 902],
].map((point) => ({ ...tap, points: [point] }))

function plan(strokes, { pour = false, elbow = 'right', head = 'sleeve' } = {}) {
  const motion = gestures(strokes)
  const clock = timeline(motion, pour, true)
  const path = pivotPath(motion.samples, clock, { elbow, head, clearance: 24 })
  const take = (mode, seconds = 15, move = 'still', subject) =>
    framing(path, clock, mode, elbow, move, seconds, subject)
  return { path, clock, take }
}

test('story holds a few low compositions, cuts on the lift and stays still through the reveal', () => {
  const { take, clock, path } = plan(pattern(firstDrawing))
  const at = take('story')
  assert.deepEqual(
    at.shots.map((s) => s.name),
    ['Arm', 'Detail', 'Wide', 'Reveal'],
  )
  const [arm, detail, wide, reveal] = at.shots
  assert.ok(at(arm.start).tilt < 35)
  assert.ok(at(detail.start).tilt < 25)
  assert.ok(at(detail.start).distance < at(wide.start).distance)
  assert.equal(reveal.start, path.lifted / clock.duration)
  assert.deepEqual(at(1), at(reveal.start))
  for (const { start, end } of [arm, detail, wide]) {
    assert.ok((end - start) * 15 > 2)
    let prev = at(start)
    for (let f = start + 1 / 900; f < end; f += 1 / 900) {
      const v = at(f)
      assert.equal(v.distance, prev.distance)
      assert.equal(v.orbit, prev.orbit)
      assert.equal(v.tilt, prev.tilt)
      assert.ok(Math.hypot(v.x - prev.x, v.y - prev.y) < 0.2)
      prev = v
    }
  }
})

test('framing protects the head, elbow and final marks across drawings, camera moves and time-lapses', () => {
  const camera = new PerspectiveCamera()
  function visible(x, y, z) {
    const p = new Vector3(left + x, -top - y, z).project(camera)
    assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < 0.95, JSON.stringify(p))
  }
  for (const [strokes, elbow, head, move, seconds] of [
    [pattern(firstDrawing), 'right', 'sleeve', 'still', 15],
    [pattern({ ...firstDrawing, pattern: 'paris' }), 'left', 'wheel', 'push', 10],
    [valley(), 'right', 'wheel', 'arc', 30],
    [corners, 'left', 'sleeve', 'handheld', 15],
    [[tap], 'right', 'sleeve', 'still', 2],
  ]) {
    const { path, clock, take } = plan(strokes, { elbow, head })
    for (const mode of ['arm', 'detail', 'story']) {
      const at = take(mode, seconds, move)
      const reference = at(0.15)
      for (let i = 0; i < 600; i++) {
        const t = (path.lifted * i) / 600
        const f = t / clock.duration
        const p = path.pose(t)
        aim(camera, at(f))
        visible(p.x, p.y, 0)
        visible(p.x, p.y, p.z + 200)
        visible(p.x + (head === 'wheel' ? wheelOffset : -78), p.y + (head === 'wheel' ? 0 : 17), p.z + 246)
        if (at.shots[0].name === 'Arm' && f < at.shots[0].end) visible(p.ex, p.ey, 250)
      }
      const box = path.bounds()
      aim(camera, at(1))
      for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) visible(x, y, 0)
      assert.deepEqual(at(0.15), reference)
    }
  }
})

test('the camera lets the tool cross the frame during long diagonal sweeps', () => {
  const stroke = { ...tap, points: corners.map((c) => c.points[0]) }
  const at = plan([stroke]).take('detail')
  let prev = at(0)
  for (let i = 1; i < at.shots[0].end * 900; i++) {
    const v = at(i / 900)
    assert.ok(Math.hypot(v.x - prev.x, v.y - prev.y) * 60 < 12)
    prev = v
  }
})

test('the edit adapts to available drawing time, machine visibility and preparation alone', () => {
  const { take, clock } = plan(pattern(firstDrawing), { pour: true })
  const short = take('story', 10)
  assert.deepEqual(
    short.shots.map((s) => s.name),
    ['Pickup', 'Pour', 'Arm', 'Detail', 'Reveal'],
  )
  assert.equal(short.shots[2].start, clock.firstContact / clock.duration)
  assert.deepEqual(short(0.05), take('film', 10)(0.05))
  const long = take('story', 30, 'still', 'sand')
  assert.deepEqual(
    long.shots.map((s) => s.name),
    ['Pickup', 'Side', 'Pour', 'Side', 'Detail', 'Wide', 'Detail', 'Wide', 'Reveal'],
  )
  assert.equal(long(0.5).z, 0)
  const only = plan([], { pour: true }).take('story')
  assert.deepEqual(only.shots.map((s) => s.name), ['Pickup', 'Arm', 'Pour', 'Reveal'])
  assert.ok(Object.values(only(1)).every(Number.isFinite))
})

test('the close pour keeps the spout and falling stream in frame at different feed rates', () => {
  const motion = gestures(pattern(firstDrawing))
  const camera = new PerspectiveCamera()
  for (const feed of [0.5, 1, 1.5]) {
    const clock = timeline(motion, true, true, feed)
    const path = pivotPath(motion.samples, clock)
    for (const move of ['still', 'arc', 'push']) {
      const at = framing(path, clock, 'story', 'right', move, clock.duration)
      for (let i = 0; i < 100; i++) {
        const u = i / 100
        const time = release + (streamDuration * u) / feed
        const view = at(time / clock.duration)
        if (time / clock.duration < at.shots.find(s => s.name === 'Pour').start) {
          assert.ok(view.distance > 55)
          continue
        }
        assert.ok(view.distance < 55 && view.tilt < 14)
        aim(camera, view)
        for (const age of [0, 0.15]) {
          const { x, y } = spoutAt(clock.pourTime(time) - age)
          for (const z of [0, stream(u).z]) {
            const p = new Vector3(left + x, -top - y, z).project(camera)
            assert.ok(Math.abs(p.x) < 0.9 && Math.abs(p.y) < 9 / 16)
          }
        }
      }
    }
  }
})

test('long stories return to detail and reserve the final hold for the reveal', () => {
  const { take } = plan(pattern(firstDrawing))
  const shots = take('story', 75).shots
  assert.ok(shots.filter((s) => s.name === 'Detail').length >= 3)
  assert.equal(shots.at(-1).name, 'Reveal')
  for (const [i, shot] of shots.entries()) {
    assert.equal(shot.start, i ? shots[i - 1].end : 0)
    assert.ok(shot.end > shot.start)
    if (shot.name === 'Wide') assert.ok((shot.end - shot.start) * 75 < 12)
  }
})

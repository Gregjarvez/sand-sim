import test from 'node:test'
import assert from 'node:assert/strict'
import { schedule } from '../src/lightbox/changer.ts'
import { crescent } from '../src/lightbox/crescent.ts'
import { framing } from '../src/lightbox/framing.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { pivotPath, pourHeight } from '../src/lightbox/pivot.ts'
import { timeline } from '../src/lightbox/prelude.ts'
import { attentionMap, direct, readStory } from '../src/lightbox/story.ts'
import { storyTime } from '../src/lightbox/storyTime.ts'

test('each real cartridge lock is framed, followed by context and a short finishing close-up', () => {
  const motion = gestures(crescent())
  const rack = schedule(motion.samples, 'wheel', pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const path = pivotPath(motion.samples, clock, { head: 'wheel', elbow: 'right', clearance: 14 })
  const take = framing(path, clock, 'story', 'right', 'still', clock.duration)
  for (const event of rack.exchanges.filter((e) => e.to)) {
    const lock = event.stops.find((s) => s.phase === 'Lock')
    const progress = lock.t / clock.duration
    const i = take.shots.findIndex((s) => s.end > progress)
    assert.equal(take.shots[i].name, 'Tool')
    assert.equal(take.shots[i].tool, event.to.attachment)
    assert.equal(take.shots[i + 1].name, 'Arm')
    assert.deepEqual(take(progress), take(progress - 0.1 / clock.duration))
  }
  const close = take.shots.filter((s) => s.name === 'Detail')
  assert.ok(close.length >= 2)
  for (const s of close) assert.ok((s.end - s.start) * clock.duration < 2.7)
  assert.equal(take.shots.at(-1).name, 'Reveal')
})

test('subject maps steer detail selection within the same tool path', () => {
  const path = { lifted: 12, spindle: (t) => ({ x: t * 100, y: 350, pressure: 1 }) }
  const clock = { duration: 14, firstContact: 0, lead: 0 }
  function start(side) {
    const focus = Float32Array.from({ length: 680 * 462 }, (_, i) => Number(i % 680 > 270 === side))
    const attention = attentionMap({ focus, contour: new Float32Array(focus.length) })
    const shots = direct(path, clock, 14, false, attention)
    return shots.find((s) => s.name === 'Detail').start
  }
  assert.ok(start(true) > start(false))
})

test('story time maps offsets both ways, keeps the final frame and rejects invalid saved cuts', () => {
  const markers = [
    { start: 0, name: 'Wide', speed: 2 },
    { start: 0.5, name: 'Detail', speed: 0.5 },
  ]
  const time = storyTime(markers, 8)
  assert.equal(time.seconds, 10)
  assert.equal(time.sourceAt(2), 0.5)
  for (let i = 0; i <= 100; i++) assert.ok(Math.abs(time.sourceAt(time.screenAt(i / 100)) - i / 100) < 1e-9)
  assert.deepEqual(readStory({ markers }).markers, markers)
  assert.equal(readStory({ markers: markers.slice().reverse() }).markers, undefined)
  assert.equal(readStory({ markers: [{ start: 0, name: 'Wide', speed: 0 }] }).markers, undefined)
})

test('image emphasis changes shot choices and pacing while alternative cuts stay repeatable', () => {
  const path = { lifted: 20, spindle: (t) => ({ x: t * 65, y: 350, pressure: 1 }) }
  const clock = { duration: 22, firstContact: 0, lead: 0 }
  const plan = (left, variation = 0) =>
    direct(
      path,
      clock,
      22,
      true,
      Array.from({ length: 714 }, (_, i) => Number(i % 34 < 12 === left) * 255),
      variation,
    )
  const a = plan(true),
    b = plan(false),
    alternate = plan(true, 1)
  assert.notDeepEqual(
    a.map((s) => s.name),
    b.map((s) => s.name),
  )
  assert.notDeepEqual(
    a.map((s) => s.start),
    b.map((s) => s.start),
  )
  assert.notDeepEqual(alternate, a)
  assert.deepEqual(alternate, plan(true, 1))
  for (const shots of [a, b, alternate]) {
    assert.equal(shots[0].start, 0)
    assert.equal(shots.at(-1).name, 'Reveal')
    assert.equal(shots.at(-1).start, 20 / 22)
    for (let i = 0; i < shots.length - 1; i++) {
      assert.equal(shots[i].speed ?? 1, 1)
      const length = ((shots[i + 1].start - shots[i].start) * 22) / (shots[i].speed ?? 1)
      assert.ok(length >= 1.14)
      if (shots[i].name === 'Detail') assert.ok(length <= 4.01)
    }
  }
})

test('Mica corrects the approach in air, studies a turn and inspects the finished drawing before smiling', async () => {
  const { pattern, firstDrawing } = await import('../src/lightbox/patterns.ts')
  const { aim, inFrame, visorInFrame } = await import('../src/lightbox/camera.ts')
  const { PerspectiveCamera } = await import('three')
  const motion = gestures(pattern(firstDrawing))
  const rack = schedule(motion.samples, 'sleeve', pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const options = { elbow: 'right', clearance: 14 }
  const plain = pivotPath(motion.samples, clock, options)
  const path = pivotPath(motion.samples, clock, { ...options, scout: true })
  const take = framing(path, clock, 'story', 'right', 'still', clock.duration)
  const edit = storyTime(take.generated, clock.duration)
  assert.deepEqual(readStory({ markers: take.generated }).markers, take.generated)
  assert.deepEqual(edit.beats.map(e => e.beat.reaction), ['curious', 'focus', 'surprise', 'auto'])
  assert.ok(!direct(plain, clock, clock.duration, true).some(m => m.acting))
  const [start, , , finish] = edit.beats
  const hover = edit.sourceAt(start.from) * clock.duration
  const tip = path.spindle(hover)
  const aligned = plain.spindle(hover)
  assert.ok(tip.z > 0 && Math.hypot(tip.x - aligned.x, tip.y - aligned.y) > 20)
  for (const sample of motion.samples) {
    const time = sample.t + clock.firstContact
    assert.deepEqual(path.spindle(time), plain.spindle(time))
  }
  for (const { from, beat } of edit.beats) {
    assert.equal(edit.sourceAt(from), edit.sourceAt(from + beat.pause / 2))
  }
  assert.ok(path.approval > path.lifted && path.approval < path.parked)
  assert.ok(Math.abs(edit.sourceAt(finish.from) * clock.duration - path.approval) < 1e-6)
  const camera = new PerspectiveCamera()
  for (const shot of take.shots.filter(s => s.name === 'Detail')) {
    for (let i = 0; i < 30; i++) {
      const t = shot.start + (shot.end - shot.start) * i / 30
      aim(camera, take(t))
      const p = path.pose(t * clock.duration)
      const face = visorInFrame(camera, p, 22)
      assert.ok(face.x > face.width / 2 && face.x < 1 - face.width / 2 && face.y > 0.05 && face.y < 0.95)
      assert.ok(inFrame(camera, p.x, p.y).every(c => c > 0 && c < 1))
    }
  }
})

test('Mica and the hopper have separate silhouettes in automatic close-ups on both heads', async () => {
  const { pattern, firstDrawing } = await import('../src/lightbox/patterns.ts')
  const { aim, inFrame, visorInFrame } = await import('../src/lightbox/camera.ts')
  const { hopperReach } = await import('../src/lightbox/dispenser.ts')
  const { PerspectiveCamera } = await import('three')
  const camera = new PerspectiveCamera()
  for (const head of ['sleeve', 'wheel']) {
    const motion = gestures(pattern(firstDrawing))
    const rack = schedule(motion.samples, head, pourHeight)
    const clock = timeline(motion, false, true, 1, rack)
    const path = pivotPath(motion.samples, clock, { head, scout: true, elbow: 'right', clearance: 14 })
    const take = framing(path, clock, 'story', 'right', 'still', clock.duration)
    const details = take.shots.filter(s => s.name === 'Detail')
    assert.ok(details.length)
    for (const shot of details) {
      for (let i = 0; i < 30; i++) {
        const t = shot.start + (shot.end - shot.start) * i / 30
        const p = path.pose(t * clock.duration)
        aim(camera, take(t))
        const wheel = head === 'wheel'
        p.scout = { sway: wheel ? 15 : -15, lift: -6, yaw: 0, gaze: 0, tilt: 0, pitch: 0 }
        const face = visorInFrame(camera, p)
        const x = p.x + (wheel ? hopperReach : -hopperReach)
        const y = p.y + (wheel ? 0 : 17)
        const z = p.z - Math.min(20, p.z + p.compression) + 232
        for (let j = 0; j < 24; j++) {
          const a = j * Math.PI / 12
          const [rim] = inFrame(camera, x + 38 * Math.cos(a), y + 38 * Math.sin(a), z)
          assert.ok(Math.abs(face.x - rim) > face.width / 2)
        }
      }
    }
  }
})

test('Mica studies finished deposits at varied intervals after the stream clears', () => {
  const motion = gestures(Array.from({ length: 90 }, (_, i) => ({
    action: 'pour', tool: 'finger', radius: 8, points: [[i % 2 ? 300 : 810, 350 + i]],
  })))
  const rack = schedule(motion.samples, 'sleeve', pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const path = pivotPath(motion.samples, clock, { head: 'sleeve', scout: true, elbow: 'right', clearance: 14 })
  const cuts = direct(path, clock, clock.duration, true)
  assert.deepEqual(direct(path, clock, clock.duration, true), cuts)
  assert.deepEqual(readStory({ markers: cuts }).markers, cuts)
  const edit = storyTime(cuts, clock.duration)
  const pauses = edit.beats.slice(1, -1)
  assert.ok(pauses.length >= 4)
  assert.ok(new Set(pauses.map(e => e.beat.reaction)).size >= 3)
  for (const { from, beat } of pauses) {
    const time = edit.sourceAt(from) * clock.duration
    assert.ok(path.rests.some(t => Math.abs(t - time) < 1e-6))
    assert.equal(path.pose(time).gate, 0)
    assert.equal(edit.sourceAt(from), edit.sourceAt(from + beat.pause * 0.9))
    assert.ok(beat.pause >= 0.8)
  }
})

test('removal tools get more close coverage than pours on the same path', () => {
  const path = { lifted: 40, spindle: (t) => ({ x: 200 + 8 * t, y: 300 + 40 * Math.sin(t / 3), pressure: 1 }) }
  const attention = Array.from({ length: 714 }, () => 200)
  const close = (tool) => {
    const clock = { duration: 40, firstContact: 0, lead: 0, toolPlan: { exchanges: [{ to: { attachment: tool }, cleared: 0, stops: [{ t: 0 }, { t: 0 }, { t: 0 }] }] } }
    const markers = direct(path, clock, 40, true, attention)
    return markers.reduce((sum, m, i) => sum + (m.name === 'Detail' ? (markers[i + 1]?.start ?? 1) - m.start : 0), 0)
  }
  assert.ok(close('suction') > close('precision') * 1.3)
  assert.ok(close('stylus') > close('diffuser') * 1.3)
})

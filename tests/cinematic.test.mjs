import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { aim, inFrame } from '../src/camera/camera.ts'
import { left, top } from '../src/tools/film.ts'
import { framing } from '../src/camera/framing.ts'
import { gestures } from '../src/tools/gesture.ts'
import { firstDrawing, pattern } from '../src/drawing/patterns.ts'
import { pivotPath, pourHeight, visorZ } from '../src/robot/pivot.ts'
import { release, spoutAt, stream, streamDuration, timeline } from '../src/tools/prelude.ts'
import { schedule } from '../src/tools/changer.ts'
import { direct } from '../src/story/story.ts'
import { directShots } from '../src/ai/direction.ts'
import { valley } from '../src/drawing/examples/valley.ts'
import { hopperAt } from '../src/robot/hopper.ts'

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

test('Story opens square to the tray, whichever way the elbow starts', () => {
  const motion = gestures(pattern(firstDrawing))
  const clock = timeline(motion, false, true, 1, schedule(motion.samples, 'sleeve', pourHeight))
  for (const elbow of ['right', 'left']) {
    const path = pivotPath(motion.samples, clock, { head: 'sleeve', elbow, clearance: 14 })
    for (const orientation of ['landscape', 'portrait']) {
      const at = framing(path, clock, 'story', elbow, 'still', clock.duration, 'pivot', undefined, orientation)
      assert.ok(at.shots[0].continuous)
      // The low opening look at the machine: a few degrees of yaw here
      // tilts the whole table in the picture.
      assert.ok(at(0).tilt < 40)
      assert.equal(at(0).orbit, 0)
      // So do a wide shot and the start of Draw and reveal.
      const story = { markers: [{ name: 'Wide', start: 0 }, { name: 'Reveal', start: 0.8 }] }
      const wide = framing(path, clock, 'story', elbow, 'still', clock.duration, 'pivot', story, orientation)
      assert.equal(wide(0.4).orbit, 0)
      const film = framing(path, clock, 'film', elbow, 'still', clock.duration, 'pivot', undefined, orientation)
      assert.equal(film(0).orbit, 0)
      assert.ok(Math.abs(film(0.5).orbit) > 8)
    }
  }
})

test('Story holds the detail steady between Mica portraits and settles after the bow', () => {
  const motion = gestures(pattern(firstDrawing))
  const clock = timeline(motion, false, true, 1, schedule(motion.samples, 'sleeve', pourHeight))
  const path = pivotPath(motion.samples, clock, { head: 'sleeve', scout: true, elbow: 'right', clearance: 14 })
  for (const orientation of ['landscape', 'portrait']) {
    const at = framing(path, clock, 'story', 'right', 'still', clock.duration, 'pivot', undefined, orientation)
    // Two close-ups of the carving cut from one side to the other.
    assert.deepEqual(at.shots.map(s => s.insert ?? s.name), ['Mica wakes', 'Tool lock', 'Artwork', 'Carve', 'Carve', 'Mica smiles', 'Reveal'])
    const [, , art, detail, second, smile, reveal] = at.shots
    assert.ok(smile.start < path.approval / clock.duration && reveal.start > path.approval / clock.duration)
    const middle = at((art.start + art.end) / 2)
    const detailMid = at((detail.start + detail.end) / 2)
    assert.ok(at(0).tilt <= 40 && middle.tilt > at(0).tilt + 8)
    assert.ok(at(detail.start).distance < middle.distance * 0.92)
    for (const key of ['distance', 'tilt', 'orbit', 'stop']) assert.equal(at(detail.start)[key], detailMid[key])
    assert.ok(Math.abs(at(second.start).orbit - detailMid.orbit) >= 30)
    assert.ok(detailMid.stop < middle.stop)
    assert.ok(Math.abs(detailMid.orbit - middle.orbit) > 3)
    assert.ok(at(path.approval / clock.duration).tilt < 55)
    assert.ok(at(1).tilt >= 78)
    assert.deepEqual(at(0.99), at(1))
    const camera = new PerspectiveCamera()
    let prev = at(0), prevShot = at.shots[0], close = 0, shown = 0
    for (let i = 0; i <= clock.duration * 60; i++) {
      const t = i / 60, f = t / clock.duration, v = at(f)
      const shot = at.shots.find(s => f < s.end || s.end === 1)
      if (shot === prevShot || (shot.continuous && prevShot.continuous)) {
        assert.ok(Math.abs(v.tilt - prev.tilt) * 60 < 16)
        // A portrait pulls focus along the lens axis as the head swivels.
        if (shot.name !== 'Mica') assert.ok(Math.abs(v.distance - prev.distance) * 60 < 22)
        if (shot.continuous) assert.ok(Math.hypot(v.x - prev.x, v.y - prev.y) * 60 < 10)
      }
      prev = v
      prevShot = shot
      if (shot.name === 'Mica' || t > path.approval) continue
      const p = path.pose(t)
      aim(camera, v, orientation)
      const inside = (x, y, z) => inFrame(camera, x, y, z).every(n => n > 0.02 && n < 0.98)
      if (shot.name === 'Detail') {
        close++
        shown += inside(p.x, p.y, 0)
        continue
      }
      assert.ok(inside(p.x, p.y, 0))
      if (shot.continuous) assert.ok(inside(p.x, p.y, visorZ(p, 22)))
    }
    // The stylus may slip past the edge of a close-up now and then.
    assert.ok(shown > 0.75 * close)
    assert.deepEqual(at((art.start + art.end) / 2), middle)
  }
})

test('Story frames full-tray art prominently for YouTube 16:9 and TikTok/IG 9:16 and lands on a crisp Reveal', () => {
  const motion = gestures(valley())
  const clock = timeline(motion, false, true, 1, schedule(motion.samples, 'wheel', pourHeight))
  const path = pivotPath(motion.samples, clock, { head: 'wheel', scout: true, elbow: 'right', clearance: 14 })
  const box = path.bounds()
  const camera = new PerspectiveCamera()
  function span(view, orientation) {
    aim(camera, view, orientation)
    const pts = [[box.x0, box.y0], [box.x1, box.y0], [box.x0, box.y1], [box.x1, box.y1]].map(([x, y]) => inFrame(camera, x, y, 0))
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1])
    return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), bottom: Math.max(...ys) }
  }
  const yt = framing(path, clock, 'story', 'right', 'still', 30, 'pivot', undefined, 'landscape', 'across')
  const ytMid = span(yt(0.5), 'landscape')
  const ytEnd = span(yt(1), 'landscape')
  assert.ok(yt(0.5).tilt >= 70 && ytMid.w > 0.5 && ytMid.h > 0.55)
  assert.ok(yt(1).tilt >= 78 && ytEnd.w > 0.75 && ytEnd.h > 0.8)

  const reel = framing(path, clock, 'story', 'right', 'still', 30, 'pivot', undefined, 'portrait', 'along')
  const reelMid = span(reel(0.5), 'portrait')
  const reelEnd = span(reel(1), 'portrait')
  assert.ok(reelMid.w > 0.55 && reelMid.h > 0.45 && reelMid.bottom < 0.8)
  assert.ok(reel(1).tilt >= 78 && reelEnd.w > 0.8 && reelEnd.h > 0.7)
})

test('explicit shots protect the head, elbow and final marks across drawings, camera moves and time-lapses', () => {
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
      const at = mode === 'story'
        ? framing(path, clock, mode, elbow, move, seconds, 'pivot', { markers: direct(path, clock, seconds, true) })
        : take(mode, seconds, move)
      const reference = at(0.15)
      const box = path.bounds()
      for (let i = 0; i < 600; i++) {
        const t = (path.lifted * i) / 600
        const f = t / clock.duration
        const p = path.pose(t)
        aim(camera, at(f))
        const shot = at.shots.find(s => f < s.end)
        // The wheel can travel beyond the pane. Protect the full drawing
        // throughout Artwork, even when the user requests extra motion.
        if (shot?.name === 'Artwork') {
          for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) visible(x, y, 0)
          continue
        }
        visible(p.x, p.y, 0)
        const close = mode === 'story' && shot?.name === 'Detail'
        visible(p.x, p.y, p.z + (close ? 70 : 200))
        const hopper = hopperAt(p, head)
        if (!close) visible(hopper.x, hopper.y, p.z + 246)
        if (at.shots[0].name === 'Arm' && f < at.shots[0].end) visible(p.ex, p.ey, 250)
      }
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
    ['Pickup', 'Pour', 'Artwork', 'Reveal'],
  )
  assert.equal(short.shots[2].start, clock.firstContact / clock.duration)
  assert.ok(short(0).tilt < 40)
  const long = take('story', 30, 'still', 'sand')
  assert.deepEqual(
    long.shots.map((s) => s.name),
    ['Pickup', 'Pour', 'Artwork', 'Detail', 'Reveal'],
  )
  assert.equal(long(0.5).z, 0)
  const only = plan([], { pour: true }).take('story')
  assert.deepEqual(only.shots.map((s) => s.name), ['Pickup', 'Arm', 'Pour', 'Reveal'])
  assert.ok(Object.values(only(1)).every(Number.isFinite))
})

test('the low pour keeps the spout and falling stream in frame at different feed rates', () => {
  const motion = gestures(pattern(firstDrawing))
  const camera = new PerspectiveCamera()
  for (const feed of [0.5, 1, 1.5]) {
    const clock = timeline(motion, true, true, feed)
    const path = pivotPath(motion.samples, clock)
    for (const move of ['still', 'arc', 'push']) {
      const markers = direct(path, clock, clock.duration, true)
      const at = framing(path, clock, 'story', 'right', move, clock.duration, 'pivot', { markers })
      for (let i = 0; i < 100; i++) {
        const u = i / 100
        const time = release + (streamDuration * u) / feed
        const view = at(time / clock.duration)
        if (time / clock.duration < at.shots.find(s => s.name === 'Pour').start) {
          assert.ok(view.distance > 55)
          continue
        }
        assert.ok(view.tilt < 14)
        if (move === 'still') assert.deepEqual(view, at(at.shots.find(s => s.name === 'Pour').start))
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

test('Bloom gives the viewer time to read the drawing between inserts at different film lengths and aspect ratios', () => {
  const { path, clock } = plan(pattern(firstDrawing))
  for (const seconds of [15, 30, 75]) {
    for (const orientation of ['portrait', 'landscape']) {
      const take = framing(path, clock, 'story', 'right', 'still', seconds, 'pivot', undefined, orientation)
      const camera = new PerspectiveCamera()
      const box = path.bounds()
      const reveal = take.shots.at(-1)
      assert.equal(reveal.name, 'Reveal')
      let detail = 0
      for (const [i, shot] of take.shots.entries()) {
        assert.equal(shot.start, i ? take.shots[i - 1].end : 0)
        assert.ok(shot.end > shot.start)
        assert.equal(shot.speed ?? 1, 1)
        if (shot.name === 'Detail') {
          detail += shot.end - shot.start
          assert.ok(take((shot.start + shot.end) / 2).tilt < 50)
        }
        assert.ok(['Artwork', 'Detail', 'Reveal'].includes(shot.name))
        if (shot.name === 'Artwork') {
          let readable = 0
          for (let j = 0; j < 100; j++) {
            aim(camera, take(shot.start + (shot.end - shot.start) * j / 100), orientation)
            const inside = (x, y) => inFrame(camera, x, y).every(n => n > 0 && n < 1)
            if ([box.x0, box.x1].every(x => [box.y0, box.y1].every(y => inside(x, y)))) readable++
          }
          assert.ok(readable >= 90)
        }
      }
      assert.ok(detail > 0 && detail / reveal.start < 0.25)
    }
  }
})

test('a time-lapse keeps the active head in frame and finishes with room for the drawing', () => {
  const motion = gestures(valley())
  const clock = timeline(motion, false, true, 1, schedule(motion.samples, 'wheel', pourHeight))
  const path = pivotPath(motion.samples, clock, { head: 'wheel', scout: true, elbow: 'left', clearance: 14 })
  const box = path.bounds()
  const camera = new PerspectiveCamera()
  for (const orientation of ['portrait', 'landscape']) for (const axis of ['across', 'along']) {
    const take = move => framing(path, clock, 'story', 'left', move, 15, 'pivot', undefined, orientation, axis)
    const at = take('still')
    for (let i = 0; i <= 900; i++) {
      const t = path.approval * i / 900
      const p = path.pose(t)
      aim(camera, at(t / clock.duration), orientation)
      for (const z of [0, visorZ(p, 22)]) {
        assert.ok(inFrame(camera, p.x, p.y, z).every(n => n > 0 && n < 1))
      }
    }
    for (const move of ['still', 'push', 'arc', 'handheld']) {
      aim(camera, take(move)(1), orientation)
      for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1])
        assert.ok(inFrame(camera, x, y).every(n => n > 0.02 && n < 0.98))
    }
  }
})

test('Artwork fits the marks on both tray axes and a photo push is opt-in', () => {
  const { path, clock } = plan(pattern(firstDrawing))
  const story = { subject: { body: [450, 320, 890, 600], key: [520, 350, 650, 500] } }
  const camera = new PerspectiveCamera()
  const box = path.bounds()
  for (const orientation of ['portrait', 'landscape']) for (const axis of ['across', 'along']) {
    const film = markers => framing(path, clock, 'story', 'right', 'still', 45, 'pivot', { ...story, markers }, orientation, axis)
    const take = film()
    assert.deepEqual(take(0.99), take(1))
    aim(camera, take(1), orientation)
    let extent = 0
    for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) {
      const p = new Vector3(left + x, -top - y, 0).project(camera)
      extent = Math.max(extent, Math.abs(p.x), Math.abs(p.y))
    }
    assert.ok(extent > 0.85 && extent < 0.95)
    const directed = film(take.generated.map(m => m.name === 'Reveal' ? { ...m, move: 'push' } : m))
    assert.ok(directed(1).distance < take(1).distance)
  }
})

function directed(inserts, { seconds = 60, orientation = 'portrait' } = {}) {
  const motion = gestures(pattern({ ...firstDrawing, pattern: 'paris' }))
  const clock = timeline(motion, false, true, 1, schedule(motion.samples, 'sleeve', pourHeight))
  const path = pivotPath(motion.samples, clock, { head: 'sleeve', scout: true, elbow: 'right', clearance: 14 })
  const film = markers => framing(path, clock, 'story', 'right', 'still', seconds, 'pivot', { markers }, orientation)
  const auto = film()
  const score = { duration: clock.duration, firstContact: clock.firstContact, samples: motion.samples }
  const edits = inserts.map(edit => ({
    phase: 'drawing', angle: 'Artwork', motion: 'still', zoom: 100, light: 'keep', speed: 'natural', blend: '0',
    ...edit, seconds: edit.seconds * clock.duration / seconds,
  }))
  return { auto, take: film(directShots(score, auto.shots, edits)), box: path.bounds(), seconds }
}

test('a directed push or arc plays out over its own shot and keeps the drawing in the frame', () => {
  const camera = new PerspectiveCamera()
  for (const orientation of ['portrait', 'landscape']) for (const seconds of [6, 2.5])
    for (const motion of ['push', 'arc']) {
      const { take, box, seconds: film } = directed([{ at: 40, seconds, motion }], { orientation })
      const shot = take.shots.find(s => s.move === motion)
      const share = Math.min(1, (shot.end - shot.start) * film / 5)
      const from = take(shot.start), to = take(shot.end - 1e-6)
      if (motion === 'push') assert.ok(Math.abs(1 - to.distance / from.distance - 0.16 * share) < 0.01)
      else assert.ok(Math.abs(to.orbit - from.orbit - 16 * share) < 0.6)
      for (let i = 0; i <= 60; i++) {
        aim(camera, take(shot.start + (shot.end - 1e-6 - shot.start) * i / 60), orientation)
        for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1])
          assert.ok(inFrame(camera, x, y).every(n => n > 0.02 && n < 0.98))
      }
    }
})

test('the Story camera resumes after a directed insert instead of locking off', () => {
  // Land the insert early in the longest view of the whole drawing.
  const art = directed([]).auto.shots.filter(s => s.name === 'Artwork').sort((a, b) => b.end - b.start - a.end + a.start)[0]
  const filmTime = art.start + (art.end - art.start) * 0.1
  for (const blend of ['0', '0.8']) {
    const { auto, take, seconds } = directed([{ filmTime, seconds: 3, angle: 'Detail', blend }])
    const index = take.shots.findIndex(s => s.name === 'Detail' && s.move)
    const resumed = take.shots[index + 1]
    assert.equal(resumed.name, 'Artwork')
    const glided = resumed.start + 0.81 / seconds
    assert.ok(resumed.end > glided)
    for (let i = 0; i < 20; i++) {
      const p = glided + (resumed.end - 1e-6 - glided) * i / 20
      const view = take(p), expected = auto(p)
      for (const key of Object.keys(view)) assert.ok(Math.abs(view[key] - expected[key]) < 1e-9)
    }
    const jump = Math.abs(take(resumed.start).distance - take(resumed.start - 1e-6).distance)
    assert.ok(blend === '0' ? jump > 5 : jump < 0.1)
  }
})

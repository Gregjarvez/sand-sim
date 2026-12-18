import test from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three'
import { aim, inFrame } from '../src/camera/camera.ts'
import { dock, schedule } from '../src/tools/changer.ts'
import { wheelOffset } from '../src/tools/dispenser.ts'
import { scoutPerformance } from '../src/robot/scout.ts'
import { threeTools } from './fixtures/three-tools.ts'
import { framing } from '../src/camera/framing.ts'
import { gestures } from '../src/tools/gesture.ts'
import { pivotPath, pourHeight } from '../src/robot/pivot.ts'
import { timeline } from '../src/tools/prelude.ts'
import { attentionMap, direct, readStory } from '../src/story/story.ts'
import { storyRhythm } from '../src/story/rhythm.ts'
import { sandChange } from '../src/story/sandChange.ts'
import { storyTime } from '../src/story/storyTime.ts'

test('The three-tool study keeps its work inserts without Mica and holds wide through subsequent swaps', () => {
  const motion = gestures(threeTools())
  const rack = schedule(motion.samples, 'wheel', pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const path = pivotPath(motion.samples, clock, { head: 'wheel', elbow: 'right', clearance: 14 })
  const take = framing(path, clock, 'story', 'right', 'still', clock.duration)
  // The suction pass is too brief to read up close.
  assert.deepEqual(take.shots.flatMap(s => s.insert ?? []), ['Tool lock', 'Deposit', 'Fine line'])
  assert.equal(take.shots.at(-1).name, 'Reveal')
  const camera = new PerspectiveCamera()
  for (const event of rack.exchanges.filter(e => e.from && e.to)) {
    for (const stop of event.stops) {
      const at = (clock.firstContact + stop.t) / clock.duration
      const view = take(at), prev = take(at - 1e-6)
      // Only a close-up of the work may cut in, as the tool lowers onto it.
      const opens = take.shots.some(s => s.name === 'Detail' && Math.abs(s.start - at) < 1e-9)
      assert.ok(opens ? stop.phase === 'Lower' : Math.abs(view.distance - prev.distance) < 0.01)
      aim(camera, view)
      assert.ok(inFrame(camera, stop.x + stop.nozzle * wheelOffset, stop.y, stop.z).every(c => c > 0 && c < 1))
    }
  }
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

test('Mica corrects the approach in air and stays in frame as the petals accelerate', async () => {
  const { pattern, firstDrawing } = await import('../src/drawing/patterns.ts')
  const { aim, visorInFrame } = await import('../src/camera/camera.ts')
  const { PerspectiveCamera } = await import('three')
  const motion = gestures(pattern(firstDrawing))
  const rack = schedule(motion.samples, 'sleeve', pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const options = { elbow: 'right', clearance: 14 }
  const plain = pivotPath(motion.samples, clock, options)
  const path = pivotPath(motion.samples, clock, { ...options, scout: true })
  const take = framing(path, clock, 'story', 'right', 'still', clock.duration)
  const rhythm = storyRhythm(sandChange(motion.samples, clock, false), path, clock, take.shots)
  const edit = storyTime(take.generated, clock.duration, true, rhythm.pace)
  assert.deepEqual(readStory({ markers: take.generated }).markers, take.generated)
  assert.equal(edit.holds, false)
  assert.ok(Math.abs(edit.seconds - 22.45) < 0.2)
  const screen = t => edit.screenAt(t / clock.duration)
  assert.ok(screen(10) - screen(8) < screen(5) - screen(3))
  assert.ok(!direct(plain, clock, clock.duration, true).some(m => m.acting))
  const hover = rack.exchanges[0].end - 0.26
  const tip = path.spindle(hover)
  const aligned = plain.spindle(hover)
  assert.ok(tip.z > 0 && Math.hypot(tip.x - aligned.x, tip.y - aligned.y) > 20)
  for (const sample of motion.samples) {
    const time = sample.t + clock.firstContact
    assert.deepEqual(path.spindle(time), plain.spindle(time))
  }
  assert.ok(path.approval > path.lifted && path.approval < path.parked)
  const performance = scoutPerformance(path, clock)
  const camera = new PerspectiveCamera()
  for (const shot of take.shots.filter(s => s.name === 'Mica')) {
    for (let i = 0; i < 30; i++) {
      const t = shot.start + (shot.end - shot.start) * i / 30
      aim(camera, take(t))
      const p = path.pose(t * clock.duration)
      p.scout = rhythm.pose(performance.at(t * clock.duration), t * clock.duration, shot)
      const face = visorInFrame(camera, p, 22)
      assert.ok(face.x > face.width / 2 && face.x < 1 - face.width / 2 && face.y > 0.05 && face.y < 0.95)
      assert.ok(face.width > 0.16)
    }
  }
})

test('Mica and the hopper have separate silhouettes in automatic close-ups on both heads', async () => {
  const { pattern, firstDrawing } = await import('../src/drawing/patterns.ts')
  const { aim, inFrame, visorInFrame } = await import('../src/camera/camera.ts')
  const { hopperReach } = await import('../src/tools/dispenser.ts')
  const { hopperAt } = await import('../src/robot/hopper.ts')
  const { PerspectiveCamera } = await import('three')
  const camera = new PerspectiveCamera()
  for (const elbow of ['right', 'left']) for (const head of ['sleeve', 'wheel']) {
    const motion = gestures(pattern(firstDrawing))
    const rack = schedule(motion.samples, head, pourHeight)
    const clock = timeline(motion, false, true, 1, rack)
    const path = pivotPath(motion.samples, clock, { head, scout: true, elbow, clearance: 14 })
    const take = framing(path, clock, 'story', elbow, 'still', clock.duration)
    const scout = scoutPerformance(path, clock)
    const portraits = take.shots.filter(s => s.name === 'Mica')
    assert.equal(portraits.length, 2)
    for (const shot of portraits) {
      for (let i = 0; i < 30; i++) {
        const t = shot.start + (shot.end - shot.start) * i / 30
        const p = path.pose(t * clock.duration)
        aim(camera, take(t))
        p.scout = scout.at(t * clock.duration)
        const face = visorInFrame(camera, p)
        const { x, y } = hopperAt(p, head)
        const z = p.z - Math.min(20, p.z + p.compression) + 232
        for (let j = 0; j < 24; j++) {
          const a = j * Math.PI / 12
          const [u, v] = inFrame(camera, x + 38 * Math.cos(a), y + 38 * Math.sin(a), z)
          assert.ok(Math.hypot(face.x - u, (face.y - v) / camera.aspect) > face.width / 2)
        }
      }
    }
  }
})

test('a half-speed time-lapse covers the work up close and stays repeatable', () => {
  const motion = gestures(Array.from({ length: 90 }, (_, i) => ({
    action: 'pour', tool: 'finger', radius: 8, points: [[i % 2 ? 300 : 810, 350 + i]],
  })))
  const rack = schedule(motion.samples, 'sleeve', pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const path = pivotPath(motion.samples, clock, { head: 'sleeve', scout: true, elbow: 'right', clearance: 14 })
  const seconds = clock.duration / 2
  const cuts = direct(path, clock, seconds, true)
  assert.deepEqual(direct(path, clock, seconds, true), cuts)
  assert.deepEqual(readStory({ markers: cuts }).markers, cuts)
  let close = 0
  for (const [i, m] of cuts.entries()) {
    if (m.name !== 'Detail') continue
    const length = ((cuts[i + 1]?.start ?? 1) - m.start) * seconds
    assert.ok(length >= 1.2)
    close += length
  }
  assert.ok(close / ((path.lastContact - clock.firstContact) / clock.duration * seconds) > 0.6)
  assert.ok(cuts.some(m => m.insert === 'Mica smiles'))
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

test('a finishing insert follows the landing when only the contact timing changes', () => {
  const clock = { duration: 12, lead: 0, firstContact: 0 }
  for (const landing of [7.5, 8, 8.5]) {
    const path = {
      lifted: 11,
      spindle: t => ({
        x: 100 + Math.min(t, 7) * 95,
        y: 400,
        pressure: Number(t < landing - 0.4 || t >= landing),
      }),
    }
    const shots = direct(path, clock, 12, false)
    assert.deepEqual(shots.map(s => s.name), ['Artwork', 'Detail', 'Reveal'])
    assert.equal(shots[1].start * clock.duration, landing)
  }
})

test('rack coverage follows the film orientation and respects an edited tool cut', () => {
  // A broad drawing puts both sockets inside the tall frame, but they
  // sit above the landscape frame. The first pass is long enough to cut.
  const points = Array.from({ length: 15 }, (_, i) => [i % 2 ? 1300 : 60, 100 + 50 * i])
  const motion = gestures([
    { tool: 'finger', radius: 8, points },
    { tool: 'finger', tip: 'ball', radius: 12, points: points.slice(0, 4) },
  ])
  const rack = schedule(motion.samples, 'sleeve', pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const path = pivotPath(motion.samples, clock, { head: 'sleeve', elbow: 'right', clearance: 14, scout: false })
  const film = (orientation, story) =>
    framing(path, clock, 'story', 'right', 'still', clock.duration, 'pivot', story, orientation)
  const event = rack.exchanges.find(e => e.to?.attachment === 'ball')
  const at = event.stops.find(s => s.phase === 'Lock').t / clock.duration
  const shot = take => take.shots.find(s => s.end > at)
  const portrait = film('portrait')
  assert.equal(shot(portrait).name, 'Artwork')
  assert.ok(Math.abs(portrait(at).tilt - portrait(at - 1e-6).tilt) < 0.01)
  const camera = aim(new PerspectiveCamera(), portrait(at))
  for (const tool of [event.from.attachment, event.to.attachment]) {
    const socket = dock(tool)
    assert.ok(inFrame(camera, socket.x, socket.y).every(v => v > 0.05 && v < 0.95))
  }
  const landscape = film('landscape')
  assert.equal(shot(landscape).name, 'Tool')
  assert.equal(shot(landscape).tool, 'ball')
  // The rack cuts in straight from the close-up of the first pass.
  assert.equal(landscape.shots[landscape.shots.indexOf(shot(landscape)) - 1].name, 'Detail')
  const markers = landscape.generated.map(m => m.name === 'Tool' ? { ...m, blend: 0 } : m)
  const edited = film('portrait', { markers })
  assert.equal(shot(edited).name, 'Tool')
  assert.deepEqual(edited(at), edited(at - 0.1 / clock.duration))
  assert.ok(edited(at).distance < portrait(at).distance)
})

test('a long pass can stay on the drawing indefinitely and spaces details in screen time', () => {
  const clock = { duration: 180, firstContact: 0, lead: 0 }
  const path = { lifted: 176, spindle: t => ({ x: 500 + Math.sin(t) * 60, y: 350, pressure: 1 }) }
  const plan = (seconds, focus) => direct(path, clock, seconds, true, Array(714).fill(focus))
  assert.deepEqual(plan(180, 0).map(m => m.name), ['Artwork', 'Reveal'])
  for (const seconds of [60, 180]) {
    const shots = plan(seconds, 255)
    let last = -Infinity, count = 0
    for (const [i, shot] of shots.entries()) {
      if (shot.name !== 'Detail') continue
      assert.ok((shot.start - last) * seconds >= 20 - 1e-8)
      last = shots[i + 1].start
      assert.ok((last - shot.start) * seconds <= 3.51)
      count++
    }
    assert.ok(count >= 2)
  }
})

test('multi-tool built-in drawings intersperse nozzle Detail close-ups across natural and 30s cuts', async () => {
  const { firstDrawing, pattern } = await import('../src/drawing/patterns.ts')
  const { valley } = await import('../src/drawing/examples/valley.ts')
  for (const [strokes, head, minNatural] of [
    [pattern({ ...firstDrawing, pattern: 'river' }), 'sleeve', 3],
    [pattern({ ...firstDrawing, pattern: 'paris' }), 'sleeve', 3],
    [valley(), 'wheel', 3],
  ]) {
    const motion = gestures(strokes)
    const rack = schedule(motion.samples, head, pourHeight)
    const clock = timeline(motion, false, true, 1, rack)
    const path = pivotPath(motion.samples, clock, { head, scout: true, elbow: 'right', clearance: 14 })
    const natural = framing(path, clock, 'story', 'right', 'still', clock.duration, 'pivot', undefined, 'landscape')
    assert.ok(natural.shots.filter(s => s.name === 'Detail').length >= minNatural)
    const short = framing(path, clock, 'story', 'right', 'still', 30, 'pivot', undefined, 'portrait')
    assert.ok(short.shots.filter(s => s.name === 'Detail').length >= 1)
  }
})

test('The three-tool study follows visible sand, keeps the reveal and lets Mica react without freezing the wrist', () => {
  const motion = gestures(threeTools())
  const rack = schedule(motion.samples, 'sleeve', pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const path = pivotPath(motion.samples, clock, { head: 'sleeve', scout: true, elbow: 'right', clearance: 14 })
  const take = framing(path, clock, 'story', 'right', 'still', clock.duration)
  const original = structuredClone(motion.samples)
  const scan = sandChange(motion.samples, clock, true)
  assert.deepEqual(motion.samples, original)
  assert.ok(scan.fresh.some(v => v > 50) && scan.cleared.some(v => v > 50))
  const rhythm = storyRhythm(scan, path, clock, take.shots)
  const edit = storyTime(take.generated, clock.duration, true, rhythm.pace)
  assert.ok(!edit.holds && edit.retimed)
  assert.ok(Math.abs(edit.seconds - 26.16) < 0.35)
  const shot = label => take.shots.find(s => (s.insert ?? s.name) === label)
  const stretch = s => (edit.screenAt(s.end) - edit.screenAt(s.start)) / ((s.end - s.start) * clock.duration)
  // A tool change plays at its real pace, neither hurried nor dwelt on.
  assert.ok(Math.abs(stretch(shot('Tool')) - 1) < 0.05)
  assert.ok(stretch(shot('Fine line')) > 1)
  // The hand is never hurried while it touches the sand.
  assert.ok(stretch(shot('Deposit')) >= 1 - 1e-9)
  assert.ok(Math.abs(stretch(shot('Reveal')) - 1) < 1e-10)
  for (let i = 0; i <= 1000; i++) {
    const p = i / 1000
    assert.ok(Math.abs(edit.sourceAt(edit.screenAt(p)) - p) < 1e-10)
  }
  const face = scoutPerformance(path, clock)
  function at(s, u) {
    const t = (s.start + u * (s.end - s.start)) * clock.duration
    return rhythm.pose(Object.freeze(face.at(t)), t, s)
  }
  const look = shot('Mica looks')
  const blink = at(look, 0.46)
  assert.ok(blink.open < at(look, 0.3).open / 2)
  assert.ok(at(shot('Mica smiles'), 0.5).smile)
  assert.ok(at(shot('Mica wakes'), 0.5).viewer > 0.95)
  assert.deepEqual(at(look, 0.46), blink)
})

test('manual speed and a hold can interrupt a ramp without moving adjacent source cuts', () => {
  const pace = { rates: [1, 2, 0.5, 1, 2], approval: 3 }
  const beat = { at: 25, pause: 0.6, seconds: 4, chirp: 'none' }
  const markers = [
    { start: 0, name: 'Artwork', adaptive: true, acting: [beat] },
    { start: 0.33, name: 'Detail', adaptive: true, speed: 1 },
    { start: 0.73, name: 'Artwork', adaptive: true },
  ]
  const edit = storyTime(markers, 4, true, pace)
  assert.equal(edit.holds, true)
  const hold = edit.screenAt(0.33 * 0.25)
  assert.equal(edit.sourceAt(hold + 0.5), 0.33 * 0.25)
  assert.equal(edit.beats[0].to, edit.screenAt(0.33))
  assert.ok(Math.abs(edit.screenAt(0.73) - edit.screenAt(0.33) - 1.6) < 1e-10)
  const mute = storyTime(markers, 4, false, pace)
  assert.ok(Math.abs(edit.seconds - mute.seconds - 0.6) < 1e-10)
  assert.equal(storyTime([{ start: 0, name: 'Detail' }], 4), undefined)
  assert.equal(readStory({ markers: [{ start: 0, name: 'Detail', adaptive: 'yes' }] }).markers, undefined)
})

test('time-lapse gives short storyboard chapters their own detail shots and preserves reveals', () => {
  const event = t => ({
    start: t, end: t + 1, cleared: t, to: { attachment: 'precision' },
    from: t ? { parkedAt: t, hold: 3 } : undefined,
    stops: [{ t }, { t }, { t }],
  })
  const clock = { duration: 240, firstContact: 0, lead: 0, toolPlan: { exchanges: [event(0), event(80), event(160)] } }
  const path = { lifted: 237, spindle: t => ({ x: 650 + Math.cos(t) * 70, y: 300, nozzle: 1, flow: 1 }) }
  const shots = direct(path, clock, 20, true)
  assert.deepEqual(readStory({ markers: shots }).markers, shots)
  assert.deepEqual(shots.filter(s => s.name === 'Reveal').map(s => s.start * 240), [80, 160, 237])
  for (const start of [0, 80, 160]) {
    const i = shots.findIndex(s => s.name === 'Detail' && s.start * 240 >= start && s.start * 240 < start + 80)
    assert.ok(i >= 0)
    assert.ok(shots[i + 1].start * 240 < start + 80)
    assert.equal(shots[i].insert, 'Fine line')
    assert.ok((shots[i + 1].start - shots[i].start) * 20 / shots[i].speed >= 1.7)
  }
})

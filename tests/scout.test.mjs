import assert from 'node:assert/strict'
import test from 'node:test'
import { perform, reactions, scoutAt } from '../src/lightbox/scout.ts'

test('Scout wakes, blinks, perks up at tool clicks and bounces twice after the last mark', () => {
  const at = t => scoutAt(t, 12, [2, 6], 3)
  assert.ok(at(0).open < at(0.4).open)
  assert.ok(at(0.71).open < at(0.4).open)
  const focused = at(4)
  for (const click of [5, 9]) {
    assert.ok(at(click).ears < focused.ears)
    assert.ok(at(click).open > focused.open)
  }
  assert.equal(at(11.99).smile, false)
  assert.equal(at(12.18).smile, true)
  assert.ok(at(12.18).lift > at(12.32).lift)
  assert.ok(at(12.46).lift > at(12.32).lift)
  assert.equal(at(14).smile, false)
  assert.deepEqual(at(4), focused)
})

test('directed reactions use shot-local time and return to the same automatic pose', () => {
  const base = scoutAt(7, 20, [], 0)
  for (const reaction of Object.keys(reactions)) {
    const at = time => perform(base, reaction, time, 0.5)
    assert.deepEqual(at(0), base)
    assert.deepEqual(at(0.5), base)
    const frame = at(0.13)
    if (reaction === 'auto') assert.deepEqual(frame, base)
    else assert.notDeepEqual(frame, base)
    assert.deepEqual(at(0.13), frame)
  }
  assert.equal(perform(base, 'celebrate', 0.24, 3).smile, true)
  assert.deepEqual(perform(base, 'celebrate', 2, 3), base)
  assert.ok(perform(base, 'blink', 0.54, 2).open < 0.15)
})

test('Mica can scan, lean and twitch on a held frame without modifying the automatic pose', async () => {
  const { act, validBeats } = await import('../src/lightbox/acting.ts')
  const beat = { at: 35, pause: 1, seconds: 1, reaction: 'focus', gaze: 'scan', gesture: 'inspect', ears: 'uneven', chirp: 'curious' }
  assert.ok(validBeats([beat]))
  assert.ok(!validBeats([beat, beat]))
  assert.ok(!validBeats([{ ...beat, pause: 20 }]))
  assert.ok(!validBeats([{ ...beat, gaze: 'invalid' }]))
  const base = Object.freeze(scoutAt(4, 12, [], 0))
  const at = elapsed => act(base, { beat, elapsed, seconds: 1 })
  assert.ok(at(0.25).gaze < 0 && at(0.75).gaze > 0)
  assert.ok(at(0.5).sway > 0 && at(0.5).pitch < 0)
  assert.ok(at(0.5).asymmetry > 0)
  assert.deepEqual(at(1), base)
  assert.deepEqual(at(0.25), at(0.25))
})

test('Mica spots the next stroke before moving, follows it and checks the line on lift', () => {
  const spindle = t => ({
    x: 300 * Math.max(0, t - 2), y: 0, z: t > 3 ? 45 : 0, nozzle: 0,
  })
  const at = (t, orbit = 0) => scoutAt(t, 5, [], 0, { spindle, duration: 7, orbit })
  const waiting = at(1.5)
  const ready = at(1.85)
  const drawing = at(2.5)
  assert.ok(ready.gaze > 6 && ready.sway < 2)
  assert.ok(drawing.sway > 4 && drawing.sway < 8 && drawing.asymmetry > 0)
  assert.ok(waiting.pitch < drawing.pitch && waiting.open < drawing.open)
  assert.ok(at(3.12).gaze < 0 && at(3.12).lift === drawing.lift)
  assert.deepEqual(at(2.5, 180), drawing)
  assert.ok(drawing.yaw > 0 && drawing.yaw < 0.55 && drawing.pitch < 0 && drawing.viewer === 0)
  assert.ok(at(6.6).gaze < 0 && at(6.6).down > 5)
  assert.deepEqual(at(2.5), drawing)
})

test('Mica banks into opposite curves and eases out of directed gestures', async () => {
  const { act } = await import('../src/lightbox/acting.ts')
  const turn = sign => scoutAt(3, 6, [], 0, {
    spindle: t => ({ x: 300 * Math.min(3, t), y: sign * 300 * Math.max(0, t - 3), z: 0, nozzle: 0 }),
    duration: 8, orbit: 0,
  })
  const base = turn(1)
  assert.ok(base.tilt > turn(-1).tilt + 0.2)
  const beat = { reaction: 'auto', gesture: 'inspect', gaze: 'auto', ears: 'uneven' }
  const end = act(base, { beat, elapsed: 0.999, seconds: 1 })
  for (const key of ['pitch', 'sway', 'asymmetry']) assert.ok(Math.abs(end[key] - base[key]) < 0.001)
  const directed = perform(base, 'focus', 0.5, 1)
  assert.equal(directed.sway, 0)
  assert.equal(directed.gaze, 0)
})

test('Mica turns independently of camera cuts, checks the hopper and can make directed eye contact', async () => {
  const { planGlances } = await import('../src/lightbox/scout.ts')
  const { visorRotation } = await import('../src/lightbox/camera.ts')
  const { act } = await import('../src/lightbox/acting.ts')
  const { Quaternion, Vector3 } = await import('three')
  const samples = Array.from({ length: 41 }, (_, i) => ({
    t: i, x: 800 - i * 10, start: true, y: 100, attachment: i < 6 ? 'stylus' : 'rake',
  }))
  const looks = planGlances(samples, 1, false)
  assert.deepEqual(looks, planGlances(samples, 1, false))
  assert.ok(looks.length >= 3 && looks[0].kind === 'supply')
  assert.equal(looks[0].side, -1)
  assert.equal(planGlances(samples, 1, true)[0].side, 1)
  const spindle = t => ({ x: t * 260, y: 0, z: 0, nozzle: 0 })
  const at = t => scoutAt(t, 42, [], 1, { spindle, duration: 44, looks })
  const start = looks[0].time
  assert.ok(at(start).yaw > 0)
  assert.ok(at(start + 0.13).gaze < 0 && at(start + 0.13).yaw > 0)
  const check = at(start + 0.55)
  assert.ok(check.yaw < -1 && at(start + 1.4).yaw > 0)
  const lens = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1.2)
  assert.deepEqual(visorRotation(new Quaternion(), check, lens), visorRotation(new Quaternion(), check, new Quaternion()))
  const beat = { reaction: 'auto', gesture: 'auto', gaze: 'camera', ears: 'auto' }
  const directed = act(check, { beat, elapsed: 0.5, seconds: 1 })
  const front = new Vector3(0, 0, 1)
  assert.ok(front.clone().applyQuaternion(visorRotation(new Quaternion(), directed, lens))
    .distanceTo(front.applyQuaternion(lens)) < 1e-6)
})

test('eyes and neck anticipate long travel and use the short arc across the back', async () => {
  const { planTravel } = await import('../src/lightbox/scout.ts')
  const samples = [
    { x: 600, y: 880, t: 2 },
    { x: 650, y: 480, t: 2.5, start: true },
    { x: 655, y: 490, t: 3, start: true },
    { x: 605, y: 90, t: 3.5, start: true },
  ]
  const reaches = planTravel(samples, 0)
  assert.equal(reaches.length, 2)
  const spindle = () => ({ x: 600, y: 880, z: 0, nozzle: 0 })
  const at = t => scoutAt(t, 12, [], 0, { spindle, duration: 14, reaches })
  assert.ok(at(1.38).down < at(1.2).down)
  assert.ok(at(1.38).yaw === 0)
  const ready = at(1.95)
  assert.ok(ready.yaw > 2.9 && ready.pitch > 0 && ready.forward < -10)
  assert.ok(ready.sway > 0 && at(2.99).sway < 0)
  for (let i = 0; i <= 30; i++) assert.ok(Math.cos(at(2 + i / 30).yaw) < -0.97)
  assert.ok(at(4).pitch < 0 && at(4).down > 4)
  assert.deepEqual(at(1.95), ready)
})

test('the telescoping mount absorbs repeated nozzle hops without changing the tool path', async () => {
  const { pivotPath, visorZ } = await import('../src/lightbox/pivot.ts')
  const samples = Array.from({ length: 25 }, (_, i) => ({
    x: 500 + 10 * i, y: 400, t: i / 4, start: true, action: 'pour',
    r: 5, touch: 1, heading: 0, attachment: 'precision', tip: 'stylus',
  }))
  const clock = { firstContact: 0, duration: 8, lead: 0 }
  const path = pivotPath(samples, clock, { elbow: 'right', clearance: 14, scout: true })
  const plain = pivotPath(samples, clock)
  const head = [], tool = []
  for (let i = 30; i < 150; i++) {
    const t = i / 30
    const p = path.pose(t)
    head.push(visorZ(p))
    tool.push(p.z)
    assert.deepEqual(path.spindle(t), plain.spindle(t))
  }
  assert.ok(Math.max(...tool) - Math.min(...tool) > 30)
  assert.ok(Math.max(...head) - Math.min(...head) < 0.01)
  assert.equal(visorZ(path.pose(1)), head[0])
})

test('a rack swap gets a single look through release and lock, including the refill detour', async () => {
  const { planTravel } = await import('../src/lightbox/scout.ts')
  const { threeTools } = await import('./fixtures/three-tools.ts')
  const { gestures } = await import('../src/lightbox/gesture.ts')
  const { schedule } = await import('../src/lightbox/changer.ts')
  const { pourHeight } = await import('../src/lightbox/pivot.ts')
  const { samples } = gestures(threeTools())
  const tools = schedule(samples, 'sleeve', pourHeight)
  const reaches = planTravel(samples, 0, tools)
  for (const event of tools.exchanges.filter(e => e.from && e.to)) {
    const looks = reaches.filter(r => r.start >= event.start && r.start < event.end)
    assert.equal(looks.length, 1)
    const release = event.stops.find(s => s.phase === 'Release')
    const lock = event.stops.find(s => s.phase === 'Lock')
    assert.ok(looks[0].start < release.t && looks[0].end === lock.t)
    const drawing = { spindle: () => ({ x: 0, y: 0, z: 90, nozzle: 0 }), duration: tools.end, reaches }
    const at = t => scoutAt(t, tools.end, tools.clicks, 0, drawing)
    assert.ok(Math.abs(at(release.t).yaw - at(lock.t - 0.2).yaw) < 0.01)
    assert.ok(Math.abs(at(release.t).sway) <= 5)
  }
})

test('repeated reversals leave room for small glances and do not retrigger a swivel each time', async () => {
  const { planTravel, planGlances } = await import('../src/lightbox/scout.ts')
  const samples = Array.from({ length: 90 }, (_, i) => ({
    t: i, x: i % 2 ? 300 : 810, y: 350 + i, start: true, attachment: 'precision',
  }))
  const looks = planGlances(samples, 0, false)
  const reaches = planTravel(samples, 0, undefined, looks)
  assert.deepEqual(reaches, planTravel(samples, 0, undefined, looks))
  assert.ok(reaches.length >= 3 && reaches.length < samples.length / 3)
  assert.ok(looks.some(g => g.kind === 'wonder'))
  for (const g of looks) {
    assert.ok(reaches.every(r => r.start - 0.74 > g.time + 1.35 || r.end + 0.42 < g.time))
  }
})

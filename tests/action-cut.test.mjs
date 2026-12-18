import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera } from 'three'
import { actionCut } from '../src/story/actionCut.ts'
import { aim, inFrame, visorInFrame } from '../src/camera/camera.ts'
import { schedule } from '../src/tools/changer.ts'
import { appendScene } from '../src/story/composition.ts'
import { crescent } from '../src/drawing/examples/crescent.ts'
import { threeTools } from './fixtures/three-tools.ts'
import { wheelOffset } from '../src/tools/dispenser.ts'
import { framing } from '../src/camera/framing.ts'
import { fallTime, gestures } from '../src/tools/gesture.ts'
import { bloom } from '../src/drawing/patterns.ts'
import { defaults, hinges, pivotPath, pourHeight } from '../src/robot/pivot.ts'
import { timeline } from '../src/tools/prelude.ts'
import { flight } from '../src/tools/quill.ts'
import { scoutPerformance } from '../src/robot/scout.ts'
import { readStory } from '../src/story/story.ts'
import { valley } from '../src/drawing/examples/valley.ts'
import { glide, workView } from '../src/camera/workCamera.ts'
import { automaticStory, directShots } from '../src/ai/direction.ts'

function scene(draw, head) {
  const motion = gestures(draw())
  const rack = schedule(motion.samples, head, pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const path = pivotPath(motion.samples, clock, { ...defaults, head, scout: true })
  const film = (orientation, story, axis) =>
    framing(path, clock, 'story', 'right', 'still', clock.duration, 'pivot', story, orientation, axis)
  return { clock, path, film }
}

test('the crescent is one unbroken pour with no tool trip or camera cut across the arc', () => {
  for (const head of ['sleeve', 'wheel']) {
    const { clock, path, film } = scene(crescent, head)
    assert.ok(path.samples.every(s => s.attachment === 'precision' && s.action === 'pour'))
    assert.equal(clock.toolPlan.exchanges.length, 2)
    const moon = path.samples.slice(0, path.samples.findIndex((s, i) => i && s.start))
    assert.ok(moon.every(s => s.grip === 'stream'))
    const first = moon.find(s => s.touch > 0), last = moon.findLast(s => s.touch > 0)
    assert.ok(last.heading - first.heading < -Math.PI)
    assert.ok(moon.every(s => Math.hypot(s.x - 666, s.y - 420) > s.r + 100))
    for (const orientation of ['portrait', 'landscape']) {
      const take = film(orientation)
      const shot = take.shots.find(s => s.start * clock.duration <= clock.firstContact + first.t &&
        s.end * clock.duration >= clock.firstContact + last.t)
      assert.ok(shot && shot.name === 'Detail')
    }
  }
})

test('Crescent preserves both five-point outlines from the original three-tool drawing', () => {
  const stars = crescent().slice(1)
  assert.deepEqual(stars.map(s => s.points), threeTools().slice(-2).map(s => s.points))
  assert.ok(stars[1].radius < stars[0].radius)
})

test('The three-tool study cuts on the lock, stream and fine nozzle with room for Mica', () => {
  const { clock, film, path } = scene(threeTools, 'sleeve')
  const take = film('landscape')
  const inserts = take.shots.filter(s => s.insert)
  // The suction pass is too brief to read up close.
  assert.deepEqual(inserts.map(s => s.insert), [
    'Mica wakes', 'Tool lock', 'Deposit', 'Mica looks', 'Fine line', 'Mica smiles',
  ])
  const [, lock, deposit, , line, smile] = inserts
  const click = clock.toolPlan.exchanges[0].stops.find(s => s.phase === 'Lock').t / clock.duration
  assert.ok(lock.start < click && lock.end > click)
  assert.ok(take(deposit.start).tilt <= 25 && take(line.start).tilt <= 32)
  assert.equal(line.end, smile.start)
  const happy = path.approval + 0.46
  assert.ok(happy > smile.start * clock.duration && happy < smile.end * clock.duration)
  assert.ok(scoutPerformance(path, clock).at(happy).smile)
  assert.ok((1 - smile.end) * clock.duration >= 2)
  const saved = readStory(JSON.parse(JSON.stringify({ markers: take.generated })))
  assert.ok(saved.markers)
  const restored = film('landscape', saved)
  for (const s of inserts.reverse()) {
    const t = (s.start + s.end) / 2
    assert.deepEqual(restored(t), take(t))
  }
  assert.equal(readStory({ markers: [{ start: 0, name: 'Detail', insert: 'Mica wakes' }] }).markers, undefined)
})

test('at 60 fps, portraits keep both eyes in frame and close-ups glide with the outlet and falling grains', () => {
  const camera = new PerspectiveCamera()
  for (const draw of [crescent, threeTools, bloom, valley]) for (const head of ['sleeve', 'wheel']) {
    const { film, clock, path } = scene(draw, head)
    const scout = scoutPerformance(path, clock)
    const wheel = head === 'wheel'
    const outlet = p => p.x + (wheel ? p.nozzle * wheelOffset : 0)
    for (const orientation of ['portrait', 'landscape']) for (const axis of ['along', 'across']) {
      const take = film(orientation, undefined, axis)
      for (const shot of take.shots) {
        if (!shot.insert) continue
        const view = take(shot.start)
        let worked = 0, seen = 0, previous
        for (let frame = 0; frame < (shot.end - shot.start) * clock.duration * 60; frame++) {
          const progress = shot.start + frame / (60 * clock.duration)
          if (progress >= shot.end) break
          const t = progress * clock.duration, p = path.spindle(t)
          const last = path.spindle(t - (wheel ? fallTime : flight))
          const active = !!p.flow || (!p.nozzle && !!p.pressure && p.z <= 0.03)
          const current = take(progress)
          aim(camera, current, orientation)
          if (shot.name === 'Mica') {
            assert.ok(!active && !last.flow)
            const face = visorInFrame(camera, { ...path.pose(t), scout: scout.at(t) })
            assert.ok(face.width > 0.16 && face.eyes.every(v => v > 0.06 && v < 0.94))
            assert.ok(face.x - face.width * 0.6 > 0.05 && face.x + face.width * 0.6 < 0.95)
            assert.ok(face.y - face.width * camera.aspect * 0.58 > 0.05)
          } else {
            // One height, angle and lens, and a pan no faster than a glide.
            for (const key of ['distance', 'tilt', 'orbit', 'lens', 'z', 'stop']) assert.equal(current[key], view[key])
            if (previous) assert.ok(Math.hypot(current.x - previous.x, current.y - previous.y) * 60 <= glide + 1e-6)
            previous = current
            const inside = (p, z) => inFrame(camera, outlet(p), p.y, z)?.every(v => v > 0 && v < 1)
            if (shot.insert === 'Tool lock') assert.ok(inside(p, p.z))
            if (active) {
              worked++
              if (inside(p, p.z) && (!last.flow || inside(last, 0))) seen++
            }
          }
        }
        if (shot.name === 'Detail') {
          assert.ok(worked && !shot.acting)
          // A fine nozzle stays in the close-up. A broad sweep passes through it.
          const broad = shot.insert === 'Deposit' || shot.insert === 'Cleanup'
          assert.ok(seen / worked >= (broad ? 0.3 : 0.7), `${shot.insert} shows the work ${seen} of ${worked} frames`)
        }
      }
    }
  }
})

test('a scene hold keeps the whole drawing between tool passes', () => {
  const { clock, film } = scene(() => appendScene(threeTools(), bloom()), 'sleeve')
  const take = film('landscape')
  const change = clock.toolPlan.exchanges.find(e => e.from?.parkedAt !== undefined)
  const parked = clock.firstContact + change.from.parkedAt
  const hold = take.shots.find(s => s.end * clock.duration > parked)
  assert.equal(hold.name, 'Reveal')
  assert.ok(hold.end * clock.duration >= parked + change.from.hold - 1e-6)
})

test('automatic generation keeps performance and lighting while explicit Studio edits can replace angles', () => {
  const { film, clock } = scene(threeTools, 'sleeve')
  const take = film('portrait')
  const edit = { angle: 'Side', at: 0, seconds: 2, motion: 'arc', speed: 'slow', zoom: 150, light: 'keep' }
  const answer = automaticStory({
    changes: [{ control: 'view-lens', value: '75' }, { control: 'camera', value: 'flat' },
      { control: 'move', value: 'push' }, { control: 'light-hue', value: '70' }],
    shots: [edit, { ...edit, pip: 'curious' }],
  }, true)
  assert.deepEqual(answer.changes, [{ control: 'light-hue', value: '70' }, { control: 'camera', value: 'story' }])
  assert.deepEqual(answer.shots.map(s => s.angle), ['Keep'])
  const score = clock.score('river')
  const kept = directShots(score, take.shots, answer.shots)
  assert.deepEqual(kept, take.generated.map((m, i) => i ? m : { ...m, pip: 'curious' }))
  const deposit = take.shots.find(s => s.insert === 'Deposit')
  const markers = directShots(score, take.shots, [{ ...edit, filmTime: deposit.start }])
  const side = markers.find(m => m.name === 'Side')
  assert.ok(side && !side.insert && readStory({ markers }).markers)
})

test('pulsed nozzle work is covered up close on either side of a long dry pause, not across it', () => {
  const exchanges = [
    { end: 0, stops: [], to: { attachment: 'micro' } },
    { start: 36, end: 40, from: { parkedAt: 37 }, to: { attachment: 'precision' } },
  ]
  const base = [{ start: 0, name: 'Artwork' }, { start: 0.74, name: 'Reveal' }, { start: 0.8, name: 'Artwork' }]
  const clock = { firstContact: 0, duration: 50, toolPlan: { exchanges } }
  const spindle = t => ({ x: t * 20, y: 450, nozzle: 1, flow: (t < 12 || (t > 24 && t < 36)) && t % 0.5 < 0.14 })
  const path = { spindle, lastContact: 46 }
  const cut = actionCut(base, path, clock, 1, () => 0, 0)
  const details = cut.filter(s => s.insert === 'Fine line')
  assert.ok(details[0].start * 50 < 1 && details.at(-1).start * 50 > 23)
  let covered = 0
  for (const s of details) {
    const start = s.start * 50, end = cut[cut.indexOf(s) + 1].start * 50
    assert.ok(end - start >= 2)
    // The last close-up may watch the tool lift until the parked hold.
    assert.ok(end <= 12.2 || (start >= 23.8 && end <= 37))
    covered += end - start
  }
  assert.ok(covered > 0.75 * 24)
  assert.ok(cut.includes(base[1]))
})

test('the elbow stays out of the centre of a low view as the nozzle turns at the far edge', () => {
  const pose = t => ({ ...hinges(Math.max(0, Math.abs(t - 0.5) * 1500 - 215), 150, 'right'),
    z: 21, flow: 1, nozzle: 1, r: 8 })
  const view = workView({ head: 'sleeve', pose, spindle: pose }, 'Fine line', 0, 1, 'landscape', 0)(0.5)
  const camera = aim(new PerspectiveCamera(), view, 'landscape')
  const p = pose(0.5)
  const elbow = inFrame(camera, p.ex, p.ey, 180)
  assert.ok(!elbow || Math.abs(elbow[0] - 0.5) > 0.25)
  assert.ok(inFrame(camera, p.x, p.y, p.z).every(v => v > 0 && v < 1))
  assert.ok(view.distance < 50)
})

test('a linked film can cut to short bursts on an orbit without lingering on the closed nozzle', () => {
  const exchanges = [
    { end: 0, stops: [], to: { attachment: 'diffuser' } },
    { start: 24, end: 28, from: { parkedAt: 25 }, to: { attachment: 'precision' } },
  ]
  const base = [{ start: 0, name: 'Artwork' }, { start: 0.625, name: 'Reveal' }, { start: 0.7, name: 'Artwork' }]
  const clock = { firstContact: 0, duration: 40, toolPlan: { exchanges } }
  const spindle = t => ({ x: 600 + 180 * Math.cos(3 * t), y: 400, nozzle: 1, flow: t < 24 && t % 2 < 0.32 })
  const cut = actionCut(base, { spindle, lastContact: 39 }, clock, 1, () => 0, 0)
  const close = cut.filter(s => s.insert === 'Deposit')
  assert.ok(close.length >= 3)
  for (const s of close) {
    const end = cut[cut.indexOf(s) + 1].start
    assert.ok(spindle((s.start + end) * 20).flow)
    assert.ok(end <= base[1].start)
  }
  assert.ok(cut.includes(base[1]))
})

test('a long drawing stays close to the work and comes back to the whole picture', () => {
  const { clock, path } = scene(valley, 'wheel')
  // The time each tool spends on the glass between changes.
  const { exchanges } = clock.toolPlan
  const passes = exchanges.flatMap((e, i) => e.to ? [[clock.firstContact + e.end,
    exchanges[i + 1] ? clock.firstContact + exchanges[i + 1].start : path.lastContact]] : [])
  for (const speed of [1, 2]) {
    const seconds = clock.duration / speed
    const take = framing(path, clock, 'story', 'right', 'still', seconds, 'pivot', undefined, 'landscape')
    const size = v => v.distance / v.lens
    const whole = size(take(1))
    const overlap = (a, b) => passes.reduce((sum, [c, d]) => sum + Math.max(0, Math.min(b, d) - Math.max(a, c)), 0)
    const first = clock.firstContact / clock.duration, last = path.lastContact / clock.duration
    let close = 0, seen = first
    const widths = [], gaps = []
    for (const shot of take.shots) {
      if (shot.end <= first || shot.start >= last) continue
      const length = (shot.end - shot.start) * seconds
      if (shot.name === 'Detail') {
        assert.ok(length >= 1.2)
        close += overlap(shot.start * clock.duration, shot.end * clock.duration)
        widths.push(size(take((shot.start + shot.end) / 2)) / whole)
      } else if ((shot.name === 'Artwork' || shot.name === 'Reveal') && length >= 2.4) {
        gaps.push((shot.start - seen) * seconds)
        seen = shot.end
      }
    }
    gaps.push((last - seen) * seconds)
    widths.sort((a, b) => a - b)
    // Most of the work is seen up close, a close-up is a third of the
    // whole view, and the drawing comes back at least every half minute.
    assert.ok(close / passes.reduce((sum, [a, b]) => sum + b - a, 0) > 0.6)
    assert.ok(widths[widths.length >> 1] < 0.4)
    assert.ok(Math.max(...gaps) < 30)
  }
})

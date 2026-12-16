import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera } from 'three'
import { aim, inFrame, visorInFrame } from '../src/lightbox/camera.ts'
import { schedule } from '../src/lightbox/changer.ts'
import { appendScene } from '../src/lightbox/composition.ts'
import { crescent } from '../src/lightbox/crescent.ts'
import { wheelOffset } from '../src/lightbox/dispenser.ts'
import { framing } from '../src/lightbox/framing.ts'
import { fallTime, gestures } from '../src/lightbox/gesture.ts'
import { bloom } from '../src/lightbox/patterns.ts'
import { defaults, pivotPath, pourHeight } from '../src/lightbox/pivot.ts'
import { timeline } from '../src/lightbox/prelude.ts'
import { flight } from '../src/lightbox/quill.ts'
import { scoutPerformance } from '../src/lightbox/scout.ts'
import { readStory } from '../src/lightbox/story.ts'
import { valley } from '../src/lightbox/valley.ts'
import { automaticStory, directShots } from '../src/studio/direction.ts'

function scene(draw, head) {
  const motion = gestures(draw())
  const rack = schedule(motion.samples, head, pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const path = pivotPath(motion.samples, clock, { ...defaults, head, scout: true })
  const film = (orientation, story, axis) =>
    framing(path, clock, 'story', 'right', 'still', clock.duration, 'pivot', story, orientation, axis)
  return { clock, path, film }
}

test('Crescent cuts on the lock, stream, suction and fine nozzle with room for Mica', () => {
  const { clock, film, path } = scene(crescent, 'sleeve')
  const take = film('landscape')
  const inserts = take.shots.filter(s => s.insert)
  assert.deepEqual(inserts.map(s => s.insert), [
    'Mica wakes', 'Tool lock', 'Deposit', 'Mica looks', 'Cleanup', 'Fine line', 'Mica smiles',
  ])
  const [, lock, deposit, , cleanup, line, smile] = inserts
  const click = clock.toolPlan.exchanges[0].stops.find(s => s.phase === 'Lock').t / clock.duration
  assert.ok(lock.start < click && lock.end > click)
  assert.ok(take(deposit.start).tilt <= 25 && take(line.start).tilt <= 32)
  assert.ok(take(cleanup.start).tilt >= 40)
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

test('at 60 fps, portraits keep both eyes in frame and work shots protect the outlet and falling grains', () => {
  const camera = new PerspectiveCamera()
  for (const draw of [crescent, bloom, valley]) for (const head of ['sleeve', 'wheel']) {
    const { film, clock, path } = scene(draw, head)
    const scout = scoutPerformance(path, clock)
    const wheel = head === 'wheel'
    const outlet = p => p.x + (wheel ? p.nozzle * wheelOffset : 0)
    for (const orientation of ['portrait', 'landscape']) for (const axis of ['along', 'across']) {
      const take = film(orientation, undefined, axis)
      for (const shot of take.shots) {
        if (!shot.insert) continue
        const view = take(shot.start)
        let worked = false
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
            assert.deepEqual(current, view)
            const inside = (p, z) => inFrame(camera, outlet(p), p.y, z)?.every(v => v > 0 && v < 1)
            assert.ok(inside(p, p.z))
            if (last.flow) assert.ok(inside(last, 0))
            worked ||= active
          }
        }
        if (shot.name === 'Detail') assert.ok(worked && !shot.acting)
      }
    }
  }
})

test('a scene hold keeps the whole drawing between tool passes', () => {
  const { clock, film } = scene(() => appendScene(crescent(), bloom()), 'sleeve')
  const take = film('landscape')
  const change = clock.toolPlan.exchanges.find(e => e.from?.parkedAt !== undefined)
  const parked = clock.firstContact + change.from.parkedAt
  const hold = take.shots.find(s => s.end * clock.duration > parked)
  assert.equal(hold.name, 'Reveal')
  assert.ok(hold.end * clock.duration >= parked + change.from.hold - 1e-6)
})

test('automatic generation keeps performance and lighting while explicit Studio edits can replace angles', () => {
  const { film, clock } = scene(crescent, 'sleeve')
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

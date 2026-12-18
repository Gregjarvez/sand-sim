import test from 'node:test'
import assert from 'node:assert/strict'
import { schedule } from '../src/tools/changer.ts'
import { compose, sceneTimes } from '../src/story/composition.ts'
import { crescent } from '../src/drawing/examples/crescent.ts'
import { framing } from '../src/camera/framing.ts'
import { gestures } from '../src/tools/gesture.ts'
import { bloom } from '../src/drawing/patterns.ts'
import { performanceScenes } from '../src/drawing/examples/performance.ts'
import { defaults, pivotPath, pourHeight } from '../src/robot/pivot.ts'
import { timeline } from '../src/tools/prelude.ts'
import { revealCamera } from '../src/camera/revealCamera.ts'
import { storyRhythm } from '../src/story/rhythm.ts'
import { readScan, sandChange, scanKey } from '../src/story/sandChange.ts'
import { storyTime } from '../src/story/storyTime.ts'
import { threeTools } from './fixtures/three-tools.ts'

function rehearse(strokes, bare = true, subject) {
  const motion = gestures(strokes)
  const rack = schedule(motion.samples, 'sleeve', pourHeight)
  const clock = timeline(motion, false, true, 1, rack)
  const arm = pivotPath(motion.samples, clock, { ...defaults, head: 'sleeve', scout: true })
  const scenes = sceneTimes(strokes, motion.samples, clock.firstContact, clock.duration)
  const scan = sandChange(motion.samples, clock, bare, scenes, subject)
  return (orientation = 'landscape', markers) => {
    const take = framing(arm, clock, 'story', 'right', 'still', clock.duration, 'pivot', { markers }, orientation)
    const rhythm = storyRhythm(scan, arm, clock, take.shots)
    const time = storyTime(take.shots, clock.duration, true, rhythm.pace)
    const camera = revealCamera(take, arm, clock, rhythm, orientation)
    return { take, time, camera, reveals: rhythm.reveals, scenes, clock, samples: motion.samples, scan }
  }
}

test('the three-tool crescent opens onto the whole silhouette, then the stars get the real fine nozzle insert', () => {
  const film = rehearse(threeTools())
  for (const orientation of ['landscape', 'portrait']) {
    const { take, time, camera, reveals: [cue] } = film(orientation)
    const open = time.screenAt(cue.outline)
    // Travel and the stream keep their real pace, so the outline shows later.
    assert.ok(open > 12.5 && open < 14.5)
    assert.ok(time.screenAt(cue.detail) > 14)
    assert.deepEqual(camera(cue.outline), take(cue.outline))
    const midway = time.sourceAt(open + 0.53)
    const view = camera(midway)
    assert.notDeepEqual(view, take(midway))
    for (const t of [1.06, 1.94]) assert.deepEqual(camera(time.sourceAt(open + t)), take(1))
    // The fine nozzle is fetched at its real pace, then the stars cut in.
    const stars = take.shots.find(s => s.name === 'Detail' && time.screenAt(s.start) >= open + 1.94)
    assert.equal(stars.insert, 'Fine line')
    assert.ok(time.screenAt(stars.start) - open < 5)
    const fine = (stars.start + stars.end) / 2
    assert.deepEqual(camera(fine), take(fine))
    for (const s of take.shots.filter(s => s.name === 'Mica' || s.insert === 'Tool lock')) {
      const p = (s.start + s.end) / 2
      assert.deepEqual(camera(p), take(p))
    }
    assert.deepEqual(camera(1), take(1))
    assert.deepEqual(camera(midway), view)
  }
})

test('the single sweep opens onto the silhouette, returns to the stars and preserves the reaction', () => {
  const film = rehearse(crescent())
  for (const orientation of ['landscape', 'portrait']) {
    const { take, time, camera, reveals: [cue], clock, samples } = film(orientation)
    const [moon, star, glint] = samples.filter(s => s.start).map(s => (s.t + clock.firstContact) / clock.duration)
    const smile = take.shots.find(s => s.insert === 'Mica smiles')
    assert.ok(moon < cue.outline && cue.outline < star)
    assert.ok(glint < cue.detail)
    assert.deepEqual(camera(cue.outline), take(cue.outline))
    assert.notDeepEqual(camera(star), take(star))
    // Once the silhouette has been read, the close-up of the stars returns.
    assert.ok(camera.outlines[0].to < time.screenAt(glint))
    assert.equal(take.shots.find(s => s.end > glint).insert, 'Fine line')
    assert.deepEqual(camera(glint), take(glint))
    assert.ok(camera.outlines[0].to <= time.screenAt(smile.start))
    assert.deepEqual(camera(smile.start), take(smile.start))
    assert.deepEqual(camera(1), take(1))
  }
})

test('a restored light scan keeps the reveal cues and rejects damaged measurements or changed strokes', () => {
  const drawing = crescent()
  const { scan, clock, samples } = rehearse(drawing)()
  const saved = JSON.parse(JSON.stringify(scan))
  assert.deepEqual(readScan(saved, clock.duration), scan)
  assert.equal(readScan({ ...saved, reveals: undefined }, clock.duration), undefined)
  assert.equal(readScan({ ...saved, amount: saved.amount.slice(1) }, clock.duration), undefined)
  const key = scanKey(drawing, samples, clock)
  drawing[0].points[2][0]++
  assert.notEqual(scanKey(drawing, samples, clock), key)
})

test('camera overrides win and a manual inspection pause does not advance the reveal', () => {
  const film = rehearse(bloom(), false)
  const { take, camera, time, reveals: [cue] } = film()
  const wide = time.sourceAt(time.screenAt(cue.outline) + 1.2)
  assert.deepEqual(camera(wide), take(1))
  const edited = film('landscape', take.generated.map(m => m.insert === 'Carve' ? { ...m, zoom: 1.2 } : m))
  assert.deepEqual(edited.camera(wide), edited.take(wide))
  assert.notDeepEqual(edited.camera(wide), camera(wide))
  const paused = film('landscape', take.generated.map(m => m.name === 'Artwork' ?
    { ...m, acting: [{ at: 50, pause: 1.5, seconds: 1.5, chirp: 'none' }] } : m))
  const hold = paused.time.beats[0].from
  assert.deepEqual(paused.camera(paused.time.sourceAt(hold)), paused.camera(paused.time.sourceAt(hold + 1)))
  assert.ok(Math.abs(paused.time.seconds - time.seconds - 1.5) < 1e-6)
})

test('weak evidence keeps Story intact and a parked chapter contributes no inherited subject to the next', () => {
  const grain = { tool: 'finger', action: 'pour', points: [[640, 480], [666, 482]], radius: 6, pressure: 0.28 }
  const weak = rehearse([grain])()
  assert.equal(weak.take, weak.camera)
  const film = compose('Moon', [
    { title: 'Crescent', strokes: crescent(), subject: { body: [398, 238, 810, 670], key: [703, 242, 904, 421] } },
    { title: 'Speck', strokes: [grain] },
  ])
  const { camera, take, reveals, scenes } = rehearse(film)()
  assert.equal(reveals.length, 1)
  assert.equal(reveals[0].until, scenes[0].until)
  for (const p of [scenes[0].reveal, scenes[1].from, 1]) assert.deepEqual(camera(p), take(p))
})

test('the linked performance keeps close tool work visible through the automatic reveal edit', () => {
  const { take, time, camera } = rehearse(compose('Light', performanceScenes()))()
  const work = take.shots.filter(s => s.name === 'Detail' && s.insert)
  assert.ok(camera.outlines?.length)
  assert.deepEqual(camera(1), take(1))
  let seconds = 0, tight = 0
  for (const shot of work) {
    const length = time.screenAt(shot.end) - time.screenAt(shot.start)
    seconds += length
    for (const fraction of [0.05, 0.5, 0.95]) {
      const p = shot.start + (shot.end - shot.start) * fraction
      assert.deepEqual(camera(p), take(p))
    }
    if (camera(shot.start).distance <= 60) tight += length
  }
  // Most of the work is seen close, with the drawing in between and the
  // beds laid on the whole drawing.
  assert.ok(seconds / time.seconds >= 0.4 && seconds / time.seconds < 0.75)
  assert.ok(tight > 0.7 * seconds)
  for (const s of take.shots.filter(s => (s.name === 'Reveal' && s.end < 1) || s.name === 'Mica')) {
    const p = (s.start + s.end) / 2
    assert.deepEqual(camera(p), take(p))
  }
})

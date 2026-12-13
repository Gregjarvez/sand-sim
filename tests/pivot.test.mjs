import { wheelOffset } from '../src/lightbox/dispenser.ts'
import { supplyForFilm } from '../src/lightbox/deposition.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { PerspectiveCamera, Vector3 } from 'three'
import { aim } from '../src/lightbox/camera.ts'
import { bowl, left, top, scale } from '../src/lightbox/film.ts'
import { framing } from '../src/lightbox/framing.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { firstDrawing, parseRecipe, pattern } from '../src/lightbox/patterns.ts'
import { hinges, links, pivotPath, shoulder, supplyOffset } from '../src/lightbox/pivot.ts'
import { release, spoutAt, stream, streamDuration, timeline } from '../src/lightbox/prelude.ts'
import { width, height } from '../src/lightbox/sand.ts'
import { sweeps } from '../src/lightbox/sweeps.ts'
import { teeth, tine } from '../src/lightbox/tips.ts'

function close(a, b, tol = 1e-6) {
  assert.ok(Math.abs(a - b) < tol, `${a} != ${b}`)
}
function plan(strokes, pour = false, elbow = 'right', clearance = 14) {
  const motion = gestures(strokes)
  const { samples } = motion
  const clock = timeline(motion, pour, true)
  return { samples, clock, path: pivotPath(samples, clock, { elbow, clearance }) }
}

test('both elbow bends keep two rigid links from the fixed base to every corner', () => {
  for (const side of ['left', 'right'])
    for (let i = 0; i <= 20; i++)
      for (let j = 0; j <= 15; j++) {
        const x = (width * i) / 20,
          y = (height * j) / 15
        const p = hinges(x, y, side)
        close(Math.hypot(shoulder.x - p.ex, shoulder.y - p.ey), links.upper)
        close(Math.hypot(p.x - p.ex, p.y - p.ey), links.fore)
        assert.equal(p.joint < 0, side === 'right')
        close(p.x, x)
        close(p.y, y)
      }
  const far = hinges(width * 2, height * 2, 'left')
  close(Math.hypot(far.x - shoulder.x, far.y - shoulder.y), links.upper + links.fore)
})
test('Bloom starts in contact, closes one stroke, and folds clear for the reveal', () => {
  const strokes = pattern(firstDrawing)
  const { points } = strokes[0]
  close(points[0][0], points.at(-1)[0])
  close(points[0][1], points.at(-1)[1])
  const { samples, clock, path } = plan(strokes)
  assert.equal(samples.filter((p) => p.start).length, 1)
  assert.equal(clock.firstContact, 0)
  close(samples.at(-1).t / clock.duration, 0.864)
  for (const s of samples) {
    const p = path.pose(s.t)
    close(p.x, s.x)
    close(p.y, s.y)
    close(p.z, 0)
  }
  const end = path.pose(clock.duration)
  assert.ok(end.y < 0 && end.ey < 0 && end.z > 0)
  assert.deepEqual(path.pose(0.94 * clock.duration), end)
  const stored = JSON.parse(JSON.stringify(strokes))
  assert.deepEqual(gestures(stored).samples, samples)
  assert.deepEqual(parseRecipe({ ...firstDrawing }), firstDrawing)
  assert.equal(parseRecipe({ ...firstDrawing, tip: 'unknown' }), undefined)
  assert.equal(parseRecipe({ ...firstDrawing, pressure: 0 }), undefined)
})
test('travel lifts before leaving a mark, lowers on arrival and never changes the contact plan', () => {
  const strokes = [
    {
      tool: 'finger',
      radius: 9,
      points: [
        [360, 70],
        [839, 545],
      ],
    },
    { tool: 'finger', radius: 8, points: [[558, 730]] },
  ]
  const { samples, path } = plan(strokes, false, 'left', 21)
  const a = samples.at(-2),
    b = samples.at(-1)
  const at = (f) => path.pose(a.t + (b.t - a.t) * f)
  close(at(0).z, 0)
  close(at(0.1).x, a.x)
  close(at(0.1).z, 21 * scale * 0.5)
  close(at(0.5).x, (a.x + b.x) / 2)
  close(at(0.5).z, 21 * scale)
  close(at(0.9).y, b.y)
  close(at(1).z, 0)
  const contact = path.pose(a.t)
  close(path.pose(a.t, 1).z, 21 * scale)
  assert.deepEqual(path.pose(a.t), contact)
})
test('the pickup reaches the shifted bowl and the nozzle matches each stream release, including a pour-only film', () => {
  for (const strokes of [[], pattern(firstDrawing)]) {
    const { path, clock } = plan(strokes, true)
    const p = path.pose(1.11)
    assert.ok(
      Math.hypot(p.x + left - bowl.x - supplyOffset.x, p.y + top - bowl.y - supplyOffset.y) < bowl.radius / 2,
    )
    assert.ok(p.z < 60)
    for (let i = 0; i < 1024; i++) {
      const u = (i + 0.5) / 1024,
        t = release + u * streamDuration
      const q = path.pose(t),
        nozzle = spoutAt(t)
      close(q.x, nozzle.x)
      close(q.y, nozzle.y)
      close(q.z, stream(u).z)
      close(q.nozzle, 1)
    }
    const down = path.pose(clock.firstContact)
    assert.equal(down.nozzle, 0)
    if (strokes.length) close(down.z, 0)
    else assert.ok(down.y < 0)
    const before = path.pose(clock.firstContact - 1e-5)
    close(down.x, before.x)
    close(down.z, before.z)
  }
})
test('a rake has three simultaneous sweeps normal to its travel, with no phantom tap on pointer down', () => {
  const stroke = { tool: 'finger', tip: 'rake', radius: 11, points: [[200, 212]] }
  const tap = gestures([stroke]).samples
  assert.equal(sweeps(tap, true).steps.length, 0)
  assert.equal(sweeps(tap).steps.filter(Boolean).length, 3)
  stroke.points.push([250, 212], [290, 246], [271, 214])
  const { samples } = gestures([stroke])
  const { steps, times } = sweeps(samples)
  for (let i = 0; steps[i]; i += 3) {
    const [a, b, c] = steps.slice(i, i + 3)
    assert.equal(times[i], times[i + 1])
    assert.equal(times[i], times[i + 2])
    close((a.b.x + c.b.x) / 2, b.b.x)
    close((a.b.y + c.b.y) / 2, b.b.y)
    if (i) for (let k = 0; k < 3; k++) assert.deepEqual(steps[i + k].a, steps[i + k - 3].b)
  }
  for (const [j, index] of teeth.entries()) {
    const p = tine(samples[0], index)
    assert.deepEqual(steps[j].b, p)
    close(p.x, 200)
    close(p.y, 212 + index * 11 * 0.82)
  }
})
test('the portrait camera keeps the spindle in frame through turns, pickup and long lifted moves', () => {
  const camera = new PerspectiveCamera()
  for (const [name, pour, elbow, move] of [
    ['bloom', false, 'right', 'still'],
    ['river', true, 'left', 'arc'],
    ['paris', false, 'right', 'push'],
  ]) {
    const { path, clock } = plan(pattern({ ...firstDrawing, pattern: name }), pour, elbow)
    for (const mode of ['film', 'follow']) {
      const at = framing(path, clock, mode, elbow, move, 15)
      const reference = at(0.25)
      for (let i = 0; i <= 900; i++) {
        const f = i / 900
        const p = path.pose(f * clock.duration)
        aim(camera, at(f))
        for (const z of [p.z, p.z + 200 + 42 * p.nozzle]) {
          const tip = new Vector3(left + p.x, -top - p.y, z).project(camera)
          assert.ok(
            Math.abs(tip.x) < 0.95 && Math.abs(tip.y) < 0.95,
            `${name} ${mode}, frame ${i} ${tip.x} ${tip.y}`,
          )
        }
      }
      assert.deepEqual(at(0.25), reference)
    }
  }
})

test('the push-in reveal contains the entire path, including broad strokes on the rim', () => {
  for (const name of ['bloom', 'paris', 'river']) {
    const { path, clock } = plan(pattern({ ...firstDrawing, pattern: name, tip: 'ball', width: 28 }))
    const at = framing(path, clock, 'film', 'left', 'push', 15)
    const box = path.bounds()
    const camera = aim(new PerspectiveCamera(), at(1))
    for (const x of [box.x0, box.x1])
      for (const y of [box.y0, box.y1]) {
        const corner = new Vector3(left + x, -top - y, 0).project(camera)
        assert.ok(Math.abs(corner.x) < 0.95 && Math.abs(corner.y) < 0.95)
      }
  }
})

test('tip changes happen inside the sleeve during lifted travel', () => {
  const tap = { tool: 'finger', radius: 7, points: [[120, 250]] }
  const { samples, path } = plan([tap, { ...tap, tip: 'rake', points: [[650, 300]] }])
  const at = fraction => path.pose(samples[1].t * fraction)
  for (const f of [0.48, 0.52]) {
    close(at(f).retract, 1)
    assert.ok(at(f).z > 0)
  }
  assert.equal(at(0.48).tip, 'stylus')
  assert.equal(at(0.52).tip, 'rake')
  close(at(0).retract, 0)
  close(at(0.9).retract, 0)
})

test('both heads follow the outlet at every feed rate and return to the identical stroke', () => {
  const motion = gestures([{ tool: 'finger', radius: 12, points: [[230, 500], [670, 210]] }])
  for (const feed of [0.5, 1, 1.5]) {
    const clock = timeline(motion, true, true, feed)
    const a = pivotPath(motion.samples, clock)
    const b = pivotPath(motion.samples, clock, { head: 'wheel', elbow: 'right', clearance: 14 })
    for (let i = 0; i < 120; i++) {
      const time = release + streamDuration * i / (feed * 120)
      const target = spoutAt(clock.pourTime(time))
      const sleeve = a.pose(time), wheel = b.pose(time)
      assert.equal(sleeve.head, 'sleeve')
      close(sleeve.x, target.x)
      close(wheel.x + wheelOffset, target.x)
      close(wheel.y, target.y)
      close(wheel.rotor, (16 * Math.PI * i) / 120)
    }
    const time = clock.firstContact + 0.1
    const sleeve = a.pose(time), wheel = b.pose(time)
    close(sleeve.x, wheel.x)
    close(sleeve.y, wheel.y)
    close(wheel.z, 0)
    assert.ok(sleeve.compression > wheel.compression && wheel.compression > 0)
    close(a.pose(time, 1).compression, 0)
    close(b.pose(clock.duration).compression, 0)
  }
})

test('metered batches delay release without changing the settled grain bed', () => {
  const supply = supplyForFilm()
  let withheld = 0
  for (let i = 0; i <= 1000; i++) {
    const t = release + streamDuration * i / 1000
    const a = supply.at(t), b = supply.at(t, true)
    assert.equal(a.landed, b.landed)
    assert.ok(b.first <= b.last && b.last <= a.last)
    if (b.last < a.last) withheld++
  }
  assert.ok(withheld > 500)
  assert.equal(supply.at(release + streamDuration, true).last, supply.flights.length)
  assert.equal(supply.prelude(release + 0.024, true).flow, 0)
  assert.ok(supply.prelude(release + 0.024).flow > 0)
})

test('tray vibration starts on contact, decays, and waits for airborne sand', () => {
  const tap = { tool: 'finger', radius: 20, points: [[680, 462]], pressure: 0.75 }
  const { path, samples, clock } = plan([tap])
  const t = clock.firstContact + samples[0].t
  assert.equal(path.impact(t - 0.01), undefined)
  const hit = path.impact(t + 0.05)
  close(hit.age, 0.05)
  close(hit.strength, 0.3)
  assert.equal(hit.rim, 20)
  assert.equal(path.impact(t + 0.45), undefined)
  assert.deepEqual(path.impact(t + 0.05), hit)
  const quiet = pivotPath(samples, clock, { elbow: 'right', clearance: 14, vibration: 0 })
  assert.equal(quiet.impact(t + 0.05), undefined)
  const pour = plan([{ ...tap, action: 'pour' }])
  const release = pour.clock.firstContact + pour.samples[0].t
  assert.equal(pour.path.impact(release + 0.04), undefined)
  const landing = pour.path.impact(release + 0.12)
  assert.ok(landing.strength < hit.strength)
  assert.equal(landing.rim, 0)
})

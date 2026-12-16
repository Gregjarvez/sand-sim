import test from 'node:test'
import assert from 'node:assert/strict'
import { fallTime, gestures } from '../src/lightbox/gesture.ts'
import { applyContact, bareSeed, grains, runTime } from '../src/lightbox/grains.ts'
import { friction, landings } from '../src/lightbox/throw.ts'
import { schedule } from '../src/lightbox/changer.ts'
import { pourHeight } from '../src/lightbox/pivot.ts'

const pour = (points, radius = 14) => ({ action: 'pour', tool: 'finger', radius, points })
const straight = pour([[100, 200], [1100, 200]])

test('sand lands under the moving outlet, still travelling at its speed', () => {
  const { samples } = gestures([straight])
  const landed = landings(samples)
  let cruising = 0
  for (const [i, s] of samples.entries()) {
    const hit = landed[i]
    if (s.x < 400 || s.x > 900) continue
    cruising++
    const outlet = samples.findIndex(p => p.t >= hit.at)
    const a = samples[outlet - 1], b = samples[outlet]
    const x = a.x + (b.x - a.x) * (hit.at - a.t) / (b.t - a.t)
    const speed = (b.x - a.x) / (b.t - a.t)
    assert.ok(Math.abs(hit.x - x) < 2, 'the stream is plumb')
    assert.ok(Math.abs(2 * (s.x - hit.x) / hit.run - speed) < speed * 0.02, 'it keeps its speed')
    assert.ok(Math.abs(hit.run - speed / friction) < 0.03, 'only friction stops it')
    assert.ok(s.x - hit.x > 100)
  }
  assert.ok(cruising > 20)
})

test('landings stay in order, after the gate opens, and never throw sand around a corner', () => {
  const { samples } = gestures([pour([[200, 200], [800, 200], [800, 700], [300, 720]]), pour([[500, 500]]), straight])
  const landed = landings(samples)
  let opened = 0
  for (const [i, s] of samples.entries()) {
    const hit = landed[i]
    if (s.start) opened = s.t
    if (i) assert.ok(hit.at >= landed[i - 1].at)
    assert.ok(hit.at >= opened + fallTime - 1e-9 && hit.at <= s.t + fallTime + 1e-9)
    assert.ok(hit.lag + hit.run < runTime)
    // Sand never approaches its resting place from another leg.
    const slide = Math.hypot(s.x - hit.x, s.y - hit.y)
    if (slide > 15) assert.ok(((s.x - hit.x) * Math.cos(s.heading) + (s.y - hit.y) * Math.sin(s.heading)) / slide > 0.85)
  }
  const tap = samples.findIndex(s => s.start && s.x === 500)
  assert.deepEqual([landed[tap].x, landed[tap].y, landed[tap].run], [500, 500, 0])
})

test('a pour that stops for a refill is thrown afresh', () => {
  const long = Array.from({ length: 12 }, (_, i) => [[80, 60 + i * 70], [1280, 60 + i * 70]]).flat()
  const { samples } = gestures([{ ...pour(long, 60), material: 'river' }])
  schedule(samples, 'sleeve', pourHeight, 'river', false)
  const landed = landings(samples)
  const resumed = samples.findIndex(s => s.resume !== undefined)
  assert.ok(resumed > 0)
  assert.ok(landed[resumed - 1].at < samples[resumed].resume)
  assert.ok(landed[resumed].at > samples[resumed].resume)
  assert.ok(landed.every(hit => [hit.at, hit.x, hit.y, hit.lag, hit.run].every(Number.isFinite)))
})

test('thrown sand slides forward, conserves grains and settles on the planned print', () => {
  const { samples } = gestures([pour([[40, 60], [440, 60]], 10)])
  const landed = landings(samples)
  const bed = grains(480, 120, bareSeed()), plan = grains(480, 120, bareSeed())
  samples.forEach((s, i) => {
    applyContact(plan, s, samples[Math.max(0, i - 1)])
    applyContact(bed, s, samples[Math.max(0, i - 1)], landed[i])
  })
  assert.deepEqual(bed.coverage, plan.coverage)
  const centre = time => {
    let mass = 0, moment = 0
    bed.expose(time, () => bed.coverage.forEach((v, i) => {
      assert.ok(v >= 0)
      mass += v
      moment += v * (i % 480)
    }))
    return { mass, x: moment / mass }
  }
  const end = landed.at(-1).at
  const sliding = centre(end + 0.06), later = centre(end + 0.12)
  assert.deepEqual(centre(end + 0.06), sliding)
  const rest = centre(end + runTime)
  assert.equal(rest.mass, bed.count * 256)
  assert.ok(sliding.x < later.x && later.x <= rest.x)
  assert.deepEqual(bed.coverage, plan.coverage)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { supplyForFilm } from '../src/lightbox/deposition.ts'
import { bowl } from '../src/lightbox/film.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { grains } from '../src/lightbox/grains.ts'
import { release, preparation, streamDuration, timeline } from '../src/lightbox/prelude.ts'
import { width, height } from '../src/lightbox/sand.ts'
import { supply } from '../src/lightbox/pour.ts'

const line = {
  points: [
    [110, 54],
    [765, 1213],
  ],
  radius: 12,
  tool: 'finger',
}

test('the artist dips into the bowl, carries the sand, opens the hand and joins the first drawing pose', () => {
  const motion = gestures([line])
  const film = timeline(motion, true)
  const regular = timeline(motion, false)
  assert.equal(regular.lead, 0)
  assert.equal(regular.duration, motion.duration)
  assert.equal(film.duration, preparation + motion.duration)
  assert.equal(film.firstContact, preparation + motion.intro)
  const dip = film.pose(1.13)
  assert.ok(Math.hypot(dip.x + (1080 - width) / 2 - bowl.x, dip.y + (1920 - height) / 2 - bowl.y) < 35)
  assert.ok(dip.lift < 0.1)
  assert.ok(film.pose(1.69).scoop.curl > 0.85)
  assert.ok(film.pose(1.69).lift > 0.9)
  assert.ok(film.pose(2.36).scoop.tip > 0.9)
  assert.ok(film.pose(release + streamDuration).scoop.curl < 0.5)
  const approach = film.pose(preparation - 0.0001)
  const join = film.pose(preparation)
  assert.equal(approach.scoop.blend, 0)
  for (const field of ['x', 'y', 'lift', 'grip', 'dx', 'dy', 'vx', 'vy', 'elbowX', 'elbowY']) {
    assert.ok(Math.abs(approach[field] - join[field]) < 0.001, field)
  }
  for (const { t, x, y } of motion.samples) {
    const p = film.pose(film.firstContact + t)
    assert.ok(Math.hypot(x - p.x, y - p.y) < 1e-6)
  }
  assert.equal(film.pose(film.duration), undefined)
  const scoopOnly = timeline(gestures([]), true)
  assert.ok(scoopOnly.pose(1))
  assert.equal(scoopOnly.pose(scoopOnly.duration), undefined)
})

test('the elbow trails the wrist during a long return and shutter speed tracks the moving hand', () => {
  const motion = timeline(
    gestures([
      {
        ...line,
        points: [
          [0, 0],
          [50, 170],
        ],
      },
    ]),
    true,
  )
  const dt = 1 / 240
  let fast = 0
  for (let t = release + streamDuration; t < preparation - 0.17; t += dt) {
    const p = motion.pose(t)
    const q = motion.pose(t + dt)
    const vx = (q.x - p.x) / dt
    const vy = (q.y - p.y) / dt
    assert.ok(Math.hypot(vx - 1000 * p.vx, vy - 1000 * p.vy) < 200)
    if (Math.hypot(vx, vy) < 850) continue
    fast++
    assert.ok((p.elbowX - p.x) * vx + (p.elbowY - p.y) * vy < 0)
  }
  assert.ok(fast > 100)
})

test('pickup, falling grains and impact have independent cues on the natural clock', () => {
  const motion = gestures([line])
  const { prelude, firstContact } = timeline(motion, true).score('river', supplyForFilm().prelude)
  const silent = { scoop: 0, flow: 0, impact: 0 }
  assert.deepEqual(prelude(0), silent)
  assert.ok(prelude(1.13).scoop > 0.8)
  assert.equal(prelude(1.13).flow, 0)
  assert.ok(prelude(release + 0.1).flow > 0)
  assert.equal(prelude(release + 0.1).impact, 0)
  assert.ok(prelude(release + 0.3).impact > 0)
  assert.ok(prelude(release + streamDuration + 0.05).impact > 0)
  assert.deepEqual(prelude(firstContact), silent)
  assert.deepEqual(timeline(motion, false).score('basalt', supplyForFilm().prelude).prelude(2.35), silent)
  for (let t = 0; t < firstContact; t += 1 / 120) {
    assert.ok(Object.values(prelude(t)).every((n) => n >= 0 && n <= 1))
  }
})

test('every grain leaves the advancing hand once and comes to rest before the first stroke', () => {
  const { at, flights, counts, order, seed } = supplyForFilm()
  const count = supply(width, height)
  assert.equal(seed.packed.length, count)
  assert.equal(counts.at(-1), count)
  assert.equal(at(release).landed, 0)
  assert.equal(at(preparation - 0.5).landed, count)
  const hand = timeline(gestures([line]), true)
  const seen = new Uint8Array(count)
  let missed = 0
  for (const [i, flight] of flights.entries()) {
    if (i) assert.ok(flights[i - 1].land < flight.land)
    const pose = hand.pose(flight.start)
    assert.ok(Math.hypot(pose.x - flight.x, pose.y - flight.y) < 0.0001)
    assert.equal(at(flight.land).first, i + 1)
    for (let j = counts[i]; j < counts[i + 1]; j++) {
      const id = order[j]
      if (seen[id]++ || id >= count) missed++
    }
  }
  assert.equal(missed, 0)
  assert.ok(seen.every((n) => n === 1))
  const half = at(release + streamDuration / 2)
  assert.ok(half.landed > count * 0.36 && half.landed < count * 0.58)
  let upper = 0
  for (let i = 0; i < half.landed; i++) {
    if ((seed.packed[order[i]] >>> 16) / 16 < height / 2) upper++
  }
  assert.ok(upper > half.landed * 0.83)
})

test('scrubbing partial pours restores exact coverage, mass, and subsequent contact order', () => {
  const bed = grains(128, 96)
  const initial = bed.coverage.slice()
  const order = Uint32Array.from({ length: bed.count }, (_, i) => bed.count - 1 - i)
  function cut() {
    for (let x = 12; x < 110; x += 3) bed.push(x, 42, 12, 3, 0, 'finger', 0.6)
    return bed.coverage.slice()
  }
  const reference = cut()
  bed.reset()
  for (const n of [0, 205, 9218, 180, 0, 1, bed.count]) {
    bed.deposit(order, n)
    assert.equal(
      bed.coverage.reduce((a, b) => a + b, 0),
      256 * n,
    )
    assert.equal(
      bed.loads.reduce((a, b) => a + b, 0),
      n,
    )
    assert.ok(bed.coverage.every((v) => v >= 0))
  }
  assert.deepEqual(bed.coverage, initial)
  assert.deepEqual(cut(), reference)
})

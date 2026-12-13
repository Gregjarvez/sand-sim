import test from 'node:test'
import assert from 'node:assert/strict'
import { supplyForFilm, transforms } from '../src/lightbox/deposition.ts'
import { runout } from '../src/engine/runout.ts'
import { bowl, frameWidth, left, top } from '../src/lightbox/film.ts'
import { mound, slide } from '../src/lightbox/bowl.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { grains } from '../src/lightbox/grains.ts'
import { bowlProgress, release, preparation, streamDuration, timeline } from '../src/lightbox/prelude.ts'
import { width, height } from '../src/lightbox/sand.ts'
import { parcelSize, supply } from '../src/lightbox/pour.ts'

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
  assert.ok(Math.hypot(dip.x + left - bowl.x, dip.y + top - bowl.y) < 35)
  assert.ok(dip.lift < 0.1)
  assert.ok(film.pose(1.69).scoop.curl > 0.85)
  assert.ok(film.pose(1.69).lift > 0.9)
  assert.ok(film.pose(2.2).scoop.tip > 0.9)
  assert.ok(film.pose(2.36).scoop.curl > film.pose(2.2).scoop.curl + 0.04)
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

test('the bowl bank slumps back into the hollow after the fingers leave', () => {
  const lift = bowlProgress(1.36)
  const middle = bowlProgress(1.67)
  const rest = bowlProgress(2)
  const bottom = (p) => mound(0, 0, p)
  assert.ok(bottom(lift) < bottom(0) - 35)
  assert.ok(bottom(middle) > bottom(lift) + 3)
  assert.ok(bottom(rest) > bottom(middle) + 3)
  assert.ok(bottom(rest) < bottom(0) - 24)
  const crystal = (p) => slide(54, -27, p, 0.72)
  assert.ok(crystal(middle).hop > 1)
  assert.ok(crystal(lift).x - crystal(rest).x > 10)
  assert.equal(crystal(rest).hop, 0)
  assert.equal(bowlProgress(4), rest)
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
  assert.ok(prelude(1.67).roll > 0 && prelude(1.67).roll < 0.3)
  assert.equal(prelude(1.67).position, bowl.x / frameWidth)
  assert.ok(prelude(release + 0.1).flow > 0)
  assert.equal(prelude(release + 0.1).impact, 0)
  assert.ok(prelude(release + 0.3).impact > 0)
  assert.ok(prelude(release + streamDuration + 0.05).impact > 0)
  const tail = prelude(6.85)
  assert.equal(tail.flow, 0)
  assert.equal(tail.impact, 0)
  assert.ok(tail.roll > 0.15 && tail.position > 0.65)
  assert.equal(prelude(preparation - 0.1).roll, 0)
  assert.deepEqual(prelude(firstContact), silent)
  assert.deepEqual(timeline(motion, false).score('basalt', supplyForFilm().prelude).prelude(2.35), silent)
  for (let t = 0; t < firstContact; t += 1 / 120) {
    assert.ok(Object.values(prelude(t)).every((n) => n >= 0 && n <= 1))
  }
})

test('every grain leaves the advancing hand once and comes to rest before the first stroke', () => {
  const { at, flights, counts, seed, hit, motion } = supplyForFilm()
  const count = supply(width, height)
  assert.equal(seed.packed.length, count)
  assert.equal(counts.at(-1), count)
  assert.equal(at(release).landed, 0)
  assert.equal(at(preparation - 0.5).landed, count)
  const hand = timeline(gestures([line]), true)
  let released = 0
  for (const [i, flight] of flights.entries()) {
    if (i) assert.ok(flights[i - 1].land < flight.land)
    const pose = hand.pose(flight.start)
    assert.ok(Math.hypot(pose.x - flight.x, pose.y - flight.y) < 0.0001)
    assert.equal(at(flight.land).first, i + 1)
    assert.equal(counts[i], released)
    assert.ok(counts[i + 1] >= counts[i])
    for (let j = counts[i]; j < counts[i + 1]; j += parcelSize) {
      assert.equal(j % parcelSize, 0)
      assert.equal(hit.time[j / parcelSize], flight.land)
      released += Math.min(parcelSize, count - j)
    }
  }
  assert.equal(released, count)
  const half = at(release + streamDuration / 2)
  assert.ok(half.landed > count * 0.36 && half.landed < count * 0.58)
  const field = transforms()
  motion(half, field)
  let upper = 0
  for (let i = 0; i < half.landed; i++) {
    const j = 4 * Math.floor(i / parcelSize)
    const x = (seed.packed[i] & 65535) + 8,
      y = (seed.packed[i] >>> 16) + 8
    const py = field[j + 1] + y * field[j + 2] + x * field[j + 3]
    if (py / 16 < height / 2) upper++
  }
  // The passes overlap more on a tray that is wider than it is deep.
  assert.ok(upper > half.landed * 0.75)
})

test('scrubbing partial pours restores exact coverage, mass, and subsequent contact order', () => {
  const bed = grains(128, 96)
  const initial = bed.coverage.slice()
  const field = new Float32Array(4 * Math.ceil(bed.count / parcelSize))
  function cut() {
    for (let x = 12; x < 110; x += 3) bed.push(x, 42, 12, 3, 0, 'finger', 0.6)
    return bed.coverage.slice()
  }
  const reference = cut()
  bed.reset()
  for (const n of [0, 205, 9218, 9218, 180, 0, 1, bed.count]) {
    for (let j = 0; j < field.length; j += 4) field.set([n % 73, j % 155, 0.93, 0.24], j)
    bed.deposit(n, field)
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
  bed.deposit()
  assert.deepEqual(bed.coverage, initial)
  assert.deepEqual(cut(), reference)
})

test('the already landed sand keeps moving after the hand passes, then rests before drawing', () => {
  const { motion, at, hit, final } = supplyForFilm()
  function positions(t) {
    const field = transforms()
    const range = at(t)
    motion(range, field)
    const pos = new Float32Array(Math.ceil(range.landed / parcelSize) * 2)
    for (let i = 0; i < pos.length / 2; i++) {
      const x = final[i] & 65535,
        y = final[i] >>> 16
      const [dx, dy, scale, twist] = field.subarray(4 * i, 4 * i + 4)
      pos[2 * i] = (x * scale - y * twist + dx) / 16
      pos[2 * i + 1] = (x * twist + y * scale + dy) / 16
      assert.ok(pos[2 * i] >= 0 && pos[2 * i] <= width)
      assert.ok(pos[2 * i + 1] >= 0 && pos[2 * i + 1] <= height)
    }
    return pos
  }
  function moved(t, age) {
    const a = positions(t),
      b = positions(t + 0.1)
    let count = 0
    for (let i = 0; i < a.length; i += 2) {
      if (t - hit.time[i / 2] < age) continue
      const d = Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1])
      if (d > 1) count += parcelSize
    }
    return count
  }
  const halfway = positions(4.25)
  assert.ok(moved(3.9, 0.5) > 35000)
  assert.ok(moved(5.6, 0.5) > 35000)
  assert.equal(at(6.83).landed, supply(width, height))
  assert.ok(moved(6.83, 0) > 50000)
  assert.equal(moved(preparation - 0.12, 0), 0)
  assert.deepEqual(positions(4.25), halfway)
  const settled = transforms()
  motion(at(preparation - 1 / 60), settled)
  assert.ok(settled.every((v, i) => v === (i % 4 === 2 ? 1 : 0)))
})

test('an impact transfers momentum to earlier grains and the walls contain the flow', () => {
  function simulate(speed) {
    return runout(
      120,
      120,
      {
        time: Float64Array.of(0, 0.1, 0.1),
        x: Float32Array.of(60, 59, 115),
        y: Float32Array.of(60, 60, 23),
        vx: Float32Array.of(0, speed, 830),
        vy: Float32Array.of(0, 0, -35),
      },
      6,
      1.5,
    ).frames
  }
  const still = simulate(0)
  const moving = simulate(580)
  assert.deepEqual(moving[2], still[2])
  assert.ok((moving[6][0] & 65535) > (still[6][0] & 65535) + 16)
  for (const frame of moving) {
    assert.ok(frame.every((p) => (p & 65535) <= 120 * 16 && p >>> 16 <= 120 * 16))
  }
  assert.deepEqual(moving.at(-1), moving.at(-2))
  assert.deepEqual(moving, simulate(580))
})

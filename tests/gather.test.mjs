import test from 'node:test'
import assert from 'node:assert/strict'
import { artist } from '../src/lightbox/artist.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { applyContact, bareSeed, grains } from '../src/lightbox/grains.ts'
import { sweeps } from '../src/lightbox/sweeps.ts'
import { unit } from '../src/lightbox/pour.ts'
import { height, width } from '../src/lightbox/sand.ts'
import { findOpening, islandOf, layGround, openLight } from '../src/lightbox/opening.ts'
import { handwork } from '../src/lightbox/handwork.ts'
import { nightWatch } from '../src/lightbox/nightWatch.ts'

const tray = () => grains(width, height, bareSeed())
function play(bed, strokes) {
  const { samples } = gestures(strokes)
  let shaping = 0, adding = 0
  for (const [i, s] of samples.entries()) {
    applyContact(bed, s, samples[i - 1] ?? s)
    if (s.start) continue
    if (s.action === 'pour') adding += s.t - samples[i - 1].t
    else if (!s.action) shaping += s.t - samples[i - 1].t
  }
  return { shaping, adding }
}

function depth(bed, x, y, radius = 8) {
  let sum = 0
  for (let i = x - radius; i <= x + radius; i++)
    for (let j = y - radius; j <= y + radius; j++) sum += bed.coverage[j * width + i]
  return sum / (2 * radius + 1) ** 2 / 256
}

test('a square blade carries both minerals ahead and passes its wrist motion to both solvers', () => {
  const bed = tray()
  const line = [[200, 450], [880, 450]]
  const mark = artist('gather', line, 97, { pressure: 1 })
  const { samples } = gestures([mark])
  assert.ok(samples.every(s => s.gather && s.attachment === 'blade'))
  const steps = sweeps(samples).steps.filter(Boolean)
  assert.ok(steps.every(s => s.gather && Math.abs(Math.cos(s.angle)) < 1e-8))
  assert.ok(sweeps(gestures([artist('sweep', line, 97)]).samples).steps.every(s => !s?.gather))
  for (const [y, material] of [[425, 'quartz'], [475, 'basalt']])
    bed.sprinkle(330, y, 17, 60, 0.9, 'precision', undefined, material)
  const count = bed.count
  const layers = () => bed.layers.map(layer => layer.reduce((a, b) => a + b, 0))
  const masses = layers()
  assert.equal(masses.filter(Boolean).length, 2)
  const before = bed.coverage.slice()
  play(bed, [artist('gather', line, 97, { pressure: 0 })])
  assert.deepEqual(bed.coverage, before)
  play(bed, [mark])
  assert.equal(bed.count, count)
  assert.deepEqual(layers(), masses)
  const carried = bed.x.subarray(0, count).filter(x => x > 880 * unit)
  assert.ok(carried.length > 0.98 * count)
  // A second pass right into the rail cannot drop grains off the edge.
  play(bed, [artist('gather', [[820, 450], [width, 450]], 104, { pressure: 1 })])
  assert.equal(bed.count, count)
  assert.deepEqual(layers(), masses)
  assert.equal(bed.coverage.reduce((a, b) => a + b, 0), count * unit ** 2)
})

const cols = width / 2, rows = height / 2
const map = pixel => Float32Array.from({ length: cols * rows }, (_, i) => pixel(i % cols, Math.floor(i / cols)))
const inside = (x, y) => ((x - 280) / 203) ** 2 + ((y - 211) / 159) ** 2 < 1
const subject = (x, y) => ((x - 280) / 72) ** 2 + ((y - 211) / 102) ** 2 < 1

test('an off-centre opening follows the light and leaves its original subject and a bank around it', () => {
  const tone = map((x, y) => inside(x, y) && !subject(x, y) ? 1 : 0.18)
  const opening = findOpening(tone, cols, rows)
  assert.ok(Math.abs(opening.x - 560) < 3 && Math.abs(opening.y - 422) < 3)
  assert.ok(opening.reach(0) > opening.reach(Math.PI / 2) * 1.15)
  assert.equal(opening.reach(-1e-18), opening.reach(0))
  const island = islandOf(opening, Uint8Array.from(tone, v => Number(v < 0.3)), cols)
  assert.ok(island)
  const bed = tray()
  play(bed, layGround(opening, () => 0.22, island))
  const count = bed.count, centre = depth(bed, 560, 422)
  assert.ok(centre > 1 && depth(bed, 836, 422) > 0.15)
  const before = depth(bed, 975, 422, 42)
  const turn = openLight(opening, island)
  assert.ok(turn.expression.gather)
  play(bed, [turn])
  assert.equal(bed.count, count)
  assert.equal(depth(bed, 560, 422), centre)
  assert.ok(depth(bed, 836, 422) < 0.1)
  assert.ok(depth(bed, 975, 422, 42) > before)
  for (const tone of [map(() => 1), map((x, y) => Number(!subject(x, y))), map((x, y) => Number(y < 225))])
    assert.equal(findOpening(tone, cols, rows), undefined)
})

test('separate eyes both open on one bed and retain two dark pupils', () => {
  const pixels = new Uint8ClampedArray(cols * rows * 4).fill(255)
  for (let i = 0; i < cols * rows; i++) {
    const x = i % cols, y = Math.floor(i / cols)
    const lit = [164, 508].some(cx =>
      ((x - cx) / 157) ** 2 + ((y - 226) / 84) ** 2 < 1 && Math.hypot(x - cx - 8, y - 226) > 53)
    pixels.fill(lit ? 248 : 28, i * 4, i * 4 + 3)
  }
  const bed = tray()
  const { strokes } = handwork(pixels, { contrast: 1.1, seconds: 90 }, undefined, bed)
  assert.equal(strokes.filter(s => s.expression?.gather && s.points.length > 200).length, 2)
  assert.ok(strokes.every(s => s.action !== 'lift'))
  for (const x of [328, 1016]) {
    assert.ok(depth(bed, x + 16, 452) > 0.5)
    for (const side of [-1, 1]) assert.ok(depth(bed, x + side * 218, 452) < 0.04)
  }
  assert.ok(depth(bed, 672, 452) > 0.5)
})

test('one figure travels into the bank and back while the other stays still', () => {
  const pair = right => {
    const pixels = new Uint8ClampedArray(4 * cols * rows).fill(255)
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const pool = ((x - 337) / 270) ** 2 + ((y - 229) / 192) ** 2 < 1
      const figure = cx => ((x - cx) / 62) ** 2 + ((y - 222) / 91) ** 2 < 1 && Math.hypot(x - cx, y - 190) > 24
      const perch = y > 310 && y <= 320 && x > 123 && x < 545
      const ink = !pool || figure(219) || right && figure(443) || perch
      const i = (y * cols + x) * 4
      pixels.fill(ink ? 22 : 244, i, i + 3)
    }
    return pixels
  }
  const bed = tray(), options = { seconds: 90, contrast: 1.1 }
  const both = pair(true), alone = pair(false)
  handwork(both, options, undefined, bed)
  const count = bed.count, x = bed.x.slice(0, count), y = bed.y.slice(0, count)
  const right = (u, v) => Math.hypot((u / unit - 886) / 152, (v / unit - 444) / 190) < 1
  const carried = []
  for (let i = 0; i < count; i++) if (right(x[i], y[i])) carried.push(i)
  assert.ok(carried.length > 100000)
  const arrived = i => right(bed.x[i], bed.y[i])
  const checkOtherFigure = () => {
    let still = 0
    for (let i = 0; i < count; i++) if (x[i] > 284 * unit && x[i] < 630 * unit && y[i] > 226 * unit && y[i] < 604 * unit) {
      assert.equal(bed.x[i], x[i])
      assert.equal(bed.y[i], y[i])
      still++
    }
    assert.ok(still > 100000)
  }
  const out = handwork(alone, { ...options, before: both }, undefined, bed).strokes
  assert.ok(out.some(s => s.expression?.gather) && out.every(s => !s.action))
  assert.equal(bed.count, count)
  const away = carried.filter(i => !arrived(i))
  assert.ok(away.length > carried.length * 0.9)
  checkOtherFigure()
  const back = handwork(both, { ...options, before: alone }, undefined, bed).strokes
  assert.ok(back.every(s => s.action !== 'lift'))
  // Count original grain IDs. Extra deposits cannot satisfy this check.
  assert.ok(away.filter(arrived).length > away.length * 0.4)
  assert.ok(bed.count - count < 0.65 * carried.length)
  assert.ok(depth(bed, 886, 380) < 0.05 && depth(bed, 886, 492) > 0.6)
  assert.ok(depth(bed, 896, 690, 25) < 0.05)
  checkOtherFigure()
})

test('a smaller light draws the old bank inward and opens it again with the same grains', () => {
  const photo = (lit) => {
    const result = new Uint8ClampedArray(cols * rows * 4).fill(255)
    for (let i = 0; i < cols * rows; i++)
      result.fill(lit(i % cols, Math.floor(i / cols)) ? 247 : 35, 4 * i, 4 * i + 3)
    return result
  }
  const before = photo(inside)
  const after = photo((x, y) => Math.hypot(x - 280, y - 211) < 100)
  const bed = tray(), options = { contrast: 1.1, seconds: 90 }
  handwork(before, options, undefined, bed)
  const count = bed.count
  assert.ok(depth(bed, 852, 422, 14) < 0.05)
  const { strokes } = handwork(after, { ...options, before }, undefined, bed)
  assert.equal(strokes[0].tool, 'blend')
  assert.ok(strokes.some(s => s.expression?.gather))
  assert.equal(bed.count, count)
  assert.ok(depth(bed, 560, 422, 50) < 0.01)
  assert.ok(depth(bed, 852, 422, 14) > 0.24)
})

test('a picture can ask for a star on either side of the bank and five separate pin lights', () => {
  const pixels = new Uint8ClampedArray(cols * rows * 4).fill(255)
  function star(x, y, r) {
    const a = Math.atan2(y, x) + Math.PI / 2
    const t = Math.abs(a - Math.round(5 * a / (2 * Math.PI)) * 2 * Math.PI / 5)
    return Math.hypot(x, y) * (Math.cos(t) + 2.4 * Math.sin(t)) < r
  }
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const holes = Math.abs(x - 280) <= 80 && Math.hypot(x - 280 - Math.round((x - 280) / 34) * 34, y - 425) < 6
    const sky = inside(x, y) && !star(x - 280, y - 211, 68)
    const v = sky || holes || star(x - 566, y - 119, 39) ? 251 : 24
    const i = 4 * (y * cols + x)
    pixels.fill(v, i, i + 3)
  }
  const bed = tray()
  const { strokes } = handwork(pixels, { contrast: 1.1, seconds: 90 }, undefined, bed)
  assert.ok(strokes.some(s => s.expression?.gather) && strokes.every(s => s.action !== 'lift'))
  for (let j = -2; j <= 2; j++) assert.ok(depth(bed, 560 + 68 * j, 850, 4) < 0.025)
  for (const [x, y, r, dark] of [[560, 422, 136, true], [1132, 238, 78, false]]) {
    for (let j = 0; j < 10; j++) {
      const t = j * Math.PI / 5
      const d = depth(bed, Math.round(x + r * 0.68 * Math.sin(t)), Math.round(y - r * 0.68 * Math.cos(t)), 3)
      if (dark === (j % 2 === 0)) assert.ok(d > 0.3, [x, j, d])
      else assert.ok(d < 0.1, [x, j, d])
    }
  }
  const played = tray()
  play(played, strokes)
  assert.deepEqual(played.coverage, bed.coverage)
})

test('Night Watch draws the owl entirely out of the opening bed and reuses its breast for the cat', () => {
  const [owl, cat] = nightWatch()
  const bed = tray()
  const i = owl.strokes.findIndex(s => s.expression?.gather)
  assert.ok(i > 0 && owl.strokes.slice(i).every(s => !s.action))
  assert.ok(cat.strokes.every(s => s.action !== 'lift'))
  const a = play(bed, owl.strokes)
  const count = bed.count
  assert.ok(depth(bed, 590, 350, 4) > 0.8)
  assert.ok(depth(bed, 540, 350, 5) < 0.1)
  const b = play(bed, cat.strokes.slice(0, 2))
  assert.equal(bed.count, count)
  assert.ok(depth(bed, 680, 425) > 0.7)
  assert.ok(depth(bed, 590, 350) < 0.1)
  const c = play(bed, cat.strokes.slice(2))
  assert.ok(bed.count < count * 1.25)
  assert.ok(a.shaping + b.shaping + c.shaping > 1.5 * (a.adding + b.adding + c.adding))
})

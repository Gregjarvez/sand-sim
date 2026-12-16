// Offline rehearsal. Run from the repository root with
// node --experimental-strip-types docs/motion-study.mjs
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { artist } from '../src/drawing/artist.ts'
import { breaker, breakerTitle } from '../src/drawing/examples/breaker.ts'
import { gestures } from '../src/tools/gesture.ts'
import { applyContact, bareSeed, grains } from '../src/sand/grains.ts'
import { handwork } from '../src/photo/handwork.ts'
import { lotus, lotusTitle } from '../src/drawing/examples/lotus.ts'
import { nightWatch, nightWatchTitle } from '../src/drawing/examples/nightWatch.ts'
import { height, place, width } from '../src/sand/sand.ts'
import { sweeps } from '../src/tools/sweeps.ts'

// Narrow at entry and release. Turn with the curve, holding the long
// edge at a fixed angle to the radius. Reverse only that offset.
const side = 480, centre = side / 2, bend = 144
const angle = u => -1.7 - 3.8 * u
const arc = Array.from({ length: 97 }, (_, i) => {
  const u = i / 96
  return [centre + bend * Math.cos(angle(u)), centre + bend * Math.sin(angle(u)),
    0.24 + 0.76 * Math.sin(Math.PI * u)]
})
const radius = 32
const pressure = [0.55, 1, 1, 1, 0.55]
function bank(offset) {
  return artist('sweep', arc, radius, { angle: [angle(0) + offset, angle(1) + offset], pressure, speed: 1.1 })
}
const outside = bank(0.65), inside = bank(-0.65)
if (process.argv.includes('--score')) {
  // Side-by-side demonstration at film scale on a single prepared tray.
  const pair = [...place([outside], 1.7, 50, 54), ...place([inside], 1.7, 621, 54)]
  console.log(JSON.stringify({ bare: false, strokes: pair }))
} else if (process.argv.includes('--image')) {
  const pixels = new Uint8ClampedArray(readFileSync(0))
  if (pixels.length !== width * height)
    throw Error('Supply one ' + width / 2 + ' × ' + height / 2 + ' RGBA frame on stdin')
  const bed = grains(width, height, bareSeed())
  const { strokes } = handwork(pixels, { seconds: 90, contrast: 1.1 }, undefined, bed)
  study('Classic', [{ title: 'Single picture', strokes }])
} else if (process.argv.includes('--performance')) {
  study(breakerTitle, [{ title: breakerTitle, strokes: breaker() }])
  study(lotusTitle, [{ title: lotusTitle, strokes: lotus() }])
  study(nightWatchTitle, nightWatch())
} else compare()

// In-stroke time on the natural gesture clock. Tool changes, travel,
// the time before the first sample and holds after the last are excluded.
function study(name, scenes) {
  const bed = grains(width, height, bareSeed())
  const time = { pour: 0, shape: 0, lift: 0 }
  for (const { title, strokes } of scenes) {
    let added = 0, removed = 0
    const { samples } = gestures(strokes)
    for (const [i, s] of samples.entries()) {
      const previous = samples[i - 1] ?? s
      const before = bed.count
      applyContact(bed, s, previous)
      if (s.action === 'pour') added += bed.count - before
      else if (s.action === 'lift') removed += before - bed.count
      else if (bed.count !== before) throw Error('Shaping changed the grain count in ' + title)
      if (!s.start) time[s.action ?? 'shape'] += s.t - previous.t
    }
    console.log(title, { added, removed, remaining: bed.count })
  }
  const total = time.pour + time.shape + time.lift
  console.log(name, (total ? (100 * time.shape / total).toFixed(1) : '0') + '% shaping',
    Object.fromEntries(Object.entries(time).map(([action, t]) => [action, +t.toFixed(2)])))
}

function compare() {
  const tip = artist('carve', arc, radius, { pressure, speed: 1.1 })
  const passes = {
    stylus: gestures([tip]).samples,
    burnisher: gestures([{ ...tip, tip: 'ball' }]).samples,
    outside: gestures([outside]).samples,
    inside: gestures([inside]).samples,
    suction: gestures([{ ...tip, action: 'lift' }]).samples,
  }

  function replay(samples) {
    const bed = grains(side, side)
    for (const [i, s] of samples.entries()) applyContact(bed, s, samples[i - 1] ?? s)
    return bed
  }

  const before = replay([])
  const beds = Object.fromEntries(Object.entries(passes).map(([name, samples]) => [name, replay(samples)]))
  console.log('Same stylus and burnisher coverage:', isDeepStrictEqual(beds.stylus.coverage, beds.burnisher.coverage))
  // A sweep endpoint may also carry the name of the mounted prop. The
  // solver in src/engine/tray.ts reads only x, y and r from each endpoint.
  function solverInputs(samples) {
    const pad = ({ x, y, r }) => ({ x, y, r })
    const { steps, times, rests } = sweeps(samples)
    return { times, rests, steps: steps.map(s => s && { ...s, a: pad(s.a), b: pad(s.b) }) }
  }
  console.log('Same 3D solver inputs:', isDeepStrictEqual(solverInputs(passes.stylus), solverInputs(passes.burnisher)))

  // Look either side of the centreline. Omit the ends to avoid counting
  // the grain pile where the tool stops. Gains are net increases per pixel.
  for (const [name, bed] of Object.entries(beds)) {
    let inner = 0, outer = 0
    bed.coverage.forEach((v, i) => {
      const x = i % side + 0.5 - centre, y = Math.floor(i / side) + 0.5 - centre
      const bearing = Math.atan2(y, x)
      const a = bearing > 0 ? bearing - 2 * Math.PI : bearing
      if (a > angle(0.15) || a < angle(0.85)) return
      const gain = Math.max(0, v - before.coverage[i]) / 256
      if (Math.hypot(x, y) > bend) outer += gain
      else inner += gain
    })
    console.log(name, { removed: before.count - bed.count, inner: Math.round(inner), outer: Math.round(outer) })
  }
}

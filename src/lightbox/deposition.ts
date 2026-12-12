import { initialSand, unit } from './pour.ts'
import { bowl } from './film.ts'
import { pickupLoad, release, stream, streamDuration } from './prelude.ts'
import { width, height } from './sand.ts'

// The fixed supply already has eddies and thicker edges. Choose a throw
// for each destination in proportion to how much of each fan reaches it.
// This preserves the artist's original starting bed and all grain IDs.
const spacing = 14
const bins = 1024
const columns = Math.ceil(width / spacing)
const rows = Math.ceil(height / spacing)
// Includes the short roll after the first rebound. The light and sound
// of first contact start as soon as the free fall ends.
const bounce = 0.148
const flights = Array.from({ length: bins }, (_, i) => {
  const u = (i + 0.5) / bins
  const { x, y, z, flow, centre, fall } = stream(u)
  const start = release + u * streamDuration
  return { x, y, z, flow, centre, start, fall, land: start + fall + bounce }
})

function times() {
  // Tabulate independent horizontal and vertical lobes instead of
  // evaluating an exponential for every (grain, throw) pair.
  function kernel(n: number, axis: 'x' | 'y', sigma: number) {
    const weights = new Float32Array(n * bins)
    for (let i = 0; i < n; i++) {
      const p = (i + 0.5) * spacing
      for (let j = 0; j < bins; j++) {
        const d = (flights[j].centre[axis] - p) / sigma
        weights[i * bins + j] = Math.exp(-0.5 * d * d)
      }
    }
    return weights
  }
  const wideX = kernel(columns, 'x', 88)
  const wideY = kernel(rows, 'y', 119)
  const coreX = kernel(columns, 'x', 29)
  const coreY = kernel(rows, 'y', 36)
  const cdf = new Float32Array(rows * columns * bins)
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const offset = (y * columns + x) * bins
      let sum = 0
      for (let t = 0; t < bins; t++) {
        const a = x * bins + t,
          b = y * bins + t
        sum += flights[t].flow * (wideX[a] * wideY[b] + 2.6 * coreX[a] * coreY[b])
        cdf[offset + t] = sum
      }
    }
  }
  return cdf
}

export function deposition(packed: Uint32Array) {
  const cdf = times()
  const counts = new Uint32Array(bins + 1)
  const assignment = new Uint16Array(packed.length)
  let state = 735
  for (let i = 0; i < packed.length; i++) {
    const x = Math.floor((packed[i] & 65535) / (spacing * unit))
    const y = Math.floor((packed[i] >>> 16) / (spacing * unit))
    const base = (y * columns + x) * bins
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    const threshold = (state / 4294967296) * cdf[base + bins - 1]
    let lo = 0,
      hi = bins - 1
    while (lo < hi) {
      const k = (lo + hi) >>> 1
      if (cdf[base + k] > threshold) hi = k
      else lo = k + 1
    }
    counts[lo + 1]++
    assignment[i] = lo
  }
  // Counting sort once. Starting from either end of a scrub, a prefix of
  // this order is on the glass. Everything else is airborne or in the bowl.
  for (let i = 0; i < bins; i++) counts[i + 1] += counts[i]
  const cursor = counts.slice()
  const order = new Uint32Array(packed.length)
  for (let i = 0; i < packed.length; i++) order[cursor[assignment[i]]++] = i

  function at(t: number) {
    let lo = 0,
      hi = bins
    while (lo < hi) {
      const k = (lo + hi) >>> 1
      if (flights[k].land <= t) lo = k + 1
      else hi = k
    }
    const airborne = Math.max(lo, Math.min(bins, Math.floor(((t - release) * bins) / streamDuration + 0.5)))
    return { first: lo, last: airborne, landed: counts[lo] }
  }
  // Drive the score from measured grain flux. The glass receives the
  // first hit at the end of free fall and a softer one after the bounce.
  const step = (streamDuration * 4) / bins
  const reference = (packed.length * 8) / bins
  function level(t: number, edge: 'first' | 'last') {
    const n = counts[at(t + step)[edge]] - counts[at(t - step)[edge]]
    return Math.min(1, Math.sqrt((0.62 * n) / reference))
  }
  function prelude(t: number) {
    const scoop = pickupLoad(t)
    if (scoop > 0) return { scoop, flow: 0, impact: 0, position: bowl.x / 1080 }
    if (t < release || t > flights[bins - 1].land + step) return { scoop, flow: 0, impact: 0 }
    const flow = level(t, 'last')
    const impact = 0.82 * level(t + bounce, 'first') + 0.18 * level(t, 'first')
    // The stream and its landing can be on opposite sides of the wrist
    // at a turn. Weight the stereo image towards the louder impacts.
    const hand = flights[Math.min(bins - 1, at(t).last)].x
    const glass = flights[Math.min(bins - 1, at(t + bounce).first)].centre.x
    const x = (hand * flow + 2 * glass * impact) / (flow + 2 * impact || 1)
    return { scoop, flow, impact, position: 0.5 + (x - width / 2) / 1080 }
  }
  return { at, order, counts, flights, bounce, prelude }
}

// Preview and export share the immutable launch schedule. The solvers
// never write here and each has its own moving grains and seek history.
let cached: ReturnType<typeof makeSupply> | undefined
function makeSupply() {
  const seed = initialSand(width, height)
  return { seed, ...deposition(seed.packed) }
}
export function supplyForFilm() {
  return (cached ??= makeSupply())
}

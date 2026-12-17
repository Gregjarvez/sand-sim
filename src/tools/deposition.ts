import { wheelRelease } from './dispenser.ts'
import { runout } from '../engine/runout.ts'
import { parcelSize, supply, unit } from '../sand/pour.ts'
import { bowl, frameWidth } from './film.ts'
import { bowlProgress, pickupEnd, pickupLoad, preparation, release, stream, streamDuration } from './prelude.ts'
import { width, height, randomSource } from '../sand/sand.ts'

const bins = 1024
const step = streamDuration / bins
const total = supply(width, height)
const parcels = Math.ceil(total / parcelSize)
export const impactScale = 0.64
export const lastRebound = 0.15

const flights = Array.from({ length: bins }, (_, i) => {
  const u = (i + 0.5) / bins
  const { x, y, z, flow, centre, fall } = stream(u)
  const start = release + u * streamDuration
  return { x, y, z, flow, centre, start, fall, land: start + fall }
})

// Open the fingers more on the long, fast passes. The artist is aiming
// the stream, not specifying where the individual grains come to rest.
function releases() {
  const weights = new Float64Array(bins + 1)
  for (let i = 0; i < bins; i++) {
    const a = flights[Math.max(0, i - 1)].centre
    const b = flights[Math.min(i + 1, bins - 1)].centre
    const speed = Math.hypot(b.x - a.x, b.y - a.y) / (2 * step)
    const end = Math.min(i, bins - 1 - i) / bins
    const extra = 1 + 1.45 * Math.exp(-end / 0.034)
    weights[i + 1] = weights[i] + flights[i].flow * (230 + speed) * extra
  }
  return Uint32Array.from(weights, (w) => Math.min(total, parcelSize * Math.round((parcels * w) / weights[bins])))
}

function scatter(counts: Uint32Array) {
  const rand = randomSource(7135)
  // Retain the same time precision as the binary search over landings.
  const time = new Float64Array(parcels)
  const x = new Float32Array(parcels),
    y = new Float32Array(parcels)
  const vx = new Float32Array(parcels),
    vy = new Float32Array(parcels)
  for (let i = 0; i < bins; i++) {
    const { centre, land, z, start, flow, x: handX, y: handY } = flights[i]
    const spread = Math.sqrt(z / 220)
    const span = Math.hypot(handX - centre.x, handY - centre.y)
    const sideX = (handY - centre.y) / span
    const sideY = (centre.x - handX) / span
    // The thumb meters the main stream. A much thinner thread slips
    // off the side of the index as the grip loosens.
    const split = Math.sin(15 * start + 1.5 * Math.sin(7 * start))
    const gap = spread * (19 + 16 * split + 7 * Math.sin(37 * start))
    for (let j = counts[i]; j < counts[i + 1]; j += parcelSize) {
      const k = j / parcelSize
      const angle = rand() * 2 * Math.PI
      const radius = spread * Math.sqrt(-2 * Math.log(1 - 0.998 * rand()))
      const dx = Math.cos(angle),
        dy = Math.sin(angle)
      const path = rand()
      const strand = path < 0.18 * flow
      const drift = strand ? -gap : 0.13 * gap
      const fan = path > 0.82 ? 27 : strand ? 5 : 13 + 3 * Math.sin(23 * start)
      const px = centre.x + dx * radius * fan + sideX * drift
      const py = centre.y + dy * radius * fan + sideY * drift
      const speed = spread * (146 + 88 * radius + 269 * rand())
      time[k] = land
      x[k] = Math.min(width - 1, Math.max(1, px))
      y[k] = Math.min(height - 1, Math.max(1, py))
      vx[k] = dx * speed * 0.96 + (rand() - 0.5) * 140
      vy[k] = dy * speed + (rand() - 0.5) * 140
    }
  }
  return { time, x, y, vx, vy }
}

function restingBed(final: Uint32Array) {
  const packed = new Uint32Array(total)
  const rand = randomSource(915033)
  const spread = () => (rand() + rand() + rand() - 1.5) * (24 * unit)
  const reflect = (p: number, span: number) => span - Math.abs(span - Math.abs(Math.round(p)))
  const xmax = (width - 1) * unit - 1,
    ymax = (height - 1) * unit - 1
  for (let i = 0; i < total; i++) {
    const centre = final[Math.floor(i / parcelSize)]
    const x = reflect((centre & 65535) - 8 + spread(), xmax)
    const y = reflect((centre >>> 16) - 8 + spread(), ymax)
    packed[i] = x | (y << 16)
  }
  // Use a separate repeatable stream for later contact on the planar bed.
  return { packed, state: 719571 }
}

function makeSupply() {
  const counts = releases()
  const hit = scatter(counts)
  const area = (width * height) / parcels
  const { frames, start, recordHz, motion: kinetic } = runout(width, height, hit, area, preparation)
  const final = frames[frames.length - 1]
  const seed = restingBed(final)

  function arrived(t: number) {
    let lo = 0,
      hi = bins
    while (lo < hi) {
      const k = (lo + hi) >>> 1
      if (flights[k].land <= t) lo = k + 1
      else hi = k
    }
    return lo
  }

  function at(t: number, wheel = false) {
    const first = arrived(t)
    let last = Math.max(first, Math.min(bins, Math.floor((t - release) / step + 0.5)))
    while (wheel && last > first && wheelRelease(flights[last - 1].start) > t) last--
    return { first, last, bouncing: arrived(t - lastRebound), landed: counts[first], time: t, wheel }
  }

  // Each transform reconstructs the current centre and the opening of
  // a parcel as its rolling grains spread apart. The identity transform
  // leaves the exact resting coordinates of the drawing solver intact.
  function motion({ time, landed }: ReturnType<typeof at>, target: Float32Array) {
    const tick = Math.max(0, (time - start) * recordHz)
    const index = Math.min(frames.length - 2, Math.floor(tick))
    const from = frames[index],
      to = frames[index + 1]
    const t = Math.min(1, tick - index)
    for (let i = 0; i * parcelSize < landed; i++) {
      const q = final[i]
      const age = Math.max(0, time - hit.time[i])
      const a = from[i],
        b = to[i]
      const before = i >= from.length
      const f = before ? age / Math.max(1e-6, age + (1 - t) / recordHz) : t
      const x0 = before ? hit.x[i] * unit : a & 65535
      const y0 = before ? hit.y[i] * unit : a >>> 16
      const x = x0 + f * ((b & 65535) - x0)
      const y = y0 + f * ((b >>> 16) - y0)
      const rest = Math.max(0, 1 - age / 0.46)
      const scale = 1 - (1 - impactScale) * rest * rest
      const twist = ((Math.imul(i, 1781) & 255) / 255 - 0.5) * 2.5 * rest * (1 - rest)
      target[4 * i] = x - (q & 65535) * scale + (q >>> 16) * twist
      target[4 * i + 1] = y - (q >>> 16) * scale - (q & 65535) * twist
      target[4 * i + 2] = scale
      target[4 * i + 3] = twist
    }
  }

  function level(now: number, before: number) {
    const n = counts[now] - counts[before]
    return Math.min(1, Math.sqrt((0.58 * n * bins) / (6 * total)))
  }
  function prelude(t: number, wheel = false) {
    const scoop = pickupLoad(t)
    if (scoop > 0) return { scoop, flow: 0, impact: 0, position: bowl.x / frameWidth }
    // A little of the bank crumbles back into the bowl behind the fingers.
    if (t >= pickupEnd && t < release) {
      const roll = 5 * (bowlProgress(t) - bowlProgress(Math.max(pickupEnd, t - 0.04)))
      return { scoop, flow: 0, impact: 0, roll, position: bowl.x / frameWidth }
    }
    if (t < release || t >= preparation) return { scoop, flow: 0, impact: 0 }
    const now = at(t, wheel),
      before = at(t - 6 * step, wheel)
    const flow = level(now.last, before.last)
    const impact = level(now.first, before.first)
    // As the stream dies away, the sound follows the residual motion
    // and the position of the banks that are still sliding on the glass.
    const tick = Math.max(0, (t - start) * recordHz)
    const index = Math.floor(tick)
    const a = kinetic[index],
      b = kinetic[index + 1] ?? a
    const roll = Math.min(1, (a.speed + (b.speed - a.speed) * (tick - index)) / 124)
    const centre = a.centre + (b.centre - a.centre) * (tick - index)
    const hand = flights[Math.min(bins - 1, now.last)].x
    const glass = flights[Math.min(bins - 1, now.first)].centre.x
    const weight = flow + 2 * impact + roll
    const x = weight ? (hand * flow + 2 * glass * impact + centre * roll) / weight : width / 2
    return { scoop, flow, impact, roll, position: 0.5 + (x - width / 2) / frameWidth }
  }
  return { at, counts, flights, prelude, hit, final, seed, motion }
}

export type PourFrame = ReturnType<ReturnType<typeof makeSupply>['at']>
export const transforms = () => new Float32Array(parcels * 4)

// The preview and exporter sample the same immutable simulation.
let cached: ReturnType<typeof makeSupply> | undefined
export function supplyForFilm() {
  return (cached ??= makeSupply())
}

import { schedule } from '../lightbox/changer.ts'
import { gestures } from '../lightbox/gesture.ts'
import { applyContact, grains } from '../lightbox/grains.ts'
import { drawHand, prepareHand, type HandOptions } from '../lightbox/handwork.ts'
import { mineral } from '../lightbox/mineral.ts'
import type { Guidance } from '../lightbox/photo.ts'
import { pourHeight } from '../lightbox/pivot.ts'
import { cell } from '../lightbox/pour.ts'
import { height, width, type Stroke } from '../lightbox/sand.ts'
import { clearTray, type Entrance, type Subject } from './continuity.ts'

type Bed = ReturnType<typeof grains>
type Reading = {
  fit: number; detail: number; continuity: number; kept: number; burst: number; duration: number
}
export type SceneHand = Pick<HandOptions, 'contrast' | 'seconds' | 'regions' | 'marks'> & {
  entrance: Entrance
  subject?: Subject
}
type Route = { entrance: Exclude<Entrance, 'auto'>; hand: Stroke[] }

// First protect the finished image and the weakest instant of the shared
// shape. Only reward a stronger gesture among similarly gentle entrances.
const legible = (r: Reading) => Math.min(r.fit, r.detail) >= 0.9
export function chooseEntrance<T extends Reading>(routes: T[]): T {
  const readable = routes.filter(legible)
  if (!readable.length) return routes.reduce((a, b) => a.fit >= b.fit ? a : b)
  const shape = Math.max(...readable.map(r => r.continuity))
  const shared = readable.filter(r => r.continuity >= shape - 0.08)
  const kept = Math.max(...shared.map(r => r.kept))
  const options = shared.filter(r => r.kept >= kept - 0.1)
  const strength = (r: Reading) => r.burst / Math.sqrt(Math.max(0.01, r.duration))
  return options.reduce((a, b) => strength(a) >= strength(b) ? a : b)
}

// Pool the solver's occupancy buckets into twelve-pixel patches. Include
// the partial column at the right edge. No paint or canvas in the worker.
const size = 3 * cell, cols = Math.ceil(width / size), rows = Math.ceil(height / size)
function plate(bed: Bed) {
  const out = new Float32Array(cols * rows)
  for (let y = 0, i = 0; y < height; y += cell) {
    const row = Math.floor(y / size) * cols
    for (let x = 0; x < width; x += cell) out[row + Math.floor(x / size)] += bed.loads[i++]
  }
  for (let i = 0; i < out.length; i++) {
    const area = Math.min(size, width - i % cols * size) * size
    out[i] = 1 - Math.exp(-mineral.river.extinction[1] * out[i] / area)
  }
  return out
}

function overlap(a: Float32Array, b: Float32Array, mask?: Uint8Array) {
  let shared = 0, total = 0
  for (let i = 0; i < a.length; i++) if (!mask || mask[i]) {
    shared += Math.min(a[i], b[i])
    total += a[i] + b[i]
  }
  return total ? 2 * shared / total : 1
}

// Find a concentration of sand that belongs to both pictures. Without a
// common patch, check detail at the strongest part of the incoming drawing.
function anchor(before: Float32Array, target: Float32Array) {
  const radius = width * 0.12, reach = Math.ceil(radius / size)
  let best = -1, cx = 0, cy = 0
  const shared = target.map((v, i) => Math.min(v, before[i]))
  const common = shared.reduce((a, b) => a + b, 0) > 4
  const weight = common ? shared : target
  for (let y = 0; y < rows; y += 3) for (let x = 0; x < cols; x += 3) {
    let score = 0
    for (let v = Math.max(0, y - reach); v <= Math.min(y + reach, rows - 1); v++)
      for (let u = Math.max(0, x - reach); u <= Math.min(x + reach, cols - 1); u++) {
        const d = ((x - u) ** 2 + (y - v) ** 2) * size ** 2 / radius ** 2
        if (d < 1) score += weight[v * cols + u] * (1 - d)
      }
    if (score > best) {
      best = score
      cx = x
      cy = y
    }
  }
  const subject = { x: (cx + 0.5) * size / width * 100, y: (cy + 0.5) * size / height * 100, radius: 12 }
  const mask = Uint8Array.from(target, (_, i) =>
    Number(Math.hypot(i % cols - cx, Math.floor(i / cols) - cy) * size <= radius))
  return { subject, mask, common }
}

function play(bed: Bed, hand: Stroke[]) {
  const { samples } = gestures(hand)
  for (let i = 0; i < samples.length; i++) applyContact(bed, samples[i], samples[i - 1])
}

// Use the same contacts and natural sleeve clock as the film. Before the
// first new pour the active population counts only original grains.
function measure(bed: Bed, before: Float32Array, target: Float32Array, mask: Uint8Array,
  route: Route, final?: Float32Array) {
  bed.reset()
  const start = bed.count
  const { samples } = gestures(route.hand)
  const { end } = schedule(samples, 'sleeve', pourHeight)
  const history = [before]
  let burst = 0, continuity = 1, i = 0
  const pour = samples.findIndex(s => s.action === 'pour')
  const stop = pour < 0 ? samples.length : pour
  for (let t = samples[0]?.t; i < stop; t += 0.25) {
    while (i < stop && samples[i].t <= t) {
      applyContact(bed, samples[i], samples[i - 1])
      i++
    }
    const frame = plate(bed)
    continuity = Math.min(continuity, overlap(before, frame, mask))
    let change = 0
    for (let k = 0; k < frame.length; k++) change += Math.abs(frame[k] - history[0][k])
    burst = Math.max(burst, change / frame.length)
    if (history.length === 4) history.shift()
    history.push(frame)
  }
  const kept = bed.count / start
  if (!final) {
    for (; i < samples.length; i++) applyContact(bed, samples[i], samples[i - 1])
    final = plate(bed)
  }
  return { ...route, fit: overlap(final, target), detail: overlap(final, target, mask),
    kept, continuity, burst, duration: end }
}

// The worker owns one continuous tray. Rehearse on a reusable private copy
// of the settled scene, then advance the real tray only by the winning marks.
export function planEntrance(pixels: Uint8ClampedArray, options: SceneHand, guidance: Guidance | undefined, bed: Bed): Route {
  const drawing = prepareHand(pixels, options, guidance)
  const { entrance, subject } = options
  if (entrance !== 'auto' || !bed.count) {
    const previous = entrance === 'isolate' ? clearTray(subject ?? { x: 50, y: 50, radius: 15 }) : []
    const { strokes } = drawHand(drawing, { ...options, previous, clear: entrance === 'clear', preserve: true }, bed)
    return { entrance: entrance === 'auto' ? 'carry' : entrance, hand: previous.concat(strokes) }
  }

  const trial = grains(width, height, bed.settledSeed())
  const before = plate(trial)
  function draw(previous: Stroke[]) {
    trial.reset()
    const { strokes } = drawHand(drawing, { ...options, previous, preserve: true }, trial)
    return previous.concat(strokes)
  }
  // A clean redraw establishes what this picture can look like in sand
  // at this time budget, including any hand-drawn finishing marks.
  const clear = draw(clearTray(undefined, 110, 6))
  const target = plate(trial)
  const { mask, subject: patch, common } = anchor(before, target)
  const readings = [measure(trial, before, target, mask, { entrance: 'clear', hand: clear }, target)]
  const carry = draw([])
  if (carry.length) {
    readings.push(measure(trial, before, target, mask, { entrance: 'carry', hand: carry }, plate(trial)))
    // Open a wider path along the same early sweeps. Its altered footprint
    // must pass the same final-image and protected-detail tests.
    const firstPour = carry.findIndex(s => s.action === 'pour')
    const broad = carry.map((s, i) => (firstPour < 0 || i < firstPour) && s.action === 'lift' && s.radius < 110
      ? { ...s, radius: Math.min(110, s.radius * 1.5) } : s)
    if (broad.some((s, i) => s !== carry[i]))
      readings.push(measure(trial, before, target, mask, { entrance: 'carry', hand: broad }))
  }
  if (common) {
    trial.reset()
    const useful = clearTray(patch).filter(stroke => {
      const n = trial.count
      play(trial, [stroke])
      return n - trial.count >= bed.count * 0.002
    })
    if (useful.length) {
      // Reuse a legible drawing when trying a different entrance. If the
      // old setting spoiled the image, replan from the isolated patch.
      if (readings.some(r => r.entrance === 'carry' && legible(r))) {
        const hand = useful.concat(carry)
        readings.push(measure(trial, before, target, mask, { entrance: 'isolate', hand }))
      } else {
        const hand = draw(useful)
        readings.push(measure(trial, before, target, mask, { entrance: 'isolate', hand }, plate(trial)))
      }
    }
  }
  const winner = chooseEntrance(readings)
  play(bed, winner.hand)
  return { entrance: winner.entrance, hand: winner.hand }
}

import { schedule } from '../tools/changer.ts'
import { gestures } from '../tools/gesture.ts'
import { applyContact, bareSeed, grains } from '../sand/grains.ts'
import { drawHand, prepareHand, type HandOptions } from './handwork.ts'
import { mineral } from '../sand/mineral.ts'
import type { Guidance } from './guidance.ts'
import { pourHeight } from '../robot/pivot.ts'
import { cell } from '../sand/pour.ts'
import { height, width, type Stroke } from '../sand/sand.ts'
import { clearTray, type Entrance, type Subject } from './continuity.ts'

type Bed = ReturnType<typeof grains>
type Reading = {
  fit: number; detail: number; continuity: number; kept: number; burst: number; duration: number
}
export type SceneHand = Pick<HandOptions, 'orbit' | 'fidelity' | 'contrast' | 'seconds' | 'regions' | 'marks' | 'before'> & {
  entrance: Entrance
  subject?: Subject
}
type Route = { entrance: Exclude<Entrance, 'auto'>; hand: Stroke[] }
export type RevisedHand = Pick<SceneHand, 'contrast' | 'regions' | 'marks'>

// Both readings of a scene start with precisely the same grains, fitted
// pictures and local analysis. Until selected, a redraw has its own tray.
export function storyboardTray() {
  let bed = grains(width, height, bareSeed())
  let before: Uint8ClampedArray | undefined
  let revision: Bed | undefined
  let pending: {
    seed: ReturnType<Bed['settledSeed']>
    pixels: Uint8ClampedArray
    options: SceneHand
    guidance?: Guidance
  } | undefined
  function draw(tray: Bed, pixels: Uint8ClampedArray, options: SceneHand, guidance?: Guidance) {
    const route = planEntrance(pixels, options, guidance, tray)
    return { ...route, surface: { coverage: tray.coverage, loads: tray.loads } }
  }
  return {
    advance(pixels: Uint8ClampedArray, hand: SceneHand, guidance?: Guidance, review = false) {
      const options = { ...hand, before }
      pending = review ? { seed: bed.settledSeed(), pixels, options, guidance } : undefined
      revision = undefined
      const result = draw(bed, pixels, options, guidance)
      before = pixels
      return result
    },
    redraw(changes: RevisedHand) {
      if (!pending) throw Error('No scene awaiting a redraw.')
      const { seed, pixels, options, guidance } = pending
      pending = undefined
      const trial = grains(width, height, seed)
      const result = draw(trial, pixels, { ...options, ...changes }, guidance)
      revision = trial
      return result
    },
    select(redrawn: boolean) {
      if (redrawn && revision) bed = revision
      pending = revision = undefined
    },
  }
}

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
  return Uint8Array.from(target, (_, i) =>
    Number(Math.hypot(i % cols - cx, Math.floor(i / cols) - cy) * size <= radius))
}

function play(bed: Bed, hand: Stroke[]) {
  const { samples } = gestures(hand)
  for (let i = 0; i < samples.length; i++) applyContact(bed, samples[i], samples[i - 1])
}

// Use the same contacts and natural sleeve clock as the film. Before the
// first new pour the active population counts only original grains.
function measure(bed: Bed, before: Float32Array, target: Float32Array, mask: Uint8Array,
  route: Route, final: Float32Array) {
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
  return { ...route, fit: overlap(final, target), detail: overlap(final, target, mask),
    kept, continuity, burst, duration: end }
}

// The worker owns one continuous tray. Rehearse on a reusable private copy
// of the settled scene, then advance the real tray only by the winning marks.
export function planEntrance(pixels: Uint8ClampedArray, options: SceneHand, guidance: Guidance | undefined, bed: Bed): Route {
  const { entrance, subject } = options
  const continuous = options.orbit || options.fidelity
  // A cleared patch has to be drawn again even when its source pixels
  // are unchanged. Only an uninterrupted bed can use the alignment.
  const cleared = entrance === 'clear' || entrance === 'isolate'
  // A storyboard can lift excess shading from the last scene. Simple
  // shapes still travel on the blade with their original grains.
  const drawing = prepareHand(pixels, cleared ? { ...options, before: undefined } : options, guidance, 'storyboard')
  // An entirely white card asks for bare glass, including at the rim.
  if ((continuous || entrance === 'auto') && bed.count && !options.marks?.length && drawing.luma.every(t => t === 1)) {
    const hand = clearTray(undefined, 110, 6)
    play(bed, hand)
    return { entrance: 'clear', hand }
  }

  if (continuous || entrance !== 'auto' || !bed.count) {
    const previous = entrance === 'isolate' ? clearTray(subject ?? { x: 50, y: 50, radius: 15 }) : []
    const { strokes } = drawHand(drawing, { ...options, previous, clear: entrance === 'clear' }, bed)
    const hand = previous.concat(strokes)
    // Even a repeated card needs a last contact to carry its title and hold.
    // A closed suction tip leaves both the grains and their random state alone.
    if (continuous && !hand.length)
      hand.push({ action: 'lift', tool: 'finger', pressure: 0, radius: 4, points: [[width / 2, 0]] })
    return { entrance: entrance === 'auto' ? 'carry' : entrance, hand }
  }
  // For a local edit the unaltered surroundings are part of the drawing.
  // Only consider reworking the whole field when a substantial area changes.
  const { changed } = drawing
  if (!changed || changed.reduce((n, v) => n + v, 0) < changed.length / 6) {
    return { entrance: 'carry', hand: drawHand(drawing, options, bed).strokes }
  }

  // A clean redraw gives the comparison its target, never its strokes.
  // Both candidates must carry the actual grains into the new drawing.
  const full = { ...drawing, prior: undefined, changed: undefined }
  const reference = grains(width, height, bareSeed())
  drawHand(full, options, reference)
  const target = plate(reference)
  const trial = grains(width, height, bed.settledSeed())
  const before = plate(trial)
  const mask = anchor(before, target)
  const readings = []
  for (const route of [drawing, full]) {
    trial.reset()
    const { strokes: hand } = drawHand(route, options, trial)
    if (hand.length) readings.push(measure(trial, before, target, mask, { entrance: 'carry', hand }, plate(trial)))
  }
  if (!readings.length) return { entrance: 'carry', hand: [] }
  const winner = chooseEntrance(readings)
  play(bed, winner.hand)
  return { entrance: winner.entrance, hand: winner.hand }
}

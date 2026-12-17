import type { Material } from '../sand/material.ts'

// Glass coordinates. River starts under the fixed pickup pointer.
export const order: Material[] = [
  'ivory', 'marble', 'desert', 'coral', 'garnet', 'quartz', 'river', 'gravel', 'basalt', 'starry',
]
export const turntable = { x: 290, y: -333, orbit: 185, radius: 251 }
export const dishRadius = 51
const step = 2 * Math.PI / order.length
const home = (kind: Material) => (order.indexOf(kind) - order.indexOf('river')) * step
export function bowlAt(kind: Material, angle = 0) {
  const a = home(kind) + angle
  return { x: turntable.x + turntable.orbit * Math.sin(a), y: turntable.y + turntable.orbit * Math.cos(a) }
}
export const pickup = bowlAt('river')
export type Bowls = { levels: Levels; angle: number }
// Same dose units as gestures (flow times swept area).
export const capacity = 120000
export type Levels = Record<Material, number>
export const fullBowls = (): Levels => Object.fromEntries(order.map(k => [k, 0])) as Levels
export type Refill = {
  material: Material
  start: number
  end: number
  amount: number
  held: number
  dose: number
  removed: Levels
}

// Each operation records its starting inventory. Seeking never consumes
// sand, including when scrubbing backwards through a partial return.
export function reservoir() {
  const rotations: { start: number; end: number; from: number; delta: number }[] = []
  let heading = 0
  function rotate(kind: Material, start: number) {
    const target = -home(kind) - heading
    const delta = Math.atan2(Math.sin(target), Math.cos(target))
    if (Math.abs(delta) < 1e-8) return 0
    const duration = 0.38 + 0.22 * Math.abs(delta) / step
    rotations.push({ start, end: start + duration, from: heading, delta })
    heading += delta
    return duration
  }
  function angleAt(t: number) {
    let lo = 0, hi = rotations.length
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (rotations[mid].start <= t) lo = mid + 1
      else hi = mid
    }
    const spin = rotations[lo - 1]
    if (!spin) return 0
    const u = Math.min(1, (t - spin.start) / (spin.end - spin.start))
    return spin.from + spin.delta * u * u * (3 - 2 * u)
  }
  const visits: Refill[] = []
  const removed = fullBowls()
  const stock = fullBowls()
  let material: Material | undefined
  let held = 0
  function record(kind: Material, start: number, end: number, amount: number, dose: number) {
    visits.push({ material: kind, start, end, amount, dose, held, removed: { ...removed } })
    removed[kind] += amount
    stock[kind] = Math.max(stock[kind], removed[kind])
    held += amount
    material = kind
  }
  function at(t: number, dose: number) {
    let low = 0, high = visits.length
    while (low < high) {
      const mid = (low + high) >>> 1
      if (visits[mid].start <= t) low = mid + 1
      else high = mid
    }
    const visit = visits[low - 1]
    const angle = angleAt(t)
    const levels = fullBowls()
    if (!visit) return { levels, angle, held: 0, material: visits[0]?.material }
    const u = Math.min(1, (t - visit.start) / (visit.end - visit.start))
    const change = visit.amount * u * u * (3 - 2 * u)
    for (const key of Object.keys(levels) as Material[]) {
      const taken = visit.removed[key] + (key === visit.material ? change : 0)
      // Keep a bed under the inlet even at the deepest scoop.
      levels[key] = taken / (stock[key] + capacity * 0.35)
    }
    const remaining = visit.held + change - Math.max(0, dose - visit.dose)
    return { levels, angle, held: Math.max(0, Math.min(1, remaining / capacity)), material: visit.material }
  }
  return {
    visits, record, at, rotate, rotations, angleAt,
    get material() { return material },
    get held() { return held },
    dispense(amount: number) { held -= amount },
  }
}

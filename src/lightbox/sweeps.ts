import { bladeEdge, rollBlade } from '../engine/blade.ts'
import { wakeSteps, type Sweep } from '../engine/tray.ts'
import { bearing, type gestures } from './gesture.ts'
import { teeth, tine } from './tips.ts'

type Samples = ReturnType<typeof gestures>['samples']

export const settlingTime = 0.24
// A mark without its own clock throws sand as far as a steady pass.
const plain = 675

function interpolate(a: Sweep['a'], b: Sweep['b'], u: number) {
  return { x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, r: a.r + (b.r - a.r) * u }
}

function intervals(a: Sweep['a'], b: Sweep['b']) {
  return Math.ceil(Math.max(1, Math.hypot(b.x - a.x, b.y - a.y) / 10, Math.abs(b.r - a.r) / 6))
}

// The physics path is sampled in space. Retiming a movie, changing the
// preview frame rate or seeking over a pause runs the same sequence of
// solves. Time only decides how much of that sequence has been seen.
export function sweeps(samples: Samples, drawing = false) {
  const steps: (Sweep | null)[] = []
  const times: number[] = []
  const rests: number[] = []
  for (let first = 0; first < samples.length;) {
    let end = first
    while (end + 1 < samples.length && !samples[end + 1].start) end++
    const start = samples[first]
    const { tool, pressure } = start
    const live = drawing && end === samples.length - 1
    if (live && (start.tip === 'rake' || tool !== 'finger') && first === end) break
    // Keep simultaneous teeth adjacent on the solver clock. Seek always
    // commits a whole group, never a partially drawn rake.
    function advance(a: Samples[number], b: Samples[number]) {
      if (tool === 'palm') {
        rollBlade(a, b, (from, to, u) => {
          steps.push({ a: from, b: to, tool, angle: to.angle ?? 0, gather: b.gather,
            ...(b.velocity === undefined ? { pressure, velocity: plain } : { pressure: to.pressure, velocity: to.velocity }) })
          times.push(a.t + (b.t - a.t) * u)
        }, Math.max(1, Math.min(10, 0.28 * b.r) / bladeEdge(b.r)))
        return
      }
      function emit(from: Sweep['a'], to: Sweep['b'], u: number) {
        const step: Sweep = { a: from, b: to, tool, pressure, angle: tool === 'blend' ? b.heading + Math.PI / 2 : bearing(to.x, to.y) }
        if (b.velocity !== undefined) {
          step.velocity = b.velocity
          step.pressure = a.pressure + (b.pressure - a.pressure) * u
        }
        steps.push(step)
        times.push(u === 1 ? b.t : a.t + (b.t - a.t) * u)
      }
      // Most stylus moves already fit in one step. Keep the two original
      // contacts in that case and avoid allocations while drawing.
      if (a.tip !== 'rake' && intervals(a, b) === 1) return emit(a, b, 1)
      const traces = a.tip === 'rake' ? teeth.map((i) => ({ p: tine(a, i), q: tine(b, i) })) : [{ p: a, q: b }]
      let count = 1
      for (const { p, q } of traces) count = Math.max(count, intervals(p, q))
      for (let j = 1; j <= count; j++) {
        const u = j / count
        for (const { p, q } of traces) {
          const from = j === 1 ? p : interpolate(p, q, (j - 1) / count)
          const to = j === count ? q : interpolate(p, q, u)
          emit(from, to, u)
        }
      }
    }
    advance(start, start)

    // Keep sharp corners. Combine very close samples on a straight path,
    // and subdivide a large palm's travel to keep each push short.
    let a = start
    for (let i = first + 1; i <= end; i++) {
      const b = samples[i]
      const d = Math.hypot(b.x - a.x, b.y - a.y)
      const spacing = Math.min(5, Math.max(1.8, 0.75 * b.r))
      if (
        b.velocity === undefined &&
        d < spacing &&
        Math.abs(b.r - a.r) < 1 &&
        (i < end || live) &&
        (a.tip !== 'rake' || Math.abs(a.heading - b.heading) * a.r < 0.6)
      ) {
        if (i === end) continue
        const c = samples[i + 1]
        const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
        if (Math.abs(cross) < Math.hypot(c.x - a.x, c.y - a.y) * 0.6) continue
      }
      advance(a, b)
      a = b
    }
    // Let the last bank settle while the hand travels. An unfinished
    // pointer stroke can still grow, so defer its tail until release.
    if (!live) {
      const t = samples[end].t
      const gap = Math.min(settlingTime, (samples[end + 1]?.t ?? Infinity) - t)
      for (let j = 1; j < wakeSteps; j++) {
        steps.push(null)
        times.push(t + (gap * j) / wakeSteps)
      }
      if (steps.length - (rests.at(-1) ?? 0) >= 150) rests.push(steps.length)
    }
    first = end + 1
  }
  return { steps, times, rests }
}

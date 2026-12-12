import { wakeSteps, type Sweep } from '../engine/tray.ts'
import { armAngle, type gestures } from './gesture.ts'

type Samples = ReturnType<typeof gestures>['samples']

export const settlingTime = 0.24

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
    steps.push({ a: start, b: start, tool, pressure, angle: armAngle(start.x, start.y) })
    times.push(start.t)
    const live = drawing && end === samples.length - 1

    // Keep sharp corners. Combine very close samples on a straight path,
    // and subdivide a large palm's travel to keep each push short.
    let a = start
    for (let i = first + 1; i <= end; i++) {
      const b = samples[i]
      const d = Math.hypot(b.x - a.x, b.y - a.y)
      const spacing = Math.min(5, Math.max(1.8, 0.75 * b.r))
      if (d < spacing && Math.abs(b.r - a.r) < 1 && (i < end || live)) {
        if (i === end) continue
        const c = samples[i + 1]
        const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x)
        if (Math.abs(cross) < Math.hypot(c.x - a.x, c.y - a.y) * 0.6) continue
      }
      const count = Math.ceil(Math.max(1, d / 10, Math.abs(b.r - a.r) / 6))
      let previous: Sweep['a'] = a
      for (let j = 1; j <= count; j++) {
        const u = j / count
        const next =
          j === count
            ? b
            : {
                x: a.x + (b.x - a.x) * u,
                y: a.y + (b.y - a.y) * u,
                r: a.r + (b.r - a.r) * u,
              }
        steps.push({ a: previous, b: next, tool, pressure, angle: armAngle(next.x, next.y) })
        times.push(a.t + (b.t - a.t) * u)
        previous = next
      }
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

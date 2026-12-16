import { recognition } from './recognition.ts'
import type { Subject } from './story.ts'
import { supplyForFilm } from './deposition.ts'
import type { Contact } from './gesture.ts'
import { applyContact, bareSeed, grains } from './grains.ts'
import type { Clock } from './pivot.ts'
import { height, width } from './sand.ts'
import { landings } from './throw.ts'

// Rehearse once on a private bed. Compare transmitted light in 4×4 patches,
// including grains still rolling from a throw. Only revisit dirty patches.
// The prepared opening runs in real time, so start with its settled bed.
export function sandChange(samples: Contact[], { duration, firstContact }: Clock, bare: boolean,
  scenes: { until: number; subject?: Subject }[] = [], subject?: Subject) {
  const scan = recognition(duration, scenes, subject)
  const bed = grains(width, height, bare ? bareSeed() : supplyForFilm().seed)
  const impacts = landings(samples)
  const previous = new Float32Array(width * height / 16)
  const seen = new Uint8Array(previous.length)
  const frames = Math.ceil(duration * 20)
  const dt = duration / frames
  const amount = [], fresh = [], cleared = []
  let next = 0
  for (let frame = -1; frame <= frames; frame++) {
    const time = frame * dt - firstContact
    while (next < samples.length && (impacts[next]?.at ?? samples[next].t) <= time) {
      applyContact(bed, samples[next], samples[next - 1], impacts[next])
      next++
    }
    let area = 0, untouched = 0, lightened = 0
    bed.expose(time, () => {
      const { left, right, top, bottom } = bed.bounds()
      const mass = bed.coverage
      for (let y = top & ~3; y < bottom; y += 4) {
        for (let x = left & ~3; x < right; x += 4) {
          const cell = (y * width / 4 + x) / 4
          let sum = 0
          for (let i = y * width + x; i < (y + 4) * width + x; i += width)
            sum += mass[i] + mass[i + 1] + mass[i + 2] + mass[i + 3]
          // Fixed-point coverage has 256 units per grain.
          const light = Math.fround(Math.exp(-1.09 * sum / (16 * 256)))
          scan.patch(cell, light)
          const delta = light - previous[cell]
          previous[cell] = light
          if (frame < 0 || Math.abs(delta) <= 0.035) continue
          area += Math.abs(delta)
          if (!seen[cell]) untouched += Math.abs(delta)
          if (delta > 0) lightened += delta
          seen[cell] = 1
        }
      }
    })
    scan.expose(frame, frames)
    if (frame >= 0) {
      amount.push(Math.round(area * 16))
      fresh.push(Math.round(untouched * 16))
      cleared.push(Math.round(lightened * 16))
    }
  }
  return { dt, amount, fresh, cleared, reveals: scan.reveals }
}

export type SandChange = ReturnType<typeof sandChange>

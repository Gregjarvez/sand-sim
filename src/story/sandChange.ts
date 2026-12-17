import { recognition } from './recognition.ts'
import type { Subject } from './story.ts'
import { supplyForFilm } from '../tools/deposition.ts'
import type { Contact } from '../tools/gesture.ts'
import { applyContact, bareSeed, grains } from '../sand/grains.ts'
import type { Clock } from '../robot/pivot.ts'
import { height, width, type Stroke } from '../sand/sand.ts'
import { landings } from '../tools/throw.ts'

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

// Reopening a long storyboard should not have to move millions of grains
// before the first frame. Save light changes and recognition times only.
// The picture and the export still come from playing the marks.
export function scanKey(strokes: Stroke[], samples: Contact[], clock: Clock) {
  // The stroke controls determine contact. The start times also account
  // for changes to the machine, refills and pauses. Bump the first field
  // when the contact model changes.
  const input = JSON.stringify([1, clock.duration, clock.firstContact, strokes, samples.filter(s => s.start).map(s => s.t)])
  let key = 2166136261
  for (let i = 0; i < input.length; i++) key = Math.imul(key ^ input.charCodeAt(i), 16777619)
  return key
}

export function readScan(scan: SandChange, duration: number) {
  const n = Math.ceil(duration * 20)
  if (scan?.dt !== duration / n || !Array.isArray(scan.reveals)) return
  if (!scan.reveals.every(r => r && [r.first, r.outline, r.detail ?? r.outline, r.until]
    .every(x => Number.isFinite(x) && x >= 0 && x <= 1))) return
  if ([scan.amount, scan.fresh, scan.cleared].every(a => Array.isArray(a) && a.length === n + 1 &&
    a.every(x => Number.isFinite(x) && x >= 0 && x <= width * height))) return scan
}

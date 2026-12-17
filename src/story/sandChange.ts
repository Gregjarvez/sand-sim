import { contactMap, type Contacts } from './cut.ts'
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

// The same marks on a new clock, after a hold or a title changed. The sand
// moves as it did, so shift what was seen instead of moving it all again.
export function retimeScan(scan: SandChange, before: Contacts, after: Contacts): SandChange {
  const back = contactMap(after, before, { pause: 'start' }), forth = contactMap(before, after, { pause: 'start' })
  const frames = Math.ceil(after.duration * 20), dt = after.duration / frames, last = scan.amount.length - 1
  function shift(values: number[]) {
    const sums = [0]
    for (const value of values) sums.push(sums[sums.length - 1] + value)
    const until = (frame: number) => {
      if (frame < 0) return 0
      const at = Math.min(last, back(frame / frames) * last), i = Math.floor(at)
      return sums[i + 1] + (at - i) * (sums[i + 2] ?? sums[i + 1]) - (at - i) * sums[i + 1]
    }
    return Array.from({ length: frames + 1 }, (_, frame) => Math.max(0, Math.round(until(frame) - until(frame - 1))))
  }
  return {
    dt, amount: shift(scan.amount), fresh: shift(scan.fresh), cleared: shift(scan.cleared),
    reveals: scan.reveals.map(r => ({
      ...r, first: forth(r.first), outline: forth(r.outline), until: forth(r.until),
      ...(r.detail === undefined ? {} : { detail: forth(r.detail) }),
    })),
  }
}

// Labels and holds do not touch the sand.
const labels = new Set(['scene', 'hold', 'brief', 'composition', 'board', 'sceneSubject'])
export const sameMarks = (a: Stroke[], b: Stroke[]) => a.length === b.length && a.every((stroke, i) => {
  const other = b[i]
  return stroke === other || stroke.points === other.points && [...new Set([...Object.keys(stroke), ...Object.keys(other)])]
    .every(key => labels.has(key) || stroke[key as keyof Stroke] === other[key as keyof Stroke])
})

// Reopening a long storyboard should not have to move millions of grains
// before the first frame. Save light changes and recognition times only.
// The picture and the export still come from playing the marks.
export function scanKey(strokes: Stroke[], samples: Contact[], clock: Clock) {
  // The stroke controls determine contact. The start times also account
  // for changes to the machine, refills and pauses. Bump the first field
  // when the contact model changes.
  const input = JSON.stringify([2, clock.duration, clock.firstContact, strokes, samples.filter(s => s.start).map(s => s.t)])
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

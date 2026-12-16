import { width, height } from '../sand/sand.ts'
import type { Subject } from './story.ts'

// Times are fractions of the source film, before speed ramps or acting holds.
export type Recognition = { first: number; until: number; outline: number; detail?: number }
const columns = width / 4, rows = height / 4
type Exposure = { at: number; edits: Uint32Array }
const local = (v: Uint8Array, k: number) =>
  v[k] - (v[k - 5] + v[k + 5] + v[k - 5 * columns] + v[k + 5 * columns]) / 4
const inside = (box: number[], x: number, y: number) =>
  x >= box[0] && x < box[2] && y >= box[1] && y < box[3]

// Without a registered photo, the final tenth of the new marks supplies the
// detail. Count patches by when they settled, ignoring faint rolling grains.
function lateMarks(base: Uint8Array, end: Uint8Array, tape: Exposure[]) {
  const late = new Uint8Array(base.length)
  let count = 0
  for (let k = 0; k < end.length; k++) if (Math.abs(end[k] - base[k]) >= 24) count++
  let remaining = Math.ceil(count / 10)
  const now = base.slice()
  const last = new Int32Array(base.length)
  for (const [i, { edits }] of tape.entries()) {
    for (const edit of edits) {
      const k = edit >> 8, value = edit & 255
      if (Math.abs(value - now[k]) >= 9) last[k] = i
      now[k] = value
    }
  }
  const histogram = new Int32Array(tape.length)
  for (let k = 0; k < end.length; k++) if (Math.abs(end[k] - base[k]) >= 24) histogram[last[k]]++
  let from = histogram.length
  while (remaining > 0 && from) remaining -= histogram[--from]
  for (let k = 0; k < end.length; k++)
    if (last[k] >= from && Math.abs(end[k] - base[k]) >= 24) late[k] = 1
  return late
}

// Credit only *new* contours and contrast with the target polarity. A
// drawing inherited unchanged from a previous scene contributes nothing.
function recognize(base: Uint8Array, end: Uint8Array, tape: Exposure[], duration: number,
  until: number, subject?: Subject): Recognition | undefined {
  const first = tape.find(e => e.edits.length)?.at
  if (first === undefined) return
  const late = !subject && lateMarks(base, end, tape)
  const body: number[] = [], detail: number[] = [], edges: number[] = [], keyEdges: number[] = [], tones: number[] = []
  let ink = 0, key = 0, outline = 0, fine = 0, contrast = 0
  for (let y = 5; y < rows - 5; y++) for (let x = 5; x < columns - 5; x++) {
    const k = y * columns + x
    const main = subject ? inside(subject.body, x * 4 + 2, y * 4 + 2) :
      late && !late[k] && !late[k - 5] && !late[k + 5] && !late[k - 5 * columns] && !late[k + 5 * columns]
    const small = subject ? inside(subject.key, x * 4 + 2, y * 4 + 2) : late && late[k]
    const change = Math.abs(end[k] - base[k])
    if (change >= 24) {
      if (main) { body.push(k); ink += change }
      if (small) { detail.push(k); key += change }
    }
    const tone = local(end, k), delta = tone - local(base, k)
    if (main && Math.abs(tone) > 32 && Math.abs(delta) > 32 && tone * delta > 0) {
      tones.push(k, delta)
      contrast += Math.abs(delta)
    }
    for (const offset of [3, 3 * columns]) {
      const a = k - offset, b = k + offset
      const gradient = end[a] - end[b], shift = gradient - (base[a] - base[b])
      if (Math.abs(gradient) < 42 || Math.abs(shift) < 42 || gradient * shift <= 0) continue
      if (main) { edges.push(a, b, shift); outline += Math.abs(shift) }
      if (small || (late && (late[a] || late[b]))) { keyEdges.push(a, b, shift); fine += Math.abs(shift) }
    }
  }
  if (ink < 120 * 255 || edges.length < 300 || !contrast || key < 32 * 255 || keyEdges.length < 90) return
  const now = base.slice()
  function fit(cells: number[], total: number) {
    let error = 0
    for (const k of cells) error += Math.abs(end[k] - now[k])
    return Math.max(0, 1 - error / total)
  }
  function alignment(lines: number[], total: number) {
    let credit = 0
    for (let i = 0; i < lines.length; i += 3) {
      const a = lines[i], b = lines[i + 1], goal = lines[i + 2]
      const actual = now[a] - now[b] - (base[a] - base[b])
      credit += Math.max(0, Math.abs(goal) - Math.abs(goal - actual))
    }
    return credit / total
  }
  function strength() {
    let credit = 0
    for (let i = 0; i < tones.length; i += 2) {
      const k = tones[i], goal = tones[i + 1]
      credit += Math.min(Math.abs(goal), Math.max(0, Math.sign(goal) * (local(now, k) - local(base, k))))
    }
    return credit / contrast
  }
  let shapeSince = Infinity, detailSince = Infinity
  let result: Recognition | undefined
  for (const { at, edits } of tape) {
    for (const edit of edits) now[edit >> 8] = edit & 255
    if (edits.length) {
      const fill = Math.round(100 * fit(body, ink))
      const line = fill >= 60 ? Math.round(100 * alignment(edges, outline)) : 0
      const tone = line >= 55 ? Math.round(100 * strength()) : 0
      shapeSince = tone >= 55 ? Math.min(shapeSince, at) : Infinity
      const ready = fill >= 84 && line >= 76 && tone >= 76 &&
        Math.round(50 * (fit(detail, key) + alignment(keyEdges, fine))) >= 90
      detailSince = ready ? Math.min(detailSince, at) : Infinity
    }
    if (!result && (at - shapeSince) * duration >= 0.2 - 1e-8) result = { first, until, outline: at }
    if (result && (at - detailSince) * duration >= 0.4 - 1e-8) return { ...result, detail: at }
  }
  return result
}

// Piggyback on the pacing rehearsal. Store only dirty patches, then discard
// each scene's tape as soon as its settled image is available.
export function recognition(duration: number, scenes: { until: number; subject?: Subject }[], subject?: Subject) {
  const light = new Uint8Array(columns * rows)
  const base = light.slice()
  const tape: Exposure[] = [], edits: number[] = []
  const reveals: Recognition[] = []
  let scene = 0
  return {
    reveals,
    patch(k: number, transmission: number) {
      const value = Math.round(transmission * 255)
      if (value !== light[k]) edits.push((k << 8) | value)
      light[k] = value
    },
    expose(frame: number, frames: number) {
      const until = scenes[scene]?.until ?? 1
      const finish = frame === frames || (until < 1 && (frame + 1) / frames >= until)
      if (frame >= 0 && !finish && frame % 2) return
      if (frame >= 0) tape.push({ at: frame / frames, edits: Uint32Array.from(edits) })
      edits.length = 0
      if (finish) {
        const region = scenes[scene]?.subject ?? (until === 1 ? subject : undefined)
        const cue = recognize(base, light, tape, duration, until, region?.body && region.key ? region : undefined)
        if (cue) reveals.push(cue)
        scene++
        tape.length = 0
      }
      if (finish || frame < 0) base.set(light)
    },
  }
}

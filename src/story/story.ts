import { actionCut, detail, hasChapters, inserts, working as toolWorking } from './actionCut.ts'
import { validBeats, type Beat } from '../robot/acting.ts'
import { reactions, type Reaction } from '../robot/scout.ts'
import { pours, tools, type Exchange, type Tool } from '../tools/changer.ts'
import type { Guidance } from '../photo/guidance.ts'
import { clamp, type Clock, type PivotPath } from '../robot/pivot.ts'
import { release, preparation, streamDuration } from '../tools/prelude.ts'
import { height, width, randomSource } from '../sand/sand.ts'

export const angles = [
  'Pickup',
  'Pour',
  'Tool',
  'Mica',
  'Arm',
  'Side',
  'Artwork',
  'Wide',
  'Detail',
  'Above',
  'Low',
  'Reveal',
] as const
export type Angle = (typeof angles)[number]
// How the operator carries the camera through the film.
export const moves = {
  still: 'Still',
  handheld: 'Handheld',
  push: 'Push in',
  arc: 'Arc',
} as const
export type Move = keyof typeof moves

export type Marker = {
  start: number
  name: Angle
  insert?: keyof typeof inserts
  pip?: Reaction
  acting?: Beat[]
  tool?: Tool
  move?: Move
  zoom?: number
  orbit?: number
  stop?: number
  // Generated markers share a camera until the user sets a cut or motion.
  continuous?: boolean
  blend?: number
  // Seconds to glide back into the Story camera after an insert. Unlike
  // blend, it leaves the shot on that camera.
  rejoin?: number
  // Adaptive shots follow the glass unless an explicit speed is set.
  adaptive?: boolean
  speed?: number
  volume?: number
  hue?: number
  brightness?: number
  // Left out of the film. The arm still draws it.
  out?: boolean
}
// The photo's subject and its key detail on the glass, as x0, y0, x1, y1
// in pixels. The reveal pushes in on them.
export type Subject = { body: number[]; key: number[] }
export type Story = { variation?: number; markers?: Marker[]; attention?: number[]; subject?: Subject }
export type Cue = Marker & { end: number }

// Keep a small registered map with the drawing. No model or source photo
// is needed for subsequent edits, reloads or export.
const columns = 34,
  rows = 21
const tileWidth = width / (2 * columns),
  tileHeight = height / (2 * rows)
export function attentionMap({ focus, contour }: Guidance) {
  const map = Array<number>(columns * rows).fill(0)
  for (let i = 0; i < focus.length; i++) {
    const x = i % (width / 2),
      y = Math.floor(i / (width / 2))
    const tile = Math.floor(y / tileHeight) * columns + Math.floor(x / tileWidth)
    map[tile] += (focus[i] * 0.65 + contour[i] * 0.35) / (tileWidth * tileHeight)
  }
  return map.map((v) => Math.round(255 * v))
}

export function readStory(data?: Story): Story {
  const attention = data?.attention
  const markers = data?.markers
  const valid =
    Array.isArray(markers) &&
    markers.length &&
    markers.some((m) => !m?.out) &&
    markers.every(
      (m, i) =>
        m &&
        angles.includes(m.name) &&
        (m.insert === undefined || (Object.hasOwn(inserts, m.insert) && inserts[m.insert] === m.name)) &&
        (m.acting === undefined || validBeats(m.acting)) &&
        (m.adaptive === undefined || typeof m.adaptive === 'boolean') &&
        (m.continuous === undefined || typeof m.continuous === 'boolean') &&
        (m.out === undefined || typeof m.out === 'boolean') &&
        (m.pip === undefined || Object.hasOwn(reactions, m.pip)) &&
        Number.isFinite(m.start) &&
        m.start < 1 &&
        (i ? m.start > markers[i - 1].start : m.start === 0) &&
        (!m.tool || Object.hasOwn(tools, m.tool)) &&
        (!m.move || ['still', 'push', 'arc', 'handheld'].includes(m.move)) &&
        [0.5, 0.75, 1, 1.5, 2].includes(m.speed ?? 1) &&
        (m.volume ?? 1) >= 0 &&
        (m.volume ?? 1) <= 1 &&
        [m.volume, m.brightness, m.hue, m.zoom, m.orbit, m.stop, m.blend, m.rejoin].every(
          (v) => v === undefined || Number.isFinite(v),
        ),
    )
  return {
    variation: Number.isSafeInteger(data?.variation) ? data?.variation : undefined,
    markers: valid ? markers : undefined,
    attention:
      Array.isArray(attention) && attention.length === columns * rows && attention.every(Number.isFinite)
        ? attention
        : undefined,
    subject: [data?.subject?.body, data?.subject?.key].every(
      box => Array.isArray(box) && box.length === 4 && box.every(Number.isFinite) && box[2] > box[0] && box[3] > box[1],
    ) ? data!.subject : undefined,
  }
}

export function followsStory(marker: Marker) {
  return marker.continuous === true && marker.move === undefined && marker.blend === undefined
}

export function glide(marker: Marker) {
  return followsStory(marker) ? marker.rejoin : marker.blend
}

export function cues(markers: Marker[]): Cue[] {
  return markers.map((marker, i) => ({ ...marker, end: markers[i + 1]?.start ?? 1 }))
}

const detailRest = 20

// Keep calm, unhurried spacing on long YouTube films while letting
// shorter vertical videos (TikTok/Reels/Shorts) breathe with two beats.
function restBetween(filmSeconds: number) {
  return filmSeconds >= 55 ? detailRest : Math.min(detailRest, Math.max(12, filmSeconds * 0.42))
}

// The artwork can hold indefinitely. Score only moments worth leaving it
// for, in screen seconds so a time-lapse doesn't compress a flurry of cuts.
function details(
  path: PivotPath,
  start: number,
  end: number,
  rate: number,
  attention: number[] | undefined,
  variation: number,
  removing: boolean,
  earliest: number,
  restSeconds: number,
  multiTool = false,
  linked = false,
) {
  const seconds = (end - start) * rate
  const fast = rate < 0.55
  if (seconds < (linked ? 4 : fast && multiTool ? 7 : 10)) return []
  const count = Math.round(seconds * 4)
  const step = seconds / count
  const time = (i: number) => i === count ? end : start + ((end - start) * i) / count
  const random = randomSource(Math.imul(variation, 2654435761) ^ Math.round(start * 1000))
  const samples = Array.from({ length: count * 3 }, (_, i) => {
    const p = path.spindle(time((i + 0.5) / 3))
    const tile =
      Math.floor(clamp(p.y / height, 0, 0.999) * rows) * columns +
      Math.floor(clamp(p.x / width, 0, 0.999) * columns)
    const focus = attention ? attention[tile] / 255 : 0.45
    return {
      x: p.x / width,
      y: p.y / height,
      focus,
      contact: Number(linked ? toolWorking(p) : !!(p.pressure || p.flow)),
      changing: Number(!!p.changer?.phase),
    }
  })
  // Reward a change of view when the tool lifts, lands or turns back.
  // A straight line continuing across the cut is hard to pick up again.
  const boundaries = Array.from({ length: count }, (_, i) => {
    if (!i) return 0
    const k = 3 * i
    const a = samples[k - 3], b = samples[k - 1], c = samples[k], d = samples[k + 2]
    if (b.contact !== c.contact) return 2
    if (Math.abs(b.focus - c.focus) > 0.3) return 1.5
    if (!b.contact) return 0.5
    const dx = b.x - a.x, dy = b.y - a.y, ex = d.x - c.x, ey = d.y - c.y
    const alignment = (dx * ex + dy * ey) / (Math.hypot(dx, dy, 0.005) * Math.hypot(ex, ey, 0.005))
    return -alignment
  })
  // Keep the best set of non-overlapping inserts. Skipping every
  // candidate costs nothing, including on a long, continuous sweep.
  type Insert = { from: number; to: number; score: number; previous?: Insert }
  const best: (Insert | undefined)[] = []
  const rest = Math.ceil(restSeconds / step)
  // Fast time-lapses and multi-tool studies cover more glass per screen second;
  // allow slightly broader passages so they still earn interspersed nozzle close-ups.
  const maxSpread = fast && multiTool ? 1.18 : multiTool ? 0.88 : fast ? 0.92 : 0.78
  const spreadWeight = fast && multiTool ? 0.35 : multiTool && !attention ? 0.65 : fast ? 0.65 : 1
  const minWork = fast && multiTool ? 0.35 : multiTool && !attention ? 0.55 : 0.65
  const edge = linked ? 1 : fast && multiTool ? 1.8 : attention ? 2.5 : 4
  const tail = linked ? 1 : fast && multiTool ? 1.8 : 4
  for (let i = 0; i < count; i++) {
    if (i * step < edge || time(i) < earliest) continue
    const previous = best[i - rest]
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity
    let focus = 0,
      contact = 0,
      changing = 0
    for (let j = i + 1; j <= count && (j - i) * step <= 3.5; j++) {
      const length = (j - i) * step
      for (let k = (j - 1) * 3; k < j * 3; k++) {
        const sample = samples[k]
        x0 = Math.min(x0, sample.x)
        x1 = Math.max(x1, sample.x)
        y0 = Math.min(y0, sample.y)
        y1 = Math.max(y1, sample.y)
        focus += sample.focus
        contact += sample.contact
        changing += sample.changing
      }
      // Leave a clean return to the picture before another event.
      // A last detail can cut directly to the finished artwork.
      const finish = j === count && end === path.lifted
      if (length < (linked ? 0.85 : 2.2) || (!finish && (count - j) * step < tail)) continue
      const n = (j - i) * 3
      const subject = focus / n, working = contact / n, swap = changing / n
      const spread = Math.hypot(x1 - x0, y1 - y0)
      if (working < minWork || spread > maxSpread || (linked && swap > 0) || (!fast && swap > 0.25)) continue
      const target = linked ? 1.1 : variation % 2 ? 2.25 : removing ? 3.25 : 2.35
      // On multi-tool drawings without a photo attention map, reward active nozzle
      // craft so tactile close-ups intersperse naturally between full-canvas views.
      const craft = attention ? 6 * (subject - 0.45) : multiTool ? (fast ? 0.9 : 0.72) : 0
      const score = boundaries[i] + (finish ? 1.2 : boundaries[j] * 0.5) +
        craft + working - (fast ? 0.6 : 1.8) * swap - spreadWeight * (spread + (x1 - x0)) -
        1.5 * (length - target) ** 2 + (variation ? random() - 0.5 : 0)
      if (score <= 0) continue
      const total = score + (previous?.score ?? 0)
      if (total > (best[j]?.score ?? 0)) best[j] = { from: time(i), to: time(j), score: total, previous }
    }
    if ((best[i]?.score ?? 0) > (best[i + 1]?.score ?? 0)) best[i + 1] = best[i]
  }
  const inserts = []
  for (let insert = best[count]; insert; insert = insert.previous) inserts.push(insert)
  return inserts.reverse()
}

export function openingShots(lead: number, duration: number, rate: number, pivot: boolean) {
  const markers: Marker[] = [{ name: 'Pickup', start: 0 }]
  const finish = lead - preparation + release + streamDuration
  let close = release
  if (rate * (finish - release) >= 8) {
    markers.push({ name: pivot ? 'Arm' : 'Side', start: release / duration })
    close = Math.max(release + (finish - release) * 0.42, finish - 2.7 / rate)
  }
  markers.push({ name: 'Pour', start: close / duration })
  return markers
}

export function direct(
  path: PivotPath,
  clock: Clock,
  seconds: number,
  pivot: boolean,
  attention?: number[],
  variation = 0,
  coversRack?: (event: Exchange) => boolean,
) {
  const { duration, firstContact, lead } = clock
  const rate = seconds / duration
  const markers: Marker[] = []
  const add = (time: number, name: Angle, tool?: Tool) => {
    if (time >= duration) return
    const start = time / duration
    if (markers.at(-1)?.start === start) markers.pop()
    const previous = markers.at(-1)
    if (previous?.name === name && previous.tool === tool) return
    if (previous?.name === 'Artwork' && name === 'Artwork') {
      // A hold across a swap no longer belongs to a single attachment.
      delete previous.tool
      return
    }
    markers.push({ start, name, tool })
  }
  if (lead) {
    markers.push(...openingShots(lead, duration, rate, pivot))
    if (!path.bounds()) {
      add(lead - preparation + release + streamDuration + 0.16, 'Reveal')
      return markers
    }
  }

  function work(start: number, end: number, tool?: Tool) {
    if (end - start <= 0) return
    add(start, 'Artwork', tool)
  }

  const transfers = clock.toolPlan?.exchanges ?? []
  if (transfers.length) {
    for (let i = 0; i < transfers.length; i++) {
      const event = transfers[i]
      if (!event.to) break
      const tool = event.to.attachment
      const depart = event.stops.at(-3)!
      let start = i ? firstContact + event.cleared : firstContact
      if (event.from?.parkedAt !== undefined) {
        const lift = firstContact + event.cleared
        if (!i) work(start, lift, event.from.attachment)
        add(lift, 'Reveal')
        start = firstContact + event.from.parkedAt + (event.from.hold ?? 0)
      }
      const next = transfers[i + 1]
      const end = next?.to ? firstContact + next.cleared : path.lifted
      const resume = firstContact + depart.t + 0.08
      if ((resume - start) * rate >= 0.65) {
        const previous = markers.at(-1)
        // Stay with the drawing through quick successive swaps, or when
        // the sockets are in view. Keep the first pickup and colour changes.
        const hold = previous?.name === 'Artwork' && event.from && event.from.parkedAt === undefined &&
          (!event.stops.some(s => s.phase === 'Dip') || event.from.material === event.to.material) &&
          ((start - previous.start * duration) * rate < 10 || coversRack?.(event))
        if (!hold) add(start, 'Tool', tool)
        work(resume, end, tool)
      } else work(start, end, tool)
    }
  } else work(lead ? firstContact : 0, path.lifted)
  add(path.lifted, 'Reveal')

  // Cover the work on the pivot arm with close-ups, also in a time-lapse
  // of up to five times. A faster one stays on the drawing as it emerges.
  if (pivot && rate >= 0.2 && transfers[0]?.stops.some(s => s.phase === 'Lock') && !clock.toolPlan?.bridge) {
    const cut = actionCut(markers, path, clock, rate, p => {
      if (!attention) return 0
      const tile = Math.floor(clamp(p.y / height, 0, 0.999) * rows) * columns +
        Math.floor(clamp(p.x / width, 0, 0.999) * columns)
      return attention[tile] / 255
    }, variation)
    // Keep the opening and chapter holds at their original lengths.
    for (const shot of cut)
      if (shot.start >= firstContact / duration && shot.name !== 'Reveal') shot.adaptive = true
    return cut
  }

  // In a time-lapse a full chapter can be shorter than the usual rest.
  // Pick a compact stretch of contact and slow only that insert so the
  // viewer can see the tool without fitting several orbits in one frame.
  const linked = pivot && rate < 0.55 && hasChapters(markers)
  const restSeconds = linked ? 6 : restBetween(seconds)
  let nextDetail = 0
  const expanded: Marker[] = []
  for (let i = 0; i < markers.length; i++) {
    const marker = markers[i]
    expanded.push(marker)
    if (marker.name !== 'Artwork') continue
    const start = marker.start * duration
    const end = (markers[i + 1]?.start ?? 1) * duration
    const removing = !!marker.tool && !pours(marker.tool)
    // Skip very short multi-tool holds (e.g. quick study exercises) so they stay unbroken.
    if (transfers.length > 1 && !marker.tool && (end - start) * rate < 13.5 && markers.length <= 3) continue
    for (const insert of details(path, start, end, rate, attention, variation, removing, nextDetail, restSeconds, transfers.length > 1, linked)) {
      const from = insert.from / duration
      if (expanded.at(-1)?.start === from) expanded.pop()
      // Merged Artwork stretches may span several attachments. Use the
      // working lens only when one tool owns the entire exposure.
      const exchange = linked && transfers.findLast(e => firstContact + e.end <= insert.from)
      const tool = exchange && exchange.to && !transfers.some(e =>
        firstContact + e.start < insert.to && firstContact + e.end > insert.from)
        ? exchange.to.attachment : undefined
      expanded.push({ start: from, name: 'Detail', tool: tool ?? marker.tool,
        ...(linked && { speed: 0.5 }), ...(tool && { insert: detail(tool) }) })
      if (insert.to < end) expanded.push({ start: insert.to / duration, name: 'Artwork', tool: marker.tool })
      nextDetail = insert.to + restSeconds / rate
    }
  }
  markers.splice(0, markers.length, ...expanded)
  if (pivot && path.scout && path.bounds()) directPip(markers, path, clock, rate, variation)
  return markers
}


// Place editable beats on the actual approach, a tricky passage and the
// retreat. A pause holds the existing source frame, including its sand.
function directPip(markers: Marker[], path: PivotPath, clock: Clock, rate: number, variation: number) {
  const { duration, firstContact, toolPlan } = clock
  function cue(time: number, beat: Omit<Beat, 'at'>) {
    const index = markers.findLastIndex(m => m.start <= time / duration)
    const marker = markers[index]
    if (!marker || time >= duration || marker.name === 'Detail' && marker.insert) return
    const end = markers[index + 1]?.start ?? 1
    const at = 100 * (time / duration - marker.start) / (end - marker.start)
    const beats = marker.acting ??= []
    if (at >= 100 || at <= (beats.at(-1)?.at ?? -1)) return
    if (beats.length < 4) beats.push({ ...beat, at })
    else if (marker.name === 'Artwork') {
      // Long, uninterrupted work can outlast the editor's four beats per
      // marker. Continue on the same boom and retain the exact pause times.
      for (const previous of beats) previous.at *= 100 / at
      markers.splice(index + 1, 0, { ...marker, start: time / duration, acting: [{ ...beat, at: 0 }] })
    }
  }

  const first = firstContact + (toolPlan?.exchanges[0]?.end ?? 0)
  cue(Math.max(0, first - 0.26), {
    reaction: 'curious', gesture: 'inspect', gaze: 'scan', ears: 'uneven',
    chirp: 'curious', pause: 0.72, seconds: 0.94,
  })

  // Choose on the film clock, keeping the same gestures on replay and
  // export. Longer drawings get more opportunities, spaced unevenly.
  const span = path.lastContact - first
  const random = randomSource(Math.round(span * 1000) + variation * 7919)
  const moments: Omit<Beat, 'at'>[] = [
    { reaction: 'curious', gesture: 'auto', gaze: 'scan', ears: 'uneven', chirp: 'curious', pause: 1.08, seconds: 1.08 },
    { reaction: 'blink', gesture: 'auto', gaze: 'camera', ears: 'perk', chirp: 'none', pause: 0.83, seconds: 0.83 },
    { reaction: 'nod', gesture: 'auto', gaze: 'sand', ears: 'auto', chirp: 'soft', pause: 0.8, seconds: 0.8 },
    { reaction: 'focus', gesture: 'inspect', gaze: 'sand', ears: 'twitch', chirp: 'none', pause: 0.95, seconds: 0.95 },
  ]
  let choice = 0, rest = 0
  for (let start = first; start < path.lastContact - 4 / rate;) {
    const left = path.lastContact - start
    const length = left * rate < 21 ? left : (11 + 5 * random()) / rate
    const target = start + length * (0.4 + 0.18 * random())
    let turn = start, best = -Infinity
    // React to a completed deposit while the face is visible.
    while (rest < path.rests.length && path.rests[rest] < start + length * 0.88) {
      const time = path.rests[rest++]
      if (time < start + length * 0.12) continue
      const shot = markers.findLast(m => m.start <= time / duration)
      if (shot?.name === 'Detail' && shot.insert) continue
      const score = (shot?.name === 'Detail' ? 0.18 : 0) - Math.abs(time - target) / length
      if (score > best) { best = score; turn = time }
    }
    // If the deposit was a close-up, let Mica react at the next lock
    // instead of pausing the sand with the face outside the frame.
    if (best === -Infinity) {
      const look = markers.find(m => m.insert === 'Mica looks' && m.start * duration >= start &&
        m.start * duration + 1.18 < start + length)
      if (look) { turn = look.start * duration + 1.18; best = 0 }
    }
    const deposit = best > -Infinity
    // For contact tools, look for a change of mind at a bend or lift.
    if (!deposit) for (let i = 0; i <= 48; i++) {
      const t = start + length * (0.26 + 0.42 * i / 48)
      const p = path.spindle(t)
      if (p.changer?.phase || p.flow || p.pickup || p.nozzle) continue
      const a = path.spindle(t - 0.17), b = path.spindle(t + 0.17)
      const dx = p.x - a.x, dy = p.y - a.y, ex = b.x - p.x, ey = b.y - p.y
      const score = -(dx * ex + dy * ey) / (Math.hypot(dx, dy, 12) * Math.hypot(ex, ey, 12))
        + (p.z > 10 ? 0.4 : 0)
      if (score > best) { best = score; turn = t }
    }
    if (best > -Infinity) {
      if (!deposit && start === first) {
        cue(turn, {
          reaction: 'focus', gesture: 'shy', gaze: 'sand', ears: 'twitch',
          chirp: 'nervous', pause: 0.43, seconds: 0.64,
        })
        cue(turn + Math.min(0.65, length * 0.12), {
          reaction: 'surprise', gesture: 'recoil', gaze: 'sand', ears: 'perk',
          chirp: 'soft', pause: 0, seconds: 0.62,
        })
      } else {
        cue(turn, moments[choice])
        choice = (choice + 1 + Math.floor(random() * (moments.length - 1))) % moments.length
      }
    }
    start += length
  }
  cue(path.approval, {
    reaction: 'auto', gesture: 'bow', gaze: 'scan', ears: 'uneven',
    chirp: 'none', pause: 0.92, seconds: 0.92,
  })
}

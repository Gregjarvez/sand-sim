import { validBeats, type Beat } from './acting.ts'
import { reactions, type Reaction } from './scout.ts'
import { pours, tools, type Tool } from './changer.ts'
import type { Guidance } from './photo.ts'
import { clamp, type Clock, type PivotPath } from './pivot.ts'
import { release, preparation, streamDuration } from './prelude.ts'
import { height, width, randomSource } from './sand.ts'
import type { Move } from './camera.ts'

export const angles = [
  'Pickup',
  'Pour',
  'Tool',
  'Arm',
  'Side',
  'Wide',
  'Detail',
  'Above',
  'Low',
  'Reveal',
] as const
export type Angle = (typeof angles)[number]
export type Marker = {
  start: number
  name: Angle
  pip?: Reaction
  acting?: Beat[]
  tool?: Tool
  move?: Move
  zoom?: number
  orbit?: number
  stop?: number
  blend?: number
  speed?: number
  volume?: number
  hue?: number
  brightness?: number
}
// Close-ups play in slow motion. The camera rides with the nozzle, and
// at full speed the sand streams past too fast to read.
export const closeSpeed = 0.5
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
    markers.every(
      (m, i) =>
        m &&
        angles.includes(m.name) &&
        (m.acting === undefined || validBeats(m.acting)) &&
        (m.pip === undefined || Object.hasOwn(reactions, m.pip)) &&
        Number.isFinite(m.start) &&
        m.start < 1 &&
        (i ? m.start > markers[i - 1].start : m.start === 0) &&
        (!m.tool || Object.hasOwn(tools, m.tool)) &&
        (!m.move || ['still', 'push', 'arc', 'handheld'].includes(m.move)) &&
        [0.5, 0.75, 1, 1.5, 2].includes(m.speed ?? 1) &&
        (m.volume ?? 1) >= 0 &&
        (m.volume ?? 1) <= 1 &&
        [m.volume, m.brightness, m.hue, m.zoom, m.orbit, m.stop, m.blend].every(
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

export function cues(markers: Marker[]): Cue[] {
  return markers.map((marker, i) => ({ ...marker, end: markers[i + 1]?.start ?? 1 }))
}

// Prefer contact over lifted travel and compact groups over long sweeps
// for the default edit of a drawing without a source photo.
function detailStart(path: PivotPath, start: number, end: number, length: number) {
  let best = -Infinity,
    cut = start
  for (let i = 0; i <= 16; i++) {
    const t = start + ((end - start - length) * i) / 16
    let score = 0
    const centre = path.spindle(t + length / 2)
    for (let j = 0; j <= 20; j++) {
      const p = path.spindle(t + (length * j) / 20)
      score += p.pressure || p.flow ? 1 : 0
      score -= Math.hypot(p.x - centre.x, p.y - centre.y) / 450
    }
    if (score > best) {
      best = score
      cut = t
    }
  }
  return cut
}

// Compare whole edits for one uninterrupted tool pass. Sample the action
// once, then keep the best route to each cut time and outgoing angle.
// The rack and reveal remain outside this search on the machine clock.
function planPass(
  path: PivotPath,
  start: number,
  end: number,
  rate: number,
  pivot: boolean,
  attention: number[] | undefined,
  variation: number,
  removing = false,
) {
  const seconds = (end - start) * rate
  const count = Math.max(1, Math.round(seconds * 4))
  const step = seconds / count
  const time = (i: number) => start + ((end - start) * i) / count
  const random = randomSource(Math.imul(variation, 2654435761) ^ Math.round(start * 1000))
  const samples = Array.from({ length: count * 3 }, (_, i) => {
    const p = path.spindle(time((i + 0.5) / 3))
    const tile =
      Math.floor(clamp(p.y / height, 0, 0.999) * rows) * columns +
      Math.floor(clamp(p.x / width, 0, 0.999) * columns)
    const focus = attention ? attention[tile] / 255 : 0.45
    return { x: p.x / width, y: p.y / height, focus, contact: Number(!!(p.pressure || p.flow)) }
  })
  type Cut = { name: Angle; at: number; score: number; previous?: Cut }
  const routes = Array.from({ length: count + 1 }, () => new Map<Angle, Cut>())
  const angles: Angle[] = pivot ? ['Wide', 'Arm', 'Side', 'Detail'] : ['Wide', 'Side', 'Detail']
  for (let i = 0; i < count; i++) {
    if (i && !routes[i].size) continue
    let x0 = Infinity,
      x1 = -Infinity,
      y0 = Infinity,
      y1 = -Infinity
    let focus = 0,
      contact = 0
    for (let j = i + 1; j <= count && (j - i) * step <= 6; j++) {
      const length = (j - i) * step
      for (let k = (j - 1) * 3; k < j * 3; k++) {
        const sample = samples[k]
        x0 = Math.min(x0, sample.x)
        x1 = Math.max(x1, sample.x)
        y0 = Math.min(y0, sample.y)
        y1 = Math.max(y1, sample.y)
        focus += sample.focus
        contact += sample.contact
      }
      const n = (j - i) * 3
      const subject = focus / n,
        working = contact / n
      const spread = Math.min(1, Math.hypot(x1 - x0, y1 - y0))
      for (const name of angles) {
        const close = name === 'Detail'
        // How long the cut plays, after a close-up's slow motion.
        const shown = close ? length / closeSpeed : length
        if (close && (!i || shown > 2.7 || working < 0.2)) continue
        if (shown < (close ? 1.15 : 1.65) && length < seconds) continue
        if (!i && name === 'Side' && seconds >= 3) continue
        // A wide sweep needs space. Favour close coverage when the tip
        // lingers on an important feature, especially at the last contact.
        // Sand taken off the glass barely shows from a distance. While a
        // stylus, blade or suction tip works, stay close or low beside it.
        const value = close
          ? 1.8 * subject + working - spread + (removing ? 0.9 : 0)
          : name === 'Wide'
            ? 0.55 + 0.65 * spread - 0.3 * subject - (removing ? 0.35 : 0)
            : name === 'Side'
              ? 0.2 + 0.55 * working + 0.25 * subject - 0.35 * spread + (removing ? 0.2 : 0)
              : 0.45 + 0.45 * spread + 0.4 * (1 - working)
        const hold = close ? 1.5 + subject + (removing ? 0.5 : 0) : 4.3 - subject - (removing ? 1 : 0)
        const score =
          value * length -
          0.32 * (shown - hold) ** 2 +
          (close && j === count ? 0.65 : 0) +
          (variation ? (random() - 0.5) * 1.2 : 0)
        let previous: Cut | undefined
        let carry = i ? -Infinity : 0
        for (const prev of routes[i].values()) {
          if (prev.name === name || (close && prev.name === 'Side')) continue
          // Give a returning close-up a fresh establishing angle.
          const repeat = !close && prev.previous?.name === name
          const candidate = prev.score - 0.85 - (repeat ? 0.8 : 0)
          if (candidate > carry) {
            previous = prev
            carry = candidate
          }
        }
        const total = score + carry
        if (total > (routes[j].get(name)?.score ?? -Infinity))
          routes[j].set(name, { at: time(i), name, previous, score: total })
      }
    }
  }
  let best: Cut | undefined
  for (const cut of routes[count].values()) if (!best || cut.score > best.score) best = cut
  const cuts = []
  for (let cut = best; cut; cut = cut.previous) cuts.push({ at: cut.at, name: cut.name })
  return cuts.reverse()
}

export function openingShots(lead: number, duration: number, rate: number, pivot: boolean) {
  const markers: Marker[] = [{ name: 'Pickup', start: 0 }]
  const finish = lead - preparation + release + streamDuration
  let close = release
  if (rate * (finish - release) >= 3) {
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
) {
  const { duration, firstContact, lead } = clock
  const rate = seconds / duration
  const markers: Marker[] = []
  const add = (time: number, name: Angle, tool?: Tool) => {
    if (time >= duration) return
    const start = time / duration
    if (markers.at(-1)?.start === start) markers.pop()
    if (markers.at(-1)?.name === name && markers.at(-1)?.tool === tool) return
    markers.push(name === 'Detail' ? { start, name, tool, speed: closeSpeed } : { start, name, tool })
  }
  if (lead) {
    markers.push(...openingShots(lead, duration, rate, pivot))
    if (!path.bounds()) {
      add(lead - preparation + release + streamDuration + 0.16, 'Reveal')
      return markers
    }
  }

  function work(start: number, end: number, tool?: Tool) {
    const span = end - start
    if (span <= 0) return
    if (attention || variation) {
      const removing = !!tool && !pours(tool)
      for (const cut of planPass(path, start, end, rate, pivot, attention, variation, removing)) add(cut.at, cut.name, tool)
      return
    }
    const groups = Math.max(1, Math.round((span * rate) / 10))
    const interval = span / groups
    for (let i = 0; i < groups; i++) {
      const a = start + i * interval,
        b = a + interval
      const screen = interval * rate
      add(a, i || tool ? 'Wide' : pivot ? 'Arm' : 'Side', tool)
      if (screen < 2.5) continue
      // Source time of a close-up: 2.6 s on screen once slowed.
      const length = Math.min((2.6 * closeSpeed) / rate, interval * 0.43)
      const last = i === groups - 1
      // Leave the rack, establish the work area, finish on the tool.
      if (last && screen < (tool ? 10 : 8)) add(b - length, 'Detail', tool)
      else {
        const cut = detailStart(
          path,
          a + interval * 0.25,
          b - (last && screen >= 10 ? 3.4 / rate : interval * 0.2),
          length,
        )
        add(cut, 'Detail', tool)
        add(cut + length, pivot && tool ? 'Arm' : 'Wide', tool)
        if (last && screen >= 10 && tool) add(b - (1.6 * closeSpeed) / rate, 'Detail', tool)
      }
    }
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
      const wide = firstContact + depart.t + 0.08
      if ((wide - start) * rate >= 0.65) {
        add(start, 'Tool', tool)
        work(wide, end, tool)
      } else work(start, end, tool)
    }
  } else work(lead ? firstContact : 0, path.lifted)
  add(path.lifted, 'Reveal')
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
    if (!marker || time >= duration) return
    const end = markers[index + 1]?.start ?? 1
    const at = 100 * (time / duration - marker.start) / (end - marker.start)
    const beats = marker.acting ??= []
    if (beats.length < 4 && at < 100 && at > (beats.at(-1)?.at ?? -1)) beats.push({ ...beat, at })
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
    // Prefer a completed deposit, especially one in a close-up.
    while (rest < path.rests.length && path.rests[rest] < start + length * 0.88) {
      const time = path.rests[rest++]
      if (time < start + length * 0.12) continue
      const shot = markers.findLast(m => m.start <= time / duration)
      const score = (shot?.name === 'Detail' ? 0.18 : 0) - Math.abs(time - target) / length
      if (score > best) { best = score; turn = time }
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

import type { ToolPlan } from './changer.ts'
import type { Contact } from './gesture.ts'
import { randomSource, width } from './sand.ts'
import { gap } from './quill.ts'
import { hopperAt } from './hopper.ts'
import { clamp, ease, mix, pourHeight, type Clock, type PivotPath, type Spindle } from './pivot.ts'

export const reactions = {
  auto: 'Automatic',
  curious: 'Curious tilt',
  focus: 'Concentrate',
  surprise: 'Startled perk',
  celebrate: 'Smile and bounce',
  sleepy: 'Sleepy eyes',
  blink: 'Double blink',
  nod: 'Nod',
} as const
export type Reaction = keyof typeof reactions

export type Glance = { time: number; side: number; kind: 'supply' | 'survey' | 'check' | 'wonder' }

// Use the same decisions for the head and the soundtrack. Prefer a real
// lift, allowing a continuous stroke to get a look back on a long run.
// `right` says which side of the head the hopper hangs on.
export function planGlances(samples: Contact[], firstContact: number, right: boolean, tools?: ToolPlan) {
  const looks: Glance[] = []
  const end = samples.at(-1)?.t ?? 0
  const random = randomSource(389 + Math.round(end * 10))
  const kinds = ['wonder', 'survey', 'check'] as const
  let due = 6
  for (let i = 1; i < samples.length; i++) {
    const p = samples[i]
    if (p.t < due || p.t > end - 2) continue
    // The entire rack visit already has its own look, including the
    // return to the glass. Leave breathing room on both sides of it.
    if (tools && (tools.at(p.t - 0.75) || tools.at(p.t + 1.1))) continue
    const last = samples[i - 1]
    const supply = p.attachment !== last.attachment || p.resume !== undefined
    if (!supply && !p.start && p.t < due + 2) continue
    const choices = kinds.filter(kind => kind !== looks.at(-1)?.kind)
    const kind = supply ? 'supply' : !looks.length ? 'wonder' : choices[Math.floor(random() * choices.length)]
    const target = kind === 'survey' ? width / 2 : samples[Math.max(0, i - 24)].x
    const side = supply ? (right ? 1 : -1) : Math.sign(target - p.x) || (right ? 1 : -1)
    looks.push({ time: firstContact + p.t - 0.35, side, kind })
    due = p.t + 7 + 5 * random()
  }
  return looks
}

type Reach = { start: number; end: number; yaw: number; rack?: boolean }
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const lead = 0.74
const release = 0.42
const linkedGap = lead + release

// Only deliberate traverses get a full swivel. Plan on the source clock
// after scheduling tool changes so a seek can see the same upcoming target.
export function planTravel(samples: Contact[], first: number, tools?: ToolPlan, looks: Glance[] = []) {
  const moves: Reach[] = []
  const random = randomSource(721 + Math.round((samples[0]?.x ?? 0) * 31 + (samples[0]?.y ?? 0)))
  const transfers = new Set<Contact>()
  for (const { stops, to } of tools?.exchanges ?? []) {
    if (!to) continue
    transfers.add(to)
    // Aim once at the rack and stay interested through the lock. The
    // eyes can follow the short move between sockets without a second bow.
    const i = stops.findIndex(s => s.phase === 'Approach')
    if (i < 1) continue
    const a = stops[i - 1], b = stops[i]
    const lock = stops.find(s => s.phase === 'Lock')
    if (Math.hypot(b.x - a.x, b.y - a.y) < 48) continue
    moves.push({
      start: first + a.t, end: first + (lock ?? b).t,
      yaw: Math.atan2(b.x - a.x, b.y - a.y) * (0.38 + 0.22 * random()), rack: true,
    })
  }
  let ready = -Infinity, glance = 0
  let previous: Reach | undefined
  for (let i = 1; i < samples.length; i++) {
    const a = samples[i - 1], b = samples[i]
    if (!b.start || transfers.has(b)) continue
    const dx = b.x - a.x, dy = b.y - a.y
    const distance = Math.hypot(dx, dy)
    if (distance < 190) continue
    const yaw = Math.atan2(dx, dy)
    while (looks[glance] && looks[glance].time + 1.35 < first + a.t - lead) glance++
    const occupied = looks[glance]?.time < first + b.t + release
    const continuing: boolean = !!previous && first + a.t - previous.end < linkedGap
      && Math.abs(wrap(yaw - previous.yaw)) < 0.55
    // Most changes need only the eyes. Keep a continuous look through a
    // broad arc, but give the neck a rest between independent turns.
    const skip = a.t < ready || (moves.length > 0 && random() > clamp(distance / 850, 0.24, 0.7))
    if (occupied || (!continuing && skip)) {
      previous = undefined
      continue
    }
    previous = { start: first + a.t, end: first + b.t, yaw }
    moves.push(previous)
    ready = b.t + 2.2 + 2.6 * random()
  }
  moves.sort((a, b) => a.start - b.start)
  // Chain nearby waypoints along the shortest arc, including across ±π.
  // Ignore closely spaced hops that would whip the head back and forth.
  const reaches: Reach[] = []
  for (const move of moves) {
    const prev = reaches.at(-1)
    if (prev && move.start - prev.start < lead) continue
    if (prev && move.start - prev.end < linkedGap) move.yaw = prev.yaw + wrap(move.yaw - prev.yaw)
    reaches.push(move)
  }
  return reaches
}

function destination(reaches: Reach[], time: number) {
  let low = 0, high = reaches.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (reaches[mid].start <= time + lead) low = mid + 1
    else high = mid
  }
  const move = reaches[low - 1]
  if (!move) return
  const prev = reaches[low - 2], next = reaches[low]
  const linked = prev && move.start - prev.end < linkedGap
  const ongoing = next && next.start - move.end < linkedGap
  if (!ongoing && time > move.end + release) return
  const eyes = ease(time, move.start - lead, move.start - 0.48)
  const turn = ease(time, move.start - 0.62, move.start - 0.04)
  const settle = ongoing ? 1 : 1 - ease(time, move.end - 0.18, move.end + release)
  // Never switch the return direction mid-turn when a waypoint passes π.
  const yaw = linked ? mix(prev.yaw, move.yaw, turn) : move.yaw
  return {
    rack: move.rack,
    yaw: settle < 1 ? wrap(move.yaw) : yaw,
    weight: (linked ? 1 : turn) * settle,
    eyes: (linked ? 1 : eyes) * settle,
    side: linked ? mix(Math.sin(prev.yaw), Math.sin(move.yaw), eyes) : Math.sin(move.yaw),
  }
}

type Drawing = {
  spindle: (time: number) => Spindle
  lastMark?: number
  duration: number
  looks?: Glance[]
  reaches?: Reach[]
}

// Sample the same path on every seek. Eyes pick out the next mark before
// the wrist moves, while the heavier head and fins trail behind them.
function attention(time: number, { spindle, duration }: Drawing) {
  const at = (offset: number) => spindle(clamp(time + offset, 0, duration))
  const back = at(-0.26), now = at(0), near = at(0.12), next = at(0.32)
  function direction(a: Spindle, b: Spindle) {
    const dx = b.x - a.x, dy = b.y - a.y
    const length = Math.hypot(36, dx, dy)
    return { x: dx / length, y: dy / length }
  }
  const incoming = direction(back, now)
  const ahead = direction(now, next)
  const lean = direction(back, near)
  const bend = incoming.x * ahead.y - incoming.y * ahead.x
  const speed = Math.hypot(lean.x, lean.y)
  // On a receding stroke, turn farther around the shoulder. Keep the
  // transition continuous when a vertical stroke crosses the centre.
  const turn = 0.26 * ahead.x + 0.22 * lean.x
  const away = ease(-ahead.y, 0.1, 0.95)
  // A pouring tool is working even though its outlet rides above the bed.
  const contact = (p: Spindle) => 1 - ease(p.z - (p.extension !== undefined ? gap : pourHeight) * p.nozzle, 0, 24)
  const work = (contact(back) + 2 * contact(now) + contact(near)) / 4
  const inspect = contact(back) * (1 - contact(now))
  const detail = work * (1 - speed)
  // Keep the eyes responsive on fast hops while the neck follows through
  // more gently. Seated drawing strokes retain their full expression.
  const follow = (0.24 + 0.76 * work) * (now.extension !== undefined ? 0.56 : 1)
  return {
    // In table coordinates, zero yaw faces the near edge. The eyes
    // anticipate the next sweep while the neck follows its broad arc.
    yaw: follow * mix(turn + 0.16 * away * Math.tanh(3 * turn), -0.2 * incoming.x, inspect),
    viewer: 0,
    gaze: mix(11 * ahead.x, -8 * incoming.x, inspect),
    down: 2 + 5 * work + 1.5 * ahead.y,
    pitch: -0.21 - 0.08 * work - 0.09 * detail,
    forward: 6 * work + follow * 5 * lean.y,
    sway: follow * (7 * lean.x + 2 * bend),
    tilt: follow * (0.18 * lean.x + 0.22 * bend - 0.2 * inspect),
    lift: 0,
    ears: 0.32 + 0.48 * work + 0.18 * detail,
    asymmetry: 0.27 * incoming.x - 0.22 * bend + 0.23 * inspect,
    open: 1.05 - 0.28 * work - 0.29 * detail + 0.2 * inspect,
  }
}

// The camera and renderer anticipate the same reaches and glances.
export function scoutPerformance(path: PivotPath, { firstContact, duration, toolPlan }: Clock) {
  const looks = planGlances(path.samples, firstContact, hopperAt(path.pose(0)).side > 0, toolPlan)
  const reaches = planTravel(path.samples, firstContact, toolPlan, looks)
  const drawing = { spindle: path.spindle, lastMark: path.lastContact, duration, looks, reaches }
  const at = (t: number) => scoutAt(t, path.approval, toolPlan?.clicks ?? [], firstContact, drawing)
  return { looks, at }
}

// Absolute film time keeps each reaction reproducible on seeks and camera cuts.
export function scoutAt(time: number, finish: number, clicks: number[], firstContact: number, drawing?: Drawing) {
  const pulse = (age: number, width: number) => Math.exp(-((age / width) ** 2))
  const age = time - finish
  const happy = ease(age, 0, 0.12) * (1 - ease(age, 1.05, 1.45))
  const bounce = pulse(age - 0.18, 0.1) + 0.64 * pulse(age - 0.46, 0.11)
  const awake = ease(time, 0.04, 0.28)
  const curious = 1 - ease(time, 0.7, 1.35)
  // Mechanical clicks are sorted and relative to first contact.
  const t = time - firstContact
  let lo = 0, hi = clicks.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (clicks[mid] < t) lo = mid + 1
    else hi = mid
  }
  const distance = Math.min(t - (clicks[lo - 1] ?? -Infinity), (clicks[lo] ?? Infinity) - t)
  const nearest = t - (clicks[lo - 1] ?? -Infinity) < (clicks[lo] ?? Infinity) - t ? lo - 1 : lo
  // Locks and releases alternate. A release gets a tiny ear response,
  // reserving the perk for the new tool seating.
  const click = pulse(distance, 0.14) * (1 - happy) * (drawing ? (nearest % 2 ? 0.1 : 0.48) : 1)
  // Uneven blink spacing keeps long takes from ticking like a metronome.
  const cycle = time % 13.7
  const blink = Math.max(...[0.71, 4.36, 6.85, 7.11, 11.63].map(at => pulse(cycle - at, 0.064)))
  const engaged = awake * (1 - happy) * (1 - click) * (1 - ease(age, 0, 0.15))
  const look = curious * Math.sin(time * 5)
  const face = {
    yaw: 0.54 * look,
    viewer: happy * 0.86,
    pitch: 0.08 * curious + 0.18 * click + 0.06 * bounce,
    forward: 0,
    sway: 7 * look - 8 * bounce,
    asymmetry: 0.25 * look + 0.22 * happy,
    open: 1.03 + 0.36 * click,
    gaze: 7 * look,
    down: -3 * click,
    tilt: 0.19 * look + 0.22 * click - 0.16 * happy,
    ears: 0.68 - 0.46 * happy - 0.54 * click + 0.21 * curious * Math.sin(time * 10) - 0.16 * bounce,
    lift: 6 * bounce + 1.5 * click,
  }
  if (drawing && engaged > 0) {
    // Soften short hops between adjacent marks without playback history.
    const before = attention(time - 0.08, drawing)
    const watching = attention(time, drawing)
    const after = attention(time + 0.08, drawing)
    for (const key of Object.keys(face) as (keyof typeof face)[])
      face[key] = mix(face[key], (before[key] + 2 * watching[key] + after[key]) / 4, engaged)
  }
  // A glance is a short eye lead, a held swivel, then a slower return.
  const glance = drawing?.looks?.find(g => time >= g.time && time < g.time + 1.35)
  if (glance) {
    const t = time - glance.time
    const eyes = ease(t, 0, 0.12) * (1 - ease(t, 0.65, 0.94))
    const turn = ease(t, 0.09, 0.47) * (1 - ease(t, 0.78, 1.35))
    const survey = glance.kind === 'survey'
    const wonder = glance.kind === 'wonder'
    face.gaze = mix(face.gaze, 10 * glance.side, eyes)
    face.yaw = mix(face.yaw, glance.side * (wonder ? 0.19 : survey ? 0.38 : 1.08), turn)
    if (survey) face.viewer = turn
    face.forward = mix(face.forward, survey || wonder ? 0 : 6, turn)
    face.pitch = mix(face.pitch, wonder ? 0.09 : survey ? 0.16 : glance.kind === 'supply' ? 0.18 : -0.36, turn)
    face.sway = mix(face.sway, (wonder ? 2 : 12) * glance.side, turn)
    face.tilt = mix(face.tilt, -0.22 * glance.side, turn)
    if (wonder) {
      face.down = mix(face.down, -6, eyes)
      face.asymmetry = mix(face.asymmetry, 0.52 * glance.side, turn)
    }
    face.open += 0.19 * eyes
    face.ears -= 0.31 * turn
    face.asymmetry += 0.19 * glance.side * turn
  }
  // Look up and point before the wrist sets off. For linked journeys
  // the neck keeps turning through the rear instead of resetting to front.
  const travel = drawing?.reaches && destination(drawing.reaches, time)
  if (travel) {
    const { weight, yaw, eyes, side, rack } = travel
    const reach = rack ? 5 : 14
    face.yaw = mix(face.yaw, yaw, weight)
    face.viewer *= 1 - weight
    face.pitch = mix(face.pitch, rack ? -0.14 : 0.2, weight)
    face.down = mix(face.down, rack ? 4 : -5, eyes)
    face.gaze = mix(face.gaze, 10 * side, rack ? 0.42 * eyes : eyes)
    face.forward = mix(face.forward, reach * Math.cos(yaw), weight)
    face.sway = mix(face.sway, reach * Math.sin(yaw), weight)
    face.tilt = mix(face.tilt, 0.09 * side, weight)
    face.ears = mix(face.ears, 0.27, weight)
    face.open = mix(face.open, 1.04, eyes)
  }
  // Once the little victory bounce settles, look back at the final mark.
  if (drawing && age > 0.65) {
    const last = drawing.spindle(drawing.lastMark ?? finish)
    const wrist = drawing.spindle(time)
    const side = clamp((last.x - wrist.x) / 220, -1, 1)
    const admire = ease(age, 0.65, 1.45) * (1 - click)
    face.yaw += side * admire
    face.gaze += 10 * side * admire
    face.down += 7 * admire
    face.pitch -= 0.24 * admire
    face.tilt += 0.18 * side * admire
    face.asymmetry += 0.26 * admire
  }
  face.open = 0.13 + awake * (1 - blink) * (face.open - 0.13)
  return { ...face, smile: happy > 0.45 }
}
export type Scout = ReturnType<typeof scoutAt>

// The first beat runs once, even on a long hold. Short cuts compress it
// to fit. A small ease at each end returns control to the automatic pose.
export function perform(base: Scout, reaction: Reaction, elapsed: number, seconds: number): Scout {
  if (reaction === 'auto' || seconds <= 0) return base
  const t = elapsed / Math.min(1, seconds)
  const pulse = (at: number, width: number) => Math.exp(-(((t - at) / width) ** 2))
  const beat = pulse(0.24, 0.11) + 0.64 * pulse(0.55, 0.12)
  let weight = ease(t, 0, 0.13) * ease((seconds - elapsed) / Math.min(1, seconds), 0, 0.15)
  const face = { yaw: base.yaw, viewer: 0, pitch: 0, forward: 0, sway: 0, asymmetry: 0, smile: false, open: 1, gaze: 0, down: 0, tilt: 0, ears: 0.6, lift: 0 }
  switch (reaction) {
    case 'curious':
      face.tilt = 0.24 * Math.cos(t * 4)
      face.gaze = 8 * Math.sin(t * 4)
      face.ears = 0.36 + 0.18 * Math.sin(t * 7)
      break
    case 'focus':
      face.pitch = -0.38
      face.forward = 10
      face.open = 0.48
      face.down = 6
      face.ears = 0.86
      break
    case 'sleepy':
      face.open = 0.22 + 0.1 * Math.cos(t * 4)
      face.tilt = -0.17
      face.down = 4
      face.ears = 1.1
      break
    case 'surprise':
      face.open = 1.42
      face.ears = 0.08
      face.lift = 5 * pulse(0.27, 0.14)
      face.tilt = 0.14
      weight *= 1 - ease(t, 0.6, 1)
      break
    case 'celebrate':
      face.viewer = 0.9
      face.smile = true
      face.ears = 0.24 - 0.14 * beat
      face.lift = 6 * beat
      face.tilt = -0.16 + 0.1 * beat
      weight *= 1 - ease(t, 1, 1.4)
      break
    case 'blink':
      face.open = 1 - 0.94 * (pulse(0.26, 0.073) + pulse(0.54, 0.073))
      weight *= 1 - ease(t, 0.67, 0.95)
      break
    case 'nod':
      face.pitch = -0.3 * pulse(0.42, 0.14)
      face.lift = 3 * (pulse(0.19, 0.12) + pulse(0.65, 0.13))
      face.down = 8 * pulse(0.42, 0.14)
      face.open = 1 - 0.72 * pulse(0.42, 0.12)
      weight *= 1 - ease(t, 0.72, 1)
      break
  }
  if (weight === 0) return base
  const result = { ...base, smile: weight > 0.5 ? face.smile : base.smile }
  for (const key of ['yaw', 'viewer', 'pitch', 'forward', 'sway', 'asymmetry', 'open', 'gaze', 'down', 'tilt', 'ears', 'lift'] as const)
    result[key] += (face[key] - base[key]) * weight
  return result
}

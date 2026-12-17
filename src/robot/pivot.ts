import { exchangeAt, park, type ToolPlan, type ChangePose, withinGlass } from '../tools/changer.ts'
import { dialAt, type DialPlan, type Knob } from '../tools/dial.ts'
import { wheelAngle, wheelOffset, type Head } from '../tools/dispenser.ts'
import { bowl, left, scale, top } from '../tools/film.ts'
import { fallTime, type Contact } from '../tools/gesture.ts'
import { release, retreatTime, scooped, spoutAt, stream, streamDuration } from '../tools/prelude.ts'
import { drain, flight, gap, gateTime, longMove, stroke, strokeTime } from '../tools/quill.ts'
import { height, width } from '../sand/sand.ts'
import { bladeFace, type Edge, type Tip } from '../sand/tips.ts'
import { pourHeight } from '../tools/throw.ts'

export type Elbow = 'right' | 'left'
export type ArmSettings = { elbow: Elbow; clearance: number; head?: Head; scout?: boolean; vibration?: number }
export const defaults: ArmSettings = { elbow: 'right', clearance: 14, head: 'sleeve', vibration: 0.4 }
export const links = { upper: 670, fore: 696 }
export const shoulder = { x: width / 2, y: -185 }
// Leave the far rim clear for the folded links.
export const supplyOffset = { x: 116, y: -188 }
const stow = 53
// Behind the tool rack and off to one side, so the head's shadow falls
// away from the tray. A left elbow folds to the left, where its links
// clear the picture as well.
const aside = { distance: Math.hypot(300, 155), angle: Math.atan2(-155, 300), z: 96 }
const lifted = 0.105
const fold = 0.464

export type Spindle = {
  x: number
  y: number
  z: number
  r: number
  heading: number
  tip: Tip
  pressure?: number
  flow?: number
  pickup?: number
  service?: number
  dose?: number
  retract?: number
  // Extra extension below the wrist, measured downwards.
  extension?: number
  nozzle: number
  // Which edge of the sweep blade is down.
  edge?: Edge
  changer?: Pick<ChangePose, 'lock' | 'mounted'> & { phase?: ChangePose['phase'] }
  // The lightbox knob held in the open chuck.
  knob?: Knob
}
export type Pivot = Spindle &
  ReturnType<typeof hinges> & {
    head: Head
    compression: number
    headHeight?: number
    gate: number
    scout?: import('./scout.ts').Scout
    rotor: number
    // How full the cup of the suction tip is.
    cup?: number
  }
// The neck pivots on the spindle axis. Only the performance adds sway.
export const visorHeight = 290
const compressedHeight = 269
const slideLimit = 20

// Telescope against normal spring travel and short pen lifts. Beyond
// that stroke the head rises with the carriage to clear the tool rack.
export function visorZ(p: Pivot, lift = p.scout?.lift ?? 0) {
  const wrist = p.z + (p.extension ?? 0)
  const carriage = wrist - Math.min(wrist + p.compression, slideLimit)
  return Math.max(p.headHeight ?? visorHeight, carriage + compressedHeight) + lift
}

export type Clock = {
  toolPlan?: ToolPlan
  dial?: DialPlan
  glow?: DialPlan[]
  duration: number
  firstContact: number
  lead: number
  pourTime?: (t: number) => number
}
export const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x))
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export function ease(t: number, from = 0, to = 1) {
  const f = clamp((t - from) / (to - from))
  return f * f * f * (10 + f * (6 * f - 15))
}

// Intersect two circles in the table plane. Work in glass coordinates
// (Y down) but report joint rotations around world Z (Y up). Choosing
// the same intersection for the whole take prevents an elbow flip.
export function hinges(x: number, y: number, elbow: Elbow) {
  const dx = x - shoulder.x,
    dy = y - shoulder.y
  const { upper, fore } = links
  const sign = elbow === 'right' ? 1 : -1
  // Old upright drawings can extend well beyond this tray. Project those
  // targets onto the reachable annulus without stretching either link.
  const d = clamp(Math.hypot(dx, dy), Math.abs(upper - fore), upper + fore)
  const aim = Math.atan2(dx, dy) - Math.PI / 2
  const base = aim + sign * Math.acos(clamp((upper * upper + d * d - fore * fore) / (2 * upper * d), -1, 1))
  const joint = -sign * Math.acos(clamp((d * d - upper * upper - fore * fore) / (2 * upper * fore), -1, 1))
  const ex = shoulder.x + upper * Math.cos(base),
    ey = shoulder.y - upper * Math.sin(base)
  return { base, joint, ex, ey, x: ex + fore * Math.cos(base + joint), y: ey - fore * Math.sin(base + joint) }
}

export const gateCloseTime = gateTime
export { pourHeight }
function guidedGate(t: number, { open, close }: NonNullable<Contact['guided']>) {
  return ease(t - open, 0, gateTime) * (1 - ease(t - close, 0, gateTime))
}
const outlet = (s: Contact) => (s.action === 'pour' ? 1 : 0)

function nextContact(samples: Contact[], t: number) {
  let lo = 0,
    hi = samples.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (samples[mid].t <= t) lo = mid + 1
    else hi = mid
  }
  return lo
}
function drawing(samples: Contact[], t: number, tail: number, rest: Spindle, lift: number, lo: number): Spindle {
  if (!samples.length) return rest
  const a = withinGlass(samples[lo - 1] ?? samples[0]),
    b = samples[lo] && withinGlass(samples[lo])
  // The last sample belongs to the drawing, including the exact frame
  // where a rack exchange takes over on the following tick.
  if (a.guided && (!b || !b.guided)) return {
    x: a.x, y: a.y, z: gap, extension: stroke, nozzle: 1,
    dose: a.dose, pressure: a.touch, r: a.r, heading: a.heading, tip: a.tip,
    flow: a.touch * guidedGate(t, a.guided),
  }
  if (!b) {
    // Clear the raised timber before returning to the pedestal. Hold the
    // unobstructed picture for the latter half of the tail.
    const phase = (t - a.t) / tail,
      u = ease(phase, lifted, fold)
    return {
      x: mix(a.x, rest.x, u),
      y: mix(a.y, rest.y, u),
      z: mix(pourHeight * outlet(a), stow, ease(phase, 0, lifted)),
      dose: a.dose,
      flow: outlet(a) * a.touch * (1 - ease(t - a.t, 0, gateCloseTime)),
      pickup: a.action === 'lift' ? 1 - ease(phase, 0, lifted) : 0,
      pressure: a.touch,
      r: a.r,
      heading: a.heading,
      tip: a.tip,
      nozzle: outlet(a) * (1 - ease(phase, 0, lifted)),
    }
  }
  const begin = b.resume ?? a.t
  if (a.guided && b.guided && b.start) {
    const raise = Math.hypot(b.x - a.x, b.y - a.y) > longMove
    const duration = raise ? strokeTime : 0
    const depart = a.guided.close + drain
    const f = ease(t, depart + duration, b.t - duration)
    const travel = raise ? stroke * ease(t, depart, depart + duration) * (1 - ease(t, b.t - duration, b.t)) : 0
    return {
      x: mix(a.x, b.x, f), y: mix(a.y, b.y, f),
      z: gap + travel, extension: stroke - travel, nozzle: 1,
      flow: a.touch * guidedGate(t, a.guided),
      dose: a.dose, pressure: a.touch, r: mix(a.r, b.r, f), heading: a.heading, tip: a.tip,
    }
  }
  const u = clamp((t - begin) / Math.max(1e-8, b.t - begin))
  const f = b.start ? ease(u, 0.2, 0.8) : u
  const z = b.start ? lift * ease(u, 0, 0.2) * (1 - ease(u, 0.8, 1)) : 0
  const nozzle = mix(outlet(a), outlet(b), f)
  const turn = b.heading - a.heading
  const angle = b.start ? turn - Math.PI * Math.round(turn / Math.PI) : turn
  return {
    x: mix(a.x, b.x, f),
    y: mix(a.y, b.y, f),
    z: a.guided ? gap : z + nozzle * pourHeight,
    extension: a.guided ? stroke : undefined,
    dose: mix(a.dose ?? 0, b.dose ?? 0, b.start ? 0 : f),
    flow: b.start ? outlet(a) * a.touch * (1 - ease(t - a.t, 0, gateCloseTime))
      : nozzle * mix(a.touch, b.touch, f) * (a.guided ? ease(t - (b.resume ?? a.guided.open), 0, gateTime) : 1),
    pickup: mix(Number(a.action === 'lift'), Number(b.action === 'lift'), f),
    pressure: mix(a.touch, b.touch, f),
    r: mix(a.r, b.r, f),
    heading: a.heading + f * angle,
    tip: f < 0.5 ? a.tip : b.tip,
    // Index a different tip inside the sleeve only while clear of the bed.
    retract: a.tip === b.tip ? 0 : ease(u, 0.2, 0.46) * (1 - ease(u, 0.54, 0.8)),
    nozzle,
  }
}

const finish = release + streamDuration
function prepare(t: number, end: number, rest: Spindle, target: Spindle, offset: typeof supplyOffset): Spindle {
  const dishX = bowl.x - left + offset.x,
    dishY = bowl.y - top + offset.y
  if (t < release) {
    // Reach sideways first, clear the pedestal, dip into the bank and
    // lift above the bowl's rim before moving towards the glass.
    const close = scooped(t),
      leave = ease(t, 1.39, release)
    const x = mix(rest.x, dishX - 46 + 51 * close, ease(t, 0.03, 0.87))
    const y = mix(rest.y, dishY + 23, ease(t, 0.24, 0.92))
    const dip = ease(t, 0.735, 1.025) * (1 - ease(t, 1.16, 1.5))
    const altitude = mix(stow, 190, ease(t, 0, 0.45))
    const first = spoutAt(release)
    return {
      ...target,
      x: mix(x, first.x, leave),
      y: mix(y, first.y, leave),
      z: mix(mix(altitude, 46, dip), stream(0).z, leave),
      nozzle: ease(t, 0, 0.4),
    }
  }
  if (t <= finish) {
    const { x, y } = spoutAt(t)
    return { ...target, x, y, z: stream((t - release) / streamDuration).z, nozzle: 1 }
  }
  const from = spoutAt(finish),
    travel = ease(t, finish, end - 0.25)
  const z = mix(stream(1).z, stow, travel)
  return {
    ...target,
    x: mix(from.x, target.x, travel),
    y: mix(from.y, target.y, travel),
    z: mix(z, target.z, ease(t, end - 0.25, end)),
    nozzle: 1 - ease(t, finish + 0.08, end - 0.28),
  }
}

export function pivotPath(
  samples: Contact[],
  clock: Clock,
  options: ArmSettings = defaults,
  offset = supplyOffset,
) {
  const { firstContact, duration, lead, toolPlan } = clock
  const lift = clamp(options.clearance, 4, 24) * scale
  const rest: Spindle = {
    x: width * (options.elbow === 'right' ? 0.515 : 0.485),
    y: -28,
    z: stow,
    heading: 0,
    r: 7,
    tip: 'stylus',
    nozzle: 0,
  }
  const head = options.head ?? 'sleeve'
  const vibration = clamp(options.vibration ?? 0.4)
  const first = samples[0]
  const start = first
    ? { ...rest, x: first.x, y: first.y, r: first.r, tip: first.tip, heading: first.heading, z: 0 }
    : rest
  const lastContact = firstContact + (samples.at(-1)?.t ?? 0)
  const tail = duration - lastContact
  const pourTime = clock.pourTime ?? ((t: number) => t)
  // Only the downstroke excites the tray. Pouring starts above the
  // glass, so the much weaker impulse comes from the first grains.
  const starts = samples.filter(s => s.start)
  // At these exact instants the last grain has landed and the quill
  // has not started retracting. A Story hold can safely study the mark.
  const rests: number[] = []
  if (options.scout) {
    for (let i = 1; i < samples.length; i++) {
      const gate = samples[i - 1].guided
      if (gate && samples[i].start) rests.push(firstContact + gate.close + drain)
    }
  }
  function impact(time: number) {
    if (!vibration) return
    const t = time - firstContact
    const s = starts[nextContact(starts, t) - 1]
    if (!s) return
    const pour = s.action === 'pour'
    const age = t - s.t - (s.guided ? flight : pour ? fallTime : 0)
    if (age < 0 || age >= 0.42) return
    const strength = vibration * s.touch * (pour ? 0.32 : 1)
    const rim = !s.action && s.tip !== 'rake' ? s.r : 0
    return { x: s.x, y: s.y, age, strength, rim }
  }
  // The last stop, at the rack or the knobs, in seconds from first contact.
  const visits = [clock.dial, ...(clock.glow ?? [])].filter(v => v !== undefined)
  const reveal = Math.max(0, ...visits.filter(v => toolPlan && v.start >= toolPlan.end).map(v => v.end))
  const settled = toolPlan && !toolPlan.bridge && samples.length ? Math.max(toolPlan.end, reveal) : undefined
  function spindle(time: number): Spindle {
    if (lead && time < firstContact) {
      const p = prepare(
        pourTime(time),
        pourTime(firstContact),
        rest,
        toolPlan ? { ...rest, ...park } : start,
        offset,
      )
      if (toolPlan) p.changer = { lock: 0 }
      // Keep the outlet above the planned release, then bring the tool
      // axis back onto the first contact as the feeder withdraws.
      if (head === 'wheel') p.x -= wheelOffset * p.nozzle
      return p
    }
    const t = Math.max(0, time - firstContact)
    // Compare on the film clock. Subtracting firstContact can round the
    // exact start of the retreat forward and recurse on the same time.
    if (settled !== undefined && time > firstContact + settled) {
      // Rise, then fold back behind the rack, so neither the head nor the
      // links shade the finished drawing on the glass.
      const from = spindle(firstContact + settled)
      const u = ease(t, settled, settled + retreatTime)
      const up = ease(t, settled, settled + 0.35)
      // Swing round the column instead of cutting across it.
      const x = from.x - shoulder.x, y = from.y - shoulder.y
      const target = options.elbow === 'right' ? aside.angle : Math.PI - aside.angle
      const heading = mix(Math.atan2(y, x), target, u)
      const distance = mix(Math.hypot(x, y), aside.distance, u)
      return {
        ...from, z: mix(from.z, aside.z, up),
        x: shoulder.x + distance * Math.cos(heading), y: shoulder.y + distance * Math.sin(heading),
      }
    }
    let visit: ReturnType<typeof dialAt>
    for (const plan of visits) visit ??= dialAt(plan, t)
    if (visit)
      return {
        ...rest,
        x: visit.x,
        y: visit.y,
        z: visit.z,
        knob: visit.knob,
        dose: samples.at(-1)?.dose,
        changer: { lock: visit.lock, phase: visit.phase },
      } satisfies Spindle
    const transfer = toolPlan && exchangeAt(toolPlan, t)
    if (transfer) {
      const {
        pose,
        event: { from, to, start, cleared, end },
      } = transfer
      // Mica sights along the first stroke from just short of its start,
      // correcting sideways while the tip is still above the surface.
      let adjust = 0
      if (options.scout && !from && to?.tangent && !to.action) {
        const hover = end - 0.26
        adjust = 40 * ease(t, hover - 0.22, hover) * (1 - ease(t, hover, end - 0.06))
      }
      const s = pose.mounted === from?.attachment && t < end - 0.26 ? from : to
      const turn = from && s === from ? 1 - ease(t - start, 0.085, 0.31) : ease(t, end - 0.26, end)
      const heading = s?.heading ?? 0
      const release = from?.guided
        ? guidedGate(t, from.guided)
        : 1 - ease(t - start, 0, gateCloseTime)
      return {
        ...pose,
        // Extend only on the drawing side of a transfer. The chuck is
        // fully home at the rack, even when seated below the working gap.
        extension: (from?.guided && t < cleared) || (to?.guided && t > end - 0.26)
          ? clamp(gap + stroke - pose.z, 0, stroke) : undefined,
        x: pose.x - adjust * (to?.tangent?.x ?? 0),
        y: pose.y - adjust * (to?.tangent?.y ?? 0),
        changer: pose,
        service: pose.phase === 'Return' ? -1 : pose.phase === 'Refill' ? 1 : undefined,
        heading: (heading - 2 * Math.PI * Math.round(heading / (2 * Math.PI))) * turn,
        r: s?.r ?? 7,
        edge: s && bladeFace(s),
        tip: s?.tip ?? 'stylus',
        dose: from?.dose ?? 0,
        pressure: (from?.touch ?? 0) * release,
        flow: from?.action === 'pour' ? from.touch * release : 0,
        pickup: Number(pose.mounted === 'suction'),
      } satisfies Spindle
    }
    const next = nextContact(samples, t)
    const p = drawing(samples, t, tail, rest, lift, next)
    const touched = samples[Math.max(0, next - 1)]
    if (touched) p.edge = bladeFace(touched)
    if (toolPlan) p.changer = { mounted: touched.attachment, lock: 1 }
    if (head === 'wheel') p.x -= wheelOffset * p.nozzle
    return p
  }
  // Keep the visor above the high points of a run of short pours.
  // Average the surrounding peaks on a fixed clock, so the neck takes
  // up rapid changes in extension even when scrubbing backwards.
  let heights: Float32Array | undefined
  function headHeight(time: number) {
    const hz = 20
    if (!heights) {
      const count = Math.ceil(duration * hz) + 1
      const floor = Float32Array.from({ length: count }, (_, i) => {
        const p = spindle(Math.min(i / hz, duration))
        return Math.max(visorHeight, p.z + (p.extension ?? 0) - slideLimit + compressedHeight)
      })
      const peaks = floor.map((z, i) => {
        for (let j = Math.max(0, i - 6); j <= Math.min(count - 1, i + 6); j++) z = Math.max(z, floor[j])
        return z
      })
      heights = peaks.map((_, i) => {
        let sum = 0
        for (let j = -5; j <= 5; j++) sum += peaks[clamp(i + j, 0, count - 1)]
        return sum / 11
      })
    }
    const frame = clamp(time, 0, duration) * hz
    const i = Math.floor(frame)
    return mix(heights[i], heights[i + 1] ?? heights[i], frame - i)
  }
  // Inspection only changes the current visual lift. It never advances
  // or replays a contact and never changes the film's physical clock.
  function pose(time: number, manualLift = 0): Pivot {
    const p = spindle(time)
    const extension = p.extension === undefined ? undefined : p.extension * (1 - clamp(manualLift))
    const z = extension === undefined ? Math.max(p.z, lift * clamp(manualLift))
      : p.z + (p.extension ?? 0) - extension
    const t = lead ? pourTime(time) : 0
    const gate = t > release && t < finish ? clamp(stream((t - release) / streamDuration).flow) : (p.flow ?? 0)
    const rotor = head === 'wheel' ? wheelAngle(t) + (p.dose ?? 0) / 3200 : 0
    const load = (p.pressure ?? 0) * (1 - ease(z, 0, 5))
    const ripple = vibration * (Math.sin(98 * time) + 0.38 * Math.sin(57 * time))
    const compression = load * (head === 'wheel' ? 7 + 0.35 * ripple : 11 + 0.85 * ripple)
    return {
      ...p, ...hinges(p.x, p.y, options.elbow), z, extension, head, compression, gate: manualLift && extension !== undefined ? 0 : gate, rotor,
      headHeight: options.scout ? headHeight(time) : undefined,
    }
  }
  // Only an automatic take needs the envelope. Avoid rescanning a live
  // freehand stroke on every pointer event while the camera is fixed.
  function bounds() {
    if (!samples.length) return
    let x0 = width,
      x1 = 0,
      y0 = height,
      y1 = 0
    for (const s of samples) {
      x0 = Math.min(x0, s.x - s.r)
      x1 = Math.max(x1, s.x + s.r)
      y0 = Math.min(y0, s.y - s.r)
      y1 = Math.max(y1, s.y + s.r)
    }
    return { x0: clamp(x0, 0, width), x1: clamp(x1, 0, width), y0: clamp(y0, 0, height), y1: clamp(y1, 0, height) }
  }
  // A bridge has no final rack return. Its last transfer may precede an
  // entire scene, so anchor the reveal to the actual last contact.
  const finalExchange = toolPlan?.bridge ? undefined : toolPlan?.exchanges.at(-1)
  const liftTime = finalExchange ? firstContact + finalExchange.cleared : lastContact + lifted * tail
  // Stop partway back to the rack, before the tool is set down.
  const approach = finalExchange?.stops.find(s => s.phase === 'Approach')
  const retreatEnd = approach ? firstContact + approach.t : lastContact + fold * tail
  return {
    head,
    samples,
    scout: options.scout,
    pose,
    spindle,
    impact,
    rests,
    bounds,
    lastContact,
    lifted: liftTime,
    approval: mix(liftTime, retreatEnd, 0.55),
    parked: toolPlan ? firstContact + toolPlan.end : lastContact + fold * tail,
  }
}
export type PivotPath = ReturnType<typeof pivotPath>

import { drain, gap, gateTime, longMove, strokeTime } from './quill.ts'
import type { Material } from '../sand/material.ts'
import { capacity, reservoir, pickup } from './reservoir.ts'
import type { Contact } from './gesture.ts'
import { type Stroke, height, width } from '../sand/sand.ts'
import { wheelOffset, type Head } from './dispenser.ts'

export const tools = {
  stylus: 'Ceramic stylus',
  ball: 'Burnisher',
  rake: 'Three-tine rake',
  brush: 'Soft brush',
  blade: 'Sweep blade',
  suction: 'Suction tip',
  diffuser: 'Wide diffuser',
  precision: 'Fine nozzle',
  micro: 'Micro nozzle',
  gravel: 'Clump chute',
}
export type Tool = keyof typeof tools
export const slots = Object.keys(tools) as Tool[]
export const dock = (tool: Tool) => ({ x: 850 + slots.indexOf(tool) * 56, y: -143, z: 8 })
export const pours = (tool: Tool) =>
  tool === 'diffuser' || tool === 'precision' || tool === 'micro' || tool === 'gravel'
export function toolFor(s: Pick<Stroke, 'tool' | 'tip' | 'action' | 'radius' | 'clump' | 'grip'>): Tool {
  // One opening serves a whole pour. It widens and narrows like a fist.
  if (s.action === 'pour' && s.grip) return s.grip === 'throw' ? 'diffuser' : 'precision'
  if (s.action === 'pour')
    return s.clump ? 'gravel' : s.radius <= 6 ? 'micro' : s.radius <= 22 ? 'precision' : 'diffuser'
  if (s.action === 'lift') return 'suction'
  if (s.tool === 'blend') return 'brush'
  if (s.tool === 'palm') return 'blade'
  return s.tip ?? 'stylus'
}

// `rest` is where the tool really stops, when that differs from the place
// the journey is timed to.
type Point = { x: number; y: number; z: number; rest?: { x: number; y: number } }
export type ChangePose = Omit<Point, 'rest'> & {
  mounted?: Tool
  lock: number
  nozzle: number
  phase: 'Approach' | 'Seat' | 'Release' | 'Lock' | 'Turn' | 'Lift' | 'Traverse' | 'Lower' | 'Park' | 'Dip' | 'Rotate' | 'Refill' | 'Return'
}
// `bow` carries the straight line from the stop before around the column.
type Stop = ChangePose & { t: number; bow?: number }
export type Exchange = { start: number; cleared: number; end: number; stops: Stop[]; from?: Contact; to?: Contact }
export const park = { x: 680, y: -28, z: 53 }
const clear = 96
// The column stands just behind the far rail. The wrist, with the head on
// it, passes on the side of the tray and never closer than its park.
const column = { x: 680, y: -185, radius: 157 }
export function around(a: { x: number; y: number }, b: { x: number; y: number }) {
  let bow = 0
  for (let i = 1; i < 32; i++) {
    const f = i / 32
    const x = a.x + (b.x - a.x) * f - column.x,
      y = a.y + (b.y - a.y) * f - column.y
    if (Math.abs(x) >= column.radius) continue
    bow = Math.max(bow, (Math.sqrt(column.radius ** 2 - x * x) - y) / (4 * f * (1 - f)))
  }
  return bow
}
// A mark can run off the glass, where it leaves no sand. The tool stops at
// the edge instead of climbing into the frame.
export const withinGlass = <P extends { x: number; y: number }>(p: P) => ({
  ...p, x: Math.min(width, Math.max(0, p.x)), y: Math.min(height, Math.max(0, p.y)),
})
const flight = (a: Point, b: Point) => 0.22 + Math.hypot(a.x - b.x, a.y - b.y) / 1350

// All coordinates are the centre of the wrist. The wheel head carries
// pouring cartridges on its offset chute, drawing tools on the spindle.
// `delay` holds the first pickup back, for example while the arm dials in
// the table light before it draws.
export function schedule(samples: Contact[], head: Head, pourHeight: number, fallback: Material = 'river', bridge = false, delay = 0) {
  const tank = reservoir()
  const exchanges: Exchange[] = []
  const clicks: number[] = []
  const offset = (tool: Tool) => (head === 'wheel' && pours(tool) ? wheelOffset : 0)
  const contact = (s: Contact) => ({
    x: s.x - offset(s.attachment),
    y: s.y,
    rest: bridge ? undefined : { x: withinGlass(s).x - offset(s.attachment), y: withinGlass(s).y },
    z: s.action !== 'pour' ? 0 : head === 'sleeve' && !bridge ? gap : pourHeight,
  })
  function transfer(from?: Contact, to?: Contact, refill?: Material) {
    const start = from?.t ?? delay
    const stops: Stop[] = []
    let here: Point = park
    let t = start
    let mounted = from?.attachment
    let lock = mounted ? 1 : 0
    let nozzle = Number(from?.action === 'pour')
    function stop(at: Point, dt: number, phase: Stop['phase']) {
      t += dt
      const last = stops.at(-1)
      const { x, y } = at.rest ?? at
      const bow = last && !bridge && (phase === 'Approach' || phase === 'Traverse') ? around(last, { x, y }) : 0
      here = at
      stops.push({ x, y, z: at.z, t, phase, mounted, lock, nozzle, ...(bow > 0 && { bow }) })
    }
    function visit(tool: Tool, load: boolean) {
      const seat = dock(tool)
      seat.x -= offset(tool)
      const above = { ...seat, z: clear }
      nozzle = Number(pours(tool))
      stop(above, flight(here, above), 'Approach')
      stop(seat, 0.32, 'Seat')
      lock = Number(load)
      mounted = load ? tool : undefined
      stop(seat, 0.18, load ? 'Lock' : 'Release')
      clicks.push(t)
      stop(seat, 0.08, 'Lift')
      stop(above, 0.29, 'Lift')
    }
    function waypoint(x: number, y: number) {
      const at = { x, y, z: clear }
      stop(at, flight(here, at), 'Traverse')
    }
    function service(kind: Material, amount: number) {
      const x = pickup.x - offset(to!.attachment)
      const above = { x, y: pickup.y, z: clear }
      const returning = amount < 0
      // Scoop across the dish at right angles to the shutter's rod, which
      // reaches out to the near right and has to stay inside the rim.
      const along = (d: number) => returning ? above : { ...above, x: x + 2.5 * d, rest: { x: x + d, y: above.y - d } }
      const entry = along(-8), exit = along(8)
      stop(entry, flight(here, entry), 'Approach')
      stop({ ...entry, z: returning ? 64 : 32 }, 0.28, 'Dip')
      const begin = t
      const duration = 0.22 + 0.46 * Math.abs(amount) / capacity
      stop({ ...exit, z: returning ? 64 : 30 }, duration, returning ? 'Return' : 'Refill')
      tank.record(kind, begin, t, amount, from?.dose ?? 0)
      stop(above, 0.28, 'Lift')
    }
    const origin = from ? contact(from) : park
    stop(origin, 0, 'Lift')
    if (from) stop(origin, from.guided ? from.guided.close - start + drain : 0.085, 'Lift')
    stop({ ...origin, z: clear }, 0.23, 'Lift')
    const cleared = t
    // A chapter break clears the picture before changing tools. The pause
    // has real duration even when both scenes use the same attachment.
    if (from?.hold && to) {
      waypoint(park.x, park.y)
      from.parkedAt = t
      if (bridge) nozzle = Number(to.action === 'pour')
      stop({ ...park, z: clear }, from.hold, 'Park')
    }
    if (!bridge && from?.attachment !== to?.attachment) {
      if (from) visit(from.attachment, false)
      if (to) visit(to.attachment, true)
    }
    if (refill) {
      nozzle = 1
      // Skirt the fixed shoulder on the way across from the rack or pane.
      if (!bridge && from?.attachment !== to?.attachment) {
        waypoint(905, -12)
        waypoint(402, -12)
      } else if (!bridge && origin.x > 465) waypoint(402, -12)
      if (tank.material && tank.material !== refill && tank.held > 0) {
        service(tank.material, -tank.held)
        waypoint(bridge ? 670 : 402, -12)
      }
      const spin = tank.rotate(refill, t)
      if (spin) stop(here, spin, 'Rotate')
      service(refill, capacity - tank.held)
    }
    const dest = to ? contact(to.start || !from ? to : from) : park
    if (!bridge && refill && dest.x > 465) waypoint(402, -12)
    if (!to) nozzle = 0
    stop({ ...dest, z: clear }, flight(here, dest), 'Traverse')
    stop(dest, 0.26, to ? 'Lower' : 'Park')
    exchanges.push({ start, cleared, end: t, from, to, stops })
    return t
  }
  let shift = 0
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i],
      prev = samples[i - 1]
    const guided = !bridge && head === 'sleeve' && s.action === 'pour'
    const dose = (s.dose ?? 0) - (prev?.dose ?? 0)
    const kind = s.material ?? fallback
    const refill = s.action === 'pour' && (tank.material !== kind || dose > tank.held)
    if (prev?.hold || refill || (!bridge && s.attachment !== prev?.attachment)) {
      const end = transfer(prev, s, refill ? kind : undefined)
      if (prev && !s.start) {
        // Resume at the closed gate, retaining the original segment time.
        s.resume = end
        shift += end - prev.t
      } else shift = end - s.t
    } else if (prev?.guided && guided && s.start && Math.hypot(s.x - prev.x, s.y - prev.y) > longMove) {
      // Reserve both vertical strokes without stealing time from the traverse.
      shift += 2 * strokeTime
    }
    s.t += shift
    if (guided) {
      // A dot needs time to open even though it has a single sample.
      const open = s.start || !prev?.guided ? s.t : (s.resume ?? prev.guided.open)
      s.guided = { open, close: Math.max(s.t, open + gateTime) }
    }
    tank.dispense(dose)
  }
  const end = bridge ? (samples.at(-1)?.t ?? 0) + 1.2 : samples.length ? transfer(samples.at(-1)) : 0
  return { exchanges, clicks, end, tank, bridge, at: (time: number) => exchangeAt({ exchanges }, time) }
}
export type ToolPlan = ReturnType<typeof schedule>

// Stateless evaluation makes seeks into the middle of a handoff reversible.
export function exchangeAt(plan: { exchanges: Exchange[] }, t: number) {
  let lo = 0,
    hi = plan.exchanges.length
  while (lo < hi) {
    const m = (lo + hi) >>> 1
    if (plan.exchanges[m].start <= t) lo = m + 1
    else hi = m
  }
  const event = plan.exchanges[Math.max(0, lo - 1)]
  if (!event || t < event.start || (t >= event.end && event.to) || (event.from && t === event.start)) return
  if (t >= event.end) return { pose: event.stops.at(-1)!, event }
  const i = event.stops.findIndex((s) => s.t > t)
  const a = event.stops[i - 1],
    b = event.stops[i]
  const u = (t - a.t) / (b.t - a.t)
  const f = u * u * u * (10 + u * (6 * u - 15))
  const mix = (x: number, y: number) => x + (y - x) * f
  const pose: ChangePose = {
    x: mix(a.x, b.x),
    y: mix(a.y, b.y) + 4 * (b.bow ?? 0) * f * (1 - f),
    z: mix(a.z, b.z),
    lock: mix(a.lock, b.lock),
    nozzle: mix(a.nozzle, b.nozzle),
    mounted: a.mounted,
    phase: b.phase,
  }
  return { pose, event }
}

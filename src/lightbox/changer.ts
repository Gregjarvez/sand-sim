import type { Contact } from './gesture.ts'
import type { Stroke } from './sand.ts'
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
export function toolFor(s: Pick<Stroke, 'tool' | 'tip' | 'action' | 'radius' | 'clump'>): Tool {
  if (s.action === 'pour')
    return s.clump ? 'gravel' : s.radius <= 6 ? 'micro' : s.radius <= 22 ? 'precision' : 'diffuser'
  if (s.action === 'lift') return 'suction'
  if (s.tool === 'blend') return 'brush'
  if (s.tool === 'palm') return 'blade'
  return s.tip ?? 'stylus'
}

type Point = { x: number; y: number; z: number }
export type ChangePose = Point & {
  mounted?: Tool
  lock: number
  nozzle: number
  phase: 'Approach' | 'Seat' | 'Release' | 'Lock' | 'Turn' | 'Lift' | 'Traverse' | 'Lower' | 'Park'
}
type Stop = ChangePose & { t: number }
export type Exchange = { start: number; end: number; stops: Stop[]; from?: Contact; to?: Contact }
export const park = { x: 680, y: -28, z: 53 }
const clear = 96
const flight = (a: Point, b: Point) => 0.22 + Math.hypot(a.x - b.x, a.y - b.y) / 1350

// All coordinates are the centre of the wrist. The wheel head carries
// pouring cartridges on its offset chute, drawing tools on the spindle.
export function schedule(samples: Contact[], head: Head, pourHeight: number) {
  const exchanges: Exchange[] = []
  const clicks: number[] = []
  const offset = (tool: Tool) => (head === 'wheel' && pours(tool) ? wheelOffset : 0)
  const contact = (s: Contact) => ({
    x: s.x - offset(s.attachment),
    y: s.y,
    z: s.action === 'pour' ? pourHeight : 0,
  })
  function transfer(from?: Contact, to?: Contact) {
    const start = from?.t ?? 0
    const stops: Stop[] = []
    let t = start
    let mounted = from?.attachment
    let lock = mounted ? 1 : 0
    let nozzle = Number(from?.action === 'pour')
    function stop(at: Point, dt: number, phase: Stop['phase']) {
      t += dt
      stops.push({ x: at.x, y: at.y, z: at.z, t, phase, mounted, lock, nozzle })
    }
    function visit(tool: Tool, load: boolean) {
      const seat = dock(tool)
      seat.x -= offset(tool)
      const above = { ...seat, z: clear }
      nozzle = Number(pours(tool))
      stop(above, flight(stops.at(-1)!, above), 'Approach')
      stop(seat, 0.32, 'Seat')
      lock = Number(load)
      mounted = load ? tool : undefined
      stop(seat, 0.18, load ? 'Lock' : 'Release')
      clicks.push(t)
      stop(seat, 0.08, 'Lift')
      stop(above, 0.29, 'Lift')
    }
    const origin = from ? contact(from) : park
    stop(origin, 0, 'Lift')
    if (from) stop(origin, 0.085, 'Lift')
    stop({ ...origin, z: clear }, 0.23, 'Lift')
    if (from) visit(from.attachment, false)
    if (to) visit(to.attachment, true)
    const dest = to ? contact(to) : park
    if (!to) nozzle = 0
    stop({ ...dest, z: clear }, flight(stops.at(-1)!, dest), 'Traverse')
    stop(dest, 0.26, to ? 'Lower' : 'Park')
    exchanges.push({ start, end: t, from, to, stops })
    return t
  }
  let shift = 0
  for (let i = 0; i < samples.length; i++) {
    const s = samples[i],
      prev = samples[i - 1]
    if (!prev || s.attachment !== prev.attachment) shift = transfer(prev, s) - s.t
    s.t += shift
  }
  const end = samples.length ? transfer(samples.at(-1)) : 0
  return { exchanges, clicks, end }
}
export type ToolPlan = ReturnType<typeof schedule>

// Stateless evaluation makes seeks into the middle of a handoff reversible.
export function exchangeAt(plan: ToolPlan, t: number) {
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
    y: mix(a.y, b.y),
    z: mix(a.z, b.z),
    lock: mix(a.lock, b.lock),
    nozzle: mix(a.nozzle, b.nozzle),
    mounted: a.mounted,
    phase: b.phase,
  }
  return { pose, event }
}

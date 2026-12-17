import { scale } from '../tools/film.ts'
import { bearing, fallTime, type Pose } from '../tools/gesture.ts'
import { release, spoutAt, streamDuration } from '../tools/prelude.ts'
import { height, width } from '../sand/sand.ts'

// The drawing machine: a bridge rides two rails along the long edges of
// the tray and a carriage slides along it. A turning blade hangs from one
// side of the carriage and a sand dipper from the other, so that neither
// the bridge nor the carriage ever covers the mark being made. Lengths are
// glass pixels, heights are above the sand.
export const blade = 180
export const reach = 70
// The bridge can leave the glass at either end and the carriage can travel
// out over the supply bowl beyond the far rail.
export const travel = { left: -50, right: width + 110, far: -330, near: height + 56 }
const dipperRest = 206
// The blade hops just clear of the rim between marks. For the trip to the
// bowl it is stowed higher and turned along the bridge, clear of the rails.
const hop = 46
const stow = 90

export interface Rig {
  // Where the bridge stands along the rails, and the carriage along it.
  bridge: number
  carriage: number
  // The blade's angle on the glass, measured like a compass on the picture,
  // and the height of its edge above the sand.
  yaw: number
  lift: number
  // Height of the dipper's spout.
  spout: number
  // How much of the machine's attention is on the dipper, from 0 to 1.
  pouring: number
}

const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))

// The planner stops at the surface of the sand in the bowl. The spout
// goes on a little below it to fill.
const plunge = (z: number) => z - 34 * ease((130 - z) / 52)

export const parked: Rig = {
  bridge: travel.right,
  carriage: travel.near,
  yaw: Math.PI / 2,
  lift: stow,
  spout: dipperRest,
  pouring: 0,
}

// The machine at one moment of the planned path. It is a function of time
// alone, so a seek and a continuous pass place every part identically.
export function drive(path: (t: number) => Pose | undefined, t: number): Rig {
  const pose = path(t)
  if (!pose) return parked
  const pouring = clamp(pose.scoop?.blend ?? pose.outlet ?? 0)
  // During the pour the spout leads the sand that is landing, by as far
  // as it travels while a grain falls.
  // A mark can run off the glass. The blade stops at the edge until it lifts.
  const free = pose.serviceHeight !== undefined ? 1 : Math.max(pose.lift, pouring)
  let x = mix(clamp(pose.x, 0, width), pose.x, free),
    y = mix(clamp(pose.y, 0, height), pose.y, free)
  if (pouring && !pose.outlet) {
    const over = ease((t - release + 0.3) / 0.3) * (1 - ease((t - release - streamDuration) / 0.3))
    const spout = spoutAt(t)
    x += over * (spout.x - x)
    y += over * (spout.y - y)
  }
  // Line the blade up with the travel over the next few millimetres. At
  // rest it settles on the same bearing as the contact with the sand.
  const before = path(t - 0.07) ?? pose,
    after = path(t + 0.07) ?? pose
  const rest = bearing(pose.x, pose.y)
  const heading = Math.atan2(after.y - before.y - 0.8 * Math.cos(rest), after.x - before.x + 0.8 * Math.sin(rest))
  // Turned across its travel, the blade clears a track as wide as the mark.
  const across = Math.asin(clamp((2 * pose.radius) / blade))
  const direction = pose.bladeAngle ?? heading + across
  let c = Math.cos(direction),
    s = Math.sin(direction)
  // Near the rim the blade turns alongside it, so that neither end swings
  // into the frame. In a corner it favours the long rail.
  const half = blade / 2 + 10
  const roomX = clamp(Math.min(pose.x, width - pose.x) / half)
  const roomY = clamp(Math.min(pose.y, height - pose.y) / half)
  if (Math.abs(c) > roomX) {
    c = Math.sign(c) * roomX
    s = (s < 0 ? -1 : 1) * Math.sqrt(1 - c * c)
  }
  if (Math.abs(s) > roomY) {
    s = Math.sign(s) * roomY
    c = (c < 0 ? -1 : 1) * Math.min(roomX, Math.sqrt(1 - s * s))
  }
  // Where an end of the blade passes over a long rail, a lifted blade goes
  // higher, over the trucks and the knobs beyond them.
  const roomAcross = clamp((Math.min(pose.y, height - pose.y) - (blade / 2) * Math.abs(s)) / 90)
  // Stowed, it lies along the bridge. The blade is the same either way
  // round, so take the shorter turn.
  const yaw = Math.atan2(s, c)
  const along = yaw < 0 ? -Math.PI / 2 : Math.PI / 2
  // It has to lie that way between the uprights, which stand on the rails.
  const leaving = pose.lift * ease((18 - Math.min(pose.y, height - pose.y)) / 30)
  return {
    bridge: clamp(x + reach * (1 - 2 * pouring), travel.left, travel.right),
    carriage: clamp(y, travel.far, travel.near),
    yaw: mix(yaw, along, Math.max(ease(pouring), leaving)),
    lift: Math.max(mix(hop, stow, ease(1 - roomAcross)) * pose.lift, stow * ease(pouring)),
    // Clear the far rail, which the spout crosses on its way to the dishes.
    spout: pose.serviceHeight !== undefined ? Math.max(pose.serviceHeight, pose.y > -60 && pose.y < 0 ? 62 : 0) : mix(
      dipperRest,
      pose.outlet
        ? 0.5 * 9810 * scale * fallTime ** 2
        : plunge((pose.scoop?.height ?? dipperRest / scale) * scale),
      pouring,
    ),
    pouring,
  }
}

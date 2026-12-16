import { Euler, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import type { Orientation } from './delivery.ts'
import { hopperReach, type Head } from '../tools/dispenser.ts'
import { left, scale, top } from '../tools/film.ts'
import { visorHeight, visorZ, type Pivot, type Spindle } from '../robot/pivot.ts'
import { height, width } from '../sand/sand.ts'

// A camera on a boom over the table. Angles are in degrees and lengths in
// centimetres, measured from the centre of the glass as seen from its long
// near side: x to the right, y away and z above the sand.
export interface View {
  // Around the table. Zero stands at the near side, positive to its right.
  orbit: number
  // Above the table. Ninety looks straight down.
  tilt: number
  distance: number
  // Focal length on a full-frame sensor, turned with the film: its 36 mm
  // side runs along the long side of the picture.
  lens: number
  x: number
  y: number
  z: number
  roll: number
  // Aperture as an f-number. The lens focuses on the point it aims at.
  stop: number
}

export const views = {
  // Looking almost straight down, as a rostrum camera would, with the tray
  // across the full width of the picture.
  crane: { orbit: 0, tilt: 84, distance: 160, lens: 50, x: 0, y: 2, z: 0, roll: 0, stop: 2.8 },
  near: { orbit: -14, tilt: 56, distance: 122, lens: 40, x: 0, y: 1, z: 0, roll: 0, stop: 2.8 },
  side: { orbit: -38, tilt: 36, distance: 120, lens: 40, x: 0, y: 0, z: 0, roll: 0, stop: 2.8 },
  low: { orbit: -50, tilt: 17, distance: 95, lens: 50, x: -4, y: 0, z: 4, roll: 0, stop: 2.8 },
  // The same framing as the flat plate, through a long lens.
  overhead: { orbit: 0, tilt: 90, distance: 268.9, lens: 85, x: 0, y: -11.1, z: 0, roll: 0, stop: 2.8 },
} satisfies Record<string, View>
export type Preset = keyof typeof views

// The same positions for a landscape film. The tray is wider than it is
// deep, so each view stands closer to frame it as fully as the vertical
// film does. The overhead keeps the landscape flat plate's framing: its
// full width, centred on the glass.
export const landscapeViews = {
  crane: { ...views.crane, distance: 122 },
  near: { ...views.near, distance: 93 },
  side: { ...views.side, distance: 90 },
  low: { ...views.low, distance: 62 },
  overhead: { ...views.overhead, distance: 151.3, y: 0 },
} satisfies Record<Preset, View>

// How a drawing lies on the tray. Across: upright as seen from the long
// near side. Along: its top runs to the tray's left end, filmed from the
// right end, so a tall subject fills a vertical film.
export type Axis = 'across' | 'along'
export const axes = { across: 'Across the tray', along: 'Along the tray' } as const satisfies Record<Axis, string>
// The camera's orbit for a drawing laid along the tray.
export const turn = (axis: Axis = 'across') => (axis === 'along' ? 90 : 0)

// The same positions from the right end, each as much closer or farther
// as it takes to frame the glass the way the view does from the front.
function alongTray(presets: Record<Preset, View>, orientation: Orientation) {
  const fit = (v: View) =>
    Math.max(...[[0, 0], [width, 0], [0, height], [width, height]].map(([x, y]) => required(v, x, y, 0, 1.8, orientation)))
  const result = {} as Record<Preset, View>
  for (const name of Object.keys(presets) as Preset[]) {
    const v = presets[name]
    const along = { ...v, orbit: v.orbit + 90 }
    const distance = Math.round(((v.distance * fit(along)) / fit(v)) * 10) / 10
    result[name] = { ...along, distance }
  }
  return result
}
let turned: Record<Orientation, Record<Preset, View>> | undefined

export function viewsFor(orientation: Orientation = 'portrait', axis: Axis = 'across'): Record<Preset, View> {
  const presets = orientation === 'landscape' ? landscapeViews : views
  if (axis === 'across') return presets
  turned ??= { portrait: alongTray(views, 'portrait'), landscape: alongTray(landscapeViews, 'landscape') }
  return turned[orientation]
}

// Keep legacy positions readable as custom views in saved films.
export const viewNames = {
  crane: 'Above the tray',
  side: 'Three-quarter',
  low: 'Low across the sand',
}

export const limits: Record<keyof View, [number, number]> = {
  orbit: [-180, 180],
  tilt: [4, 90],
  distance: [25, 400],
  lens: [18, 135],
  x: [-90, 90],
  y: [-90, 90],
  z: [0, 60],
  roll: [-45, 45],
  stop: [1.4, 16],
}

export function clampView(view: View): View {
  const next = { ...view }
  for (const key of Object.keys(limits) as (keyof View)[]) {
    const [lo, hi] = limits[key]
    next[key] = Math.max(lo, Math.min(hi, Number.isFinite(next[key]) ? next[key] : views.crane[key]))
  }
  return next
}

export function parseView(saved: unknown): View | undefined {
  if (typeof saved === 'string' && Object.hasOwn(views, saved)) return { ...views[saved as Preset] }
  if (!saved || typeof saved !== 'object') return
  const fields = saved as Record<string, unknown>
  const view = { ...views.crane }
  for (const key of Object.keys(limits) as (keyof View)[]) {
    // A view saved before a control existed keeps that control's default.
    if (fields[key] === undefined) continue
    if (typeof fields[key] !== 'number') return
    view[key] = fields[key]
  }
  return clampView(view)
}

export function presetOf(view: View, orientation: Orientation = 'portrait', axis: Axis = 'across') {
  const presets = viewsFor(orientation, axis)
  return (Object.keys(viewNames) as Preset[]).find((name) =>
    (Object.keys(limits) as (keyof View)[]).every((key) => presets[name][key] === view[key]),
  )
}

// How far an automatic camera stands for a landscape film. Close shots
// keep the subject across the same short side of the picture; wide shots
// move in as far as the presets do, since the tray fills a landscape frame.
export function standOff(distance: number, orientation: Orientation = 'portrait') {
  if (orientation !== 'landscape') return distance
  const u = Math.max(0, Math.min(1, (distance - 60) / 60))
  return distance * (1 - 0.24 * u * u * (3 - 2 * u))
}

// Carry a fixed view across a change of orientation. A named position
// becomes the same position for the new frame; a custom view keeps its
// lens and angle and stands as much closer or farther as the presets do.
export function reorient(
  view: View,
  from: Orientation,
  to: Orientation,
  fromAxis: Axis = 'across',
  toAxis: Axis = fromAxis,
): View {
  if (from === to && fromAxis === toAxis) return view
  const preset = presetOf(view, from, fromAxis)
  const target = viewsFor(to, toAxis)
  if (preset) return { ...target[preset] }
  const before = viewsFor(from, fromAxis).crane
  let orbit = view.orbit + turn(toAxis) - turn(fromAxis)
  if (orbit > 180) orbit -= 360
  return clampView({ ...view, orbit, distance: (view.distance * target.crane.distance) / before.distance })
}

// How the operator carries the camera through the film.
export const moves = {
  still: 'Locked off',
  handheld: 'Handheld',
  push: 'Slow push in',
  arc: 'Slow arc',
} as const
export type Move = keyof typeof moves

// Breathing and small corrections of a held camera. A few incommensurate
// periods never repeat within a film, and any frame can be found again.
function sway(t: number, phase: number) {
  return (
    0.5 * Math.sin(0.83 * t + phase) +
    0.3 * Math.sin(1.37 * t + 2.3 * phase) +
    0.14 * Math.sin(2.91 * t + 0.7 * phase) +
    0.06 * Math.sin(5.3 * t + 1.9 * phase)
  )
}

// The view at one moment. Seconds are on the screen's clock and progress
// runs from the start of the move to its end. Amount scales a push or arc.
export function travel(view: View, move: Move, seconds: number, progress: number, amount = 1): View {
  if (move === 'still') return view
  const hold = move === 'handheld' ? 1 : 0.45
  const u = Math.max(0, Math.min(1, progress))
  const ease = u * u * (3 - 2 * u)
  // Hands shake the long end of a lens more than a wide one.
  const shake = hold * Math.sqrt(view.lens / 35)
  return {
    ...view,
    orbit: view.orbit + 0.34 * shake * sway(seconds, 0.4) + (move === 'arc' ? 16 * amount * (ease - 0.5) : 0),
    tilt: Math.min(90, view.tilt + 0.26 * shake * sway(seconds, 1.7)),
    roll: view.roll + 0.2 * shake * sway(seconds, 3.1),
    x: view.x + 0.22 * hold * sway(seconds * 0.7, 4.6),
    y: view.y + 0.22 * hold * sway(seconds * 0.7, 5.9),
    distance: view.distance * (1 + 0.004 * hold * sway(seconds * 0.6, 7.2) - (move === 'push' ? 0.16 * amount * ease : 0)),
  }
}

// World units are the table pixels of the flat plate: X to the right,
// -Y towards the near side and Z above the glass.
const cm = 10 * scale
export const centre = { x: left + width / 2, y: -top - height / 2 }
const radians = Math.PI / 180
const target = new Vector3()

export function aim(camera: PerspectiveCamera, view: View, orientation: Orientation = 'portrait') {
  const o = view.orbit * radians
  const t = view.tilt * radians
  const r = view.roll * radians
  const d = view.distance * cm
  target.set(centre.x + view.x * cm, centre.y + view.y * cm, view.z * cm)
  camera.position.set(
    target.x + d * Math.sin(o) * Math.cos(t),
    target.y - d * Math.cos(o) * Math.cos(t),
    target.z + d * Math.sin(t),
  )
  // Carry the top of the frame smoothly through the vertical, where a
  // fixed up axis would spin the picture.
  camera.up.set(
    -Math.sin(o) * Math.sin(t) * Math.cos(r) + Math.cos(o) * Math.sin(r),
    Math.cos(o) * Math.sin(t) * Math.cos(r) + Math.sin(o) * Math.sin(r),
    Math.cos(t) * Math.cos(r),
  )
  camera.lookAt(target)
  const { up, aspect } = gate(orientation)
  camera.fov = (2 * Math.atan(up / view.lens)) / radians
  camera.aspect = aspect
  camera.near = 60
  camera.far = 16000
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  return camera
}

// How far away the lens is focused, in world units, and the radius in
// pixels of the disc that a point at infinity spreads into. The 36 mm side
// of the gate spans the long side of the picture, 1920 pixels at 1080p.
export function focus(view: View, long = 1920) {
  const distance = view.distance * cm
  const subject = view.distance * 10
  const blur =
    view.stop >= 16 ? 0 : ((view.lens * view.lens) / (view.stop * (subject - view.lens))) * (long / 36) * 0.5
  return { distance, blur }
}

// Where a point in the picture meets the glass, in glass pixels. (u, v)
// runs from the top left of the frame to the bottom right.
const ray = new Vector3()
export function onGlass(camera: PerspectiveCamera, u: number, v: number): [number, number] | undefined {
  ray
    .set(2 * u - 1, 1 - 2 * v, 0.5)
    .unproject(camera)
    .sub(camera.position)
  if (ray.z > -1e-6) return
  const k = -camera.position.z / ray.z
  return [camera.position.x + k * ray.x - left, -(camera.position.y + k * ray.y) - top]
}

// Where a point of the set appears in the picture, (0, 0) top left to
// (1, 1) bottom right. Glass pixels lie at z = 0, with y down.
const point = new Vector3()
export function inFrame(camera: PerspectiveCamera, x: number, y: number, z = 0): [number, number] | undefined {
  point.set(x + left, -(y + top), z).project(camera)
  if (point.z < -1 || point.z > 1) return
  return [(point.x + 1) / 2, (1 - point.y) / 2]
}

// Keep the renderer and review crops on the same physical gimbal.
const swivel = new Euler()
const roll = new Quaternion()
const front = new Vector3(0, 0, 1)
export function visorRotation(out: Quaternion, face: NonNullable<Pivot['scout']>, lens: Quaternion) {
  out.setFromEuler(swivel.set(Math.PI / 2 - face.pitch, 0, face.yaw, 'ZXY'))
  if (face.viewer) out.slerp(lens, face.viewer)
  return out.multiply(roll.setFromAxisAngle(front, -face.tilt))
}

// Project the actual faceplate between the eyes, not the hinge behind it.
const orientation = new Quaternion()
const offset = new Vector3()
const across = new Vector3()
export function visorInFrame(camera: PerspectiveCamera, p: Pivot, lift = p.scout?.lift ?? 0) {
  const x = p.x + (p.scout?.sway ?? 0)
  const y = p.y + (p.scout?.forward ?? 0)
  const z = visorZ(p, lift)
  let eyes
  if (p.scout) {
    visorRotation(orientation, p.scout, camera.quaternion)
    offset.set(p.scout.gaze, 0, 27).applyQuaternion(orientation)
    eyes = inFrame(camera, x + offset.x, y - offset.y, z + offset.z)
  }
  const centre = inFrame(camera, x, y, z)
  across.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(60)
  const edge = inFrame(camera, x + across.x, y - across.y, z + across.z)
  if (!centre || !edge) return
  return { eyes, x: centre[0], y: centre[1], width: 2 * Math.hypot(edge[0] - centre[0], (edge[1] - centre[1]) / camera.aspect) }
}

// The 36 mm side of the gate runs along the long side of the picture. A
// vertical film is 20.25 mm across, a landscape film 20.25 mm tall.
export function gate(orientation: Orientation = 'portrait') {
  const short = (18 * 9) / 16
  return orientation === 'landscape'
    ? { across: 18, up: short, aspect: 16 / 9 }
    : { across: short, up: 18, aspect: 9 / 16 }
}

// Project the foot and the cap of the
// spindle onto the camera axes to find a safe distance for the lens.
export function required(v: View, x: number, y: number, z: number, margin: number, orientation: Orientation = 'portrait') {
  const { across: sideGate, up } = gate(orientation)
  const dx = (x - width / 2) / cm - v.x,
    dy = (height / 2 - y) / cm - v.y
  const yaw = (v.orbit * Math.PI) / 180,
    pitch = (v.tilt * Math.PI) / 180
  const across = dx * Math.cos(yaw) + dy * Math.sin(yaw)
  const depth = dx * Math.sin(yaw) - dy * Math.cos(yaw)
  const cap = z / cm - v.z
  const side = ((Math.abs(across) + margin) * v.lens) / (sideGate * 0.94)
  const high = ((Math.abs(-depth * Math.sin(pitch) + cap * Math.cos(pitch)) + margin) * v.lens) / (up * 0.94)
  const low = ((Math.abs(-depth * Math.sin(pitch) - v.z * Math.cos(pitch)) + margin) * v.lens) / (up * 0.94)
  return Math.max(side, high, low) + depth * Math.cos(pitch) + cap * Math.sin(pitch)
}

export function fitHead(view: View, tip: Spindle, head: Head, scout = false, orientation: Orientation = 'portrait') {
  const minimum = required(view, tip.x, tip.y, 200 + tip.z + 42 * tip.nozzle, 1.8, orientation)
  const metered = head === 'wheel'
  const hopperX = tip.x + (metered ? hopperReach : -hopperReach)
  const hopper = required(view, hopperX, tip.y + (metered ? 0 : 17), 246 + tip.z, 2, orientation)
  // Include the visor at the top of its bounce, with room for both fins.
  const ears = scout ? required(view, tip.x, tip.y, visorHeight + 50 + tip.z, 3.8, orientation) : 0
  return Math.max(minimum, hopper, ears)
}

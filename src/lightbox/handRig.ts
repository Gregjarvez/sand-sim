import { Euler, Quaternion, Vector3 } from 'three'
import { armAngle, type Pose } from './gesture.ts'
import { scale } from './film.ts'

// All kinematics are in millimetres, +Y towards the top of the glass
// and +Z towards the camera. Only the targets arrive in glass pixels.
export { scale }
export const forearm = 264
export const upperArm = 321
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (x: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, x))
const ease = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x))
const softMin = (a: number, b: number, width: number) => (a + b - Math.hypot(a - b, width)) / 2
const softMax = (a: number, b: number, width: number) => -softMin(-a, -b, width)

// The artist stands at the lower right. As the wrist moves beyond reach,
// the shoulder leans forward along the table. Keep some bend even at the
// bowl so that the elbow never snaps through a straight-arm singularity.
function reachArm(wrist: Vector3, trackX: number, trackY: number) {
  const lean = ease((1000 - trackY) / 1200)
  const dx = softMin(softMax((1157 + 0.14 * trackX) / scale - wrist.x, 54, 67), 514, 17)
  const span = forearm + upperArm - 19
  const room = span * span - dx * dx
  const dz = softMin(softMax(354 - 117 * lean - wrist.z, 84, 36), Math.sqrt(room - 152 ** 2), 48)
  const dy = softMin(softMax(1870 / scale + wrist.y, 298, 88), Math.sqrt(room - dz * dz), 89)
  const shoulder = new Vector3(dx, -dy, dz)
  const distance = shoulder.length()
  const along = (forearm ** 2 - upperArm ** 2 + distance ** 2) / (2 * distance)
  const radius = Math.sqrt(Math.max(0, forearm ** 2 - along ** 2))
  const axis = shoulder.clone().normalize()
  // On the circle of possible elbows, favour the right side of the
  // body and let the elbow hang below the line to the shoulder.
  const out = new Vector3(-axis.y, axis.x, 0).normalize()
  const low = new Vector3().crossVectors(out, axis)
  const sag = 0.93 * Math.tanh((along * axis.z - 29) / (-0.93 * low.z * radius))
  const elbow = wrist
    .clone()
    .addScaledVector(axis, along)
    .addScaledVector(low, sag * radius)
    .addScaledVector(out, Math.sqrt(1 - sag * sag) * radius)
  shoulder.add(wrist)
  return { elbow, shoulder }
}

export function handRig(rest: Vector3[]) {
  const joints = rest.map(() => new Vector3())
  const rotations = rest.map(() => new Quaternion())
  const planes = [6, 11, 16, 21].map((i) => Math.atan2(rest[i].x - rest[i + 2].x, rest[i + 2].y - rest[i].y))
  const euler = new Euler()
  const frame = new Quaternion()
  const point = (bone: number, p: Vector3) => p.sub(rest[bone]).applyQuaternion(rotations[bone]).add(joints[bone])

  // WebXR supplies independent trackers. Rebuild the parent chain and
  // rotate about each real pivot, including the oblique finger axes.
  function hinge(i: number, parent: number, flex = 0, splay = 0, roll = 0, plane = 0) {
    point(parent, joints[i].copy(rest[i]))
    const q = rotations[i].setFromEuler(euler.set(flex, roll, splay + plane, 'ZYX'))
    if (plane) q.multiply(frame.setFromEuler(euler.set(0, 0, -plane)))
    q.premultiply(rotations[parent])
  }

  function solve(pose: Pose) {
    const { dx, dy, vx, vy, lift, load, hover, precision, palm, follow, scoop } = pose
    const blend = clamp(scoop?.blend ?? 0)
    const curl = blend ? clamp(scoop?.curl ?? 0) : 0
    const tip = blend ? clamp(scoop?.tip ?? 0) : 0
    const gather = clamp(scoop?.gather ?? 0)
    const grip = mix(palm, pose.grip, 0.52)
    const detail = 1 - grip
    const edge = grip * (1 - ease((pose.radius - 19) / 85))
    const trackX = mix(pose.elbowX, pose.x, blend * 0.7)
    const trackY = mix(pose.elbowY, pose.y, blend * 0.7)
    const bearing = armAngle(trackX, trackY)
    const radius = mix(mix(145, 47, grip), 112, blend)
    const guide = new Vector3(
      trackX / scale + radius * Math.sin(bearing),
      -trackY / scale - radius * Math.cos(bearing),
      85,
    )
    const direction = reachArm(guide, trackX, trackY).elbow.sub(guide)
    const reach = Math.atan2(direction.x, -direction.y) - 0.24

    // Resolve small marks in the wrist frame. The index takes the first
    // few millimetres, then wrist deviation and eventually the arm follow.
    const c = Math.cos(reach),
      s = Math.sin(reach)
    const side = Math.tanh((dx * c - dy * s) / 46) * (1 - 0.6 * lift)
    const pull = Math.tanh((dy * c + dx * s) / 29) * (1 - 0.72 * lift)
    const sweep = Math.tanh(vx * c - vy * s)
    const stretch = Math.tanh(vy * c + vx * s)
    const toCup = (drawing: number, cup: number) => mix(drawing, cup, blend)
    const yaw =
      reach +
      toCup(
        -0.079 * side - 0.036 * sweep + 0.13 * grip + 0.041 * pull * detail,
        -0.14 + (0.23 - 0.14 * sweep) * tip,
      )
    const pitch = toCup(
      detail * (-0.285 + 0.041 * pull - 0.018 * side - 0.025 * precision + 0.07 * lift) +
        0.103 * grip +
        0.048 * edge,
      mix(-0.31 - (0.21 + 0.094 * stretch) * tip + 0.16 * curl, -0.44, gather),
    )
    const roll = toCup(
      -0.35 * detail + 0.32 * grip + 0.43 * edge + 0.061 * sweep,
      mix(0.62 + 0.76 * curl - (0.56 - 0.16 * sweep) * tip, 0.035, gather),
    )
    rotations[0].setFromEuler(euler.set(pitch, roll, yaw, 'ZXY'))

    // Opposition comes from the thumb saddle joint. Its last two joints
    // close around the index during pickup and unseal as the cup tips.
    const open = follow[0]
    hinge(
      1,
      0,
      toCup(0.34 - 0.115 * grip - 0.076 * pull * detail, -0.12 - (0.085 + 0.038 * tip) * curl),
      toCup(-0.12 + 0.08 * open - 0.05 * sweep, -0.14),
      toCup(0.18 + 0.21 * grip, -0.25 - 0.416 * curl),
    )
    hinge(
      2,
      1,
      toCup(-0.07 * detail, -0.11 + 0.055 * tip),
      toCup(-0.28 + 0.23 * open, -0.09 * curl),
      toCup(-0.135, -0.14 * curl),
    )
    hinge(3, 2, toCup(-0.14, -0.125), toCup(-0.355 * detail - 0.05 * stretch, -0.12 * curl), -0.1)
    hinge(4, 3)

    for (let digit = 0; digit < 4; digit++) {
      const root = 5 + digit * 5
      const plane = planes[digit]
      // The fourth and fifth metacarpals move with the palm's arch.
      const arch = Math.max(0, digit - 1) * toCup(0.028 * detail, 0.047 * curl)
      hinge(root, 0, -arch, 0.14 * arch, arch)
      let base, bend, spread, twist
      if (digit === 0) {
        base = (0.14 + 0.027 * pull + 0.05 * precision - 0.032 * load - 0.09 * lift) * detail - 0.13 * grip
        bend = (0.365 + 0.285 * pull + 0.047 * precision - 0.046 * load + 0.035 * hover) * detail + 0.23 * grip
        spread = (0.14 - 0.083 * side) * detail + 0.058 * grip
        twist = 0
      } else {
        const relax = follow[digit]
        base = (0.118 + 0.083 * digit + 0.069 * pull - 0.035 * stretch) * detail - (0.13 + 0.04 * digit) * grip
        bend = (1.505 + 0.052 * digit + 0.06 * load - 0.042 * stretch) * detail + 0.47 * grip - 0.27 * relax
        spread = [0, 0.11, 0.22, 0.242][digit] - 0.054 * relax - 0.025 * sweep
        twist = (0.015 + 0.046 * digit) * detail
      }
      const cupBase = 0.15 + 0.027 * digit + (0.6 - 0.031 * digit) * curl
      const cupBend = 0.39 + 0.026 * digit + (0.96 - 0.035 * digit) * curl
      base = toCup(base, cupBase)
      bend = toCup(bend, cupBend)
      spread = toCup(spread, [0.02, 0.105, 0.216, 0.247][digit] - 0.06 * (1 - curl))
      twist = toCup(twist, (-0.045 + 0.065 * digit) * curl)
      hinge(root + 1, root, -base, spread, twist, plane)
      hinge(root + 2, root + 1, -bend, 0, 0, plane)
      const distal = bend * (digit ? 0.62 : 0.56) - (digit ? 0 : 0.073 * load * (1 - blend))
      hinge(root + 3, root + 2, -distal, 0, 0, plane)
      hinge(root + 4, root + 3)
    }

    // Solve backwards from a pad on the actual mesh. The thumb meets
    // the side of the distal index as the fingertips fold under the cup.
    const index = point(8, new Vector3(-19.3, 177.5, -15.1))
    const heel = point(20, new Vector3(26 + 9 * edge, 42 + 11 * edge, -29 + 3 * edge))
    const anchor = index.clone().lerp(heel, palm)
    const thumb = point(3, new Vector3(-80, 93, -49))
    const finger = point(8, new Vector3(-19.9, 170 - 8.2 * curl ** 4, -12))
    const mouth = thumb.clone().lerp(finger, 0.5)
    anchor.lerp(mouth, blend)
    // During grip changes the middle and little fingers can sweep below
    // both contact pads. Carry the wrist high enough to clear them, then
    // return to the exact pad height before touching the glass.
    let low = softMin(softMin(index.z, heel.z, 2), thumb.z - 9, 2)
    for (let i = 1; i < joints.length; i++) low = softMin(low, joints[i].z - (i % 5 === 4 ? 13 : 10), 2)
    const floor = mix(mix(index.z, heel.z, palm), low, mix(ease(lift / 0.22), 1, blend))
    const altitude = 51 * lift - floor
    const wrist = new Vector3(
      pose.x / scale - anchor.x,
      -pose.y / scale - anchor.y,
      scoop?.height === undefined ? altitude : mix(altitude, scoop.height - mouth.z, blend),
    )
    // Let the elbow lead the broader path through a group of marks.
    // Pivot around it for the residual wrist movement, passing only
    // the motion along each bone on to the next joint.
    const lateral = mix(16, -13, grip)
    const steady = new Vector3(
      trackX / scale + lateral * c + radius * s,
      -trackY / scale + lateral * s - radius * c,
      mix(94, 33, grip) + 51 * lift,
    )
    const drift = steady.sub(wrist)
    const followArm = ((1 - blend) * 0.83) / Math.hypot(1, drift.length() / 32)
    const centre = wrist.clone().addScaledVector(drift, followArm)
    const { elbow, shoulder } = reachArm(centre, trackX, trackY)
    elbow.sub(wrist).setLength(forearm).add(wrist)
    shoulder.sub(elbow).setLength(upperArm).add(elbow)
    return { rotations, joints, anchor, index, heel, thumb, mouth, wrist, elbow, shoulder }
  }
  return { solve }
}

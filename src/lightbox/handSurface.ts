import { Euler, Quaternion, type SkinnedMesh, Vector3 } from 'three'
import { forearm, handRig, upperArm } from './handRig.ts'
import type { Pose } from './gesture.ts'
import { subdivide } from './surface.ts'

// Cross-sections along the radius/ulna, elbow and humerus, in mm.
// Broader brachioradialis near the elbow, a hollow above the joint,
// then the belly of the triceps and the cap of the deltoid.
const sections = [
  [26, 26.5, 19.3],
  [36, 26.1, 20.3],
  [51, 27, 21.5],
  [73, 29.6, 24.3],
  [100, 33.5, 28],
  [130, 38, 33.4],
  [162, 41.2, 37],
  [191, 42.2, 39],
  [214, 41, 38],
  [232, 38.3, 35.5],
  [246, 36.6, 33.7],
  [256, 37.5, 33.3],
  [forearm, 38.5, 34.3],
  [275, 37, 34.7],
  [290, 36.8, 36.4],
  [313, 39, 39.5],
  [355, 44, 46.3],
  [398, 47, 49],
  [441, 48, 49],
  [484, 50, 51.2],
  [530, 56, 56.2],
  [forearm + upperArm, 62, 62],
]
const ease = (t: number) => {
  const u = Math.max(0, Math.min(1, t))
  return u * u * (3 - 2 * u)
}

// The asset stores metres in the WebXR coordinate system.
function local(p: Vector3) {
  return new Vector3(p.z * 1000 - 9, 56 - p.y * 1000, p.x * 1000 - 39)
}

export function handSurface(source: SkinnedMesh) {
  const pivots = source.skeleton.bones.map((b) => local(b.getWorldPosition(new Vector3())))
  const rig = handRig(pivots)
  const rest: Vector3[] = []
  const indices: number[] = []
  const remap: number[] = []
  const vertices = new Map<string, number>()
  const weights: { bone: number; weight: number }[][] = []
  const { skinWeight, skinIndex, position } = source.geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const p = local(source.getVertexPosition(i, new Vector3()))
    const key = p
      .toArray()
      .map((n) => n.toFixed(3))
      .join(',')
    const existing = vertices.get(key)
    remap.push(existing ?? rest.length)
    if (existing !== undefined) continue
    vertices.set(key, rest.length)
    rest.push(p)
    const influences = []
    for (let k = 0; k < 4; k++) {
      const weight = skinWeight.getComponent(i, k)
      if (weight) influences.push({ bone: skinIndex.getComponent(i, k), weight })
    }
    weights.push(influences)
  }

  // Remove the flat end cap and continue its actual perimeter into the arm.
  const index = source.geometry.index!
  const rim = new Set<number>()
  // The final twenty vertices are the cap's split normals in right.glb.
  const cap = position.count - 20
  for (let i = 0; i < index.count; i += 3) {
    const a = remap[index.getX(i)],
      b = remap[index.getX(i + 1)],
      c = remap[index.getX(i + 2)]
    if (index.getX(i) >= cap && index.getX(i + 1) >= cap && index.getX(i + 2) >= cap) {
      rim.add(a)
      rim.add(b)
      rim.add(c)
    } else indices.push(a, b, c)
  }
  const angle = (i: number) => Math.atan2((rest[i].z - 0.6) / 18.6, (rest[i].x - 1) / 26)
  const ring = [...rim].sort((a, b) => angle(a) - angle(b))
  let last = ring
  for (const [y, width, depth] of sections) {
    const next = ring.map((id) => {
      const x = Math.cos(angle(id)),
        z = Math.sin(angle(id))
      const belly = Math.exp(-(((y - 172) / 80) ** 2))
      const elbow = Math.exp(-(((y - forearm) / 23) ** 2))
      rest.push(
        new Vector3(
          x * width + 1 - 3 * belly + 2 * elbow,
          -y,
          z * depth + 0.6 - belly * (1.3 + 2.7 * x) + elbow * (3 + z * 2),
        ),
      )
      return rest.length - 1
    })
    last.forEach((a, i) => {
      const j = (i + 1) % last.length
      indices.push(a, next[j], next[i], a, last[j], next[j])
    })
    last = next
  }

  const smooth = subdivide(rest.length, indices)
  const skin = new Float32Array(smooth.count * 3)
  const posed = new Float32Array(skin.length)
  const cage = new Float32Array(rest.length * 3)
  smooth.update(Float32Array.from(rest.flatMap((p) => p.toArray())), skin)
  const sum = new Vector3(),
    v = new Vector3()
  const frame = new Quaternion()
  const dual = pivots.map(() => new Quaternion())
  const rotation = new Quaternion(),
    offset = new Quaternion()
  function accumulate(dst: Quaternion, q: Quaternion, weight: number) {
    dst.set(dst.x + q.x * weight, dst.y + q.y * weight, dst.z + q.z * weight, dst.w + q.w * weight)
  }
  function align(direction: Vector3) {
    const yaw = Math.atan2(direction.x, -direction.y)
    return new Quaternion().setFromEuler(new Euler(-Math.asin(direction.z), 0, yaw, 'ZXY'))
  }
  function update(pose: Pose) {
    const result = rig.solve(pose)
    const { rotations, joints, index, wrist, elbow, shoulder } = result
    const press = pose.load * (1 - pose.lift) * (1 - (pose.scoop?.blend ?? 0))
    // Dual-quaternion skinning keeps the volume of a knuckle as it
    // closes. Store twice the dual part, (translation, 0) * rotation.
    for (let i = 0; i < pivots.length; i++) {
      v.copy(pivots[i]).applyQuaternion(rotations[i]).negate().add(joints[i])
      dual[i].set(v.x, v.y, v.z, 0).multiply(rotations[i])
    }
    for (let i = 0; i < weights.length; i++) {
      const p = rest[i]
      const first = rotations[weights[i][0].bone]
      rotation.set(0, 0, 0, 0)
      offset.set(0, 0, 0, 0)
      for (const { bone, weight } of weights[i]) {
        const w = first.dot(rotations[bone]) < 0 ? -weight : weight
        accumulate(rotation, rotations[bone], w)
        accumulate(offset, dual[bone], w)
      }
      const length = rotation.length()
      sum.copy(p).applyQuaternion(rotation.normalize())
      offset.multiply(rotation.conjugate())
      sum.addScaledVector(v.set(offset.x, offset.y, offset.z), 1 / length)
      const height = sum.z + wrist.z
      if (height < 6) {
        // Pad tissue spreads near the glass. The nail stays rigid.
        const contact = ease((6 - height) / 6)
        const pad =
          press * (1 - pose.palm) * contact * ease((p.y - 157) / 11) * ease(-p.x / 10) * ease((-p.z - 8) / 5)
        sum.x += (sum.x - index.x) * pad * 0.13
        sum.y += (sum.y - index.y) * pad * 0.13
        sum.z += (Math.hypot(height, 1.4) - height) * 0.5 * contact
      }
      sum.toArray(cage, 3 * i)
    }

    // The frame of each ring follows the underlying bone. Spread wrist
    // rotation up the forearm and round the bend over the elbow.
    const lower = elbow.clone().sub(wrist).normalize()
    const upper = shoulder.clone().sub(elbow).normalize()
    const lowerFrame = align(lower)
    const upperFrame = new Quaternion().setFromUnitVectors(lower, upper).multiply(lowerFrame)
    const seam = new Vector3(0, -16, 0).applyQuaternion(rotations[0]).addScaledVector(lower, -16)
    const rounding = 39 + 49 * (1 - lower.dot(upper))
    const centre = new Vector3()
    let i = weights.length
    for (const [y] of sections) {
      const d = y - forearm
      // A quadratic fillet tangent to both bones. A more tightly bent
      // elbow needs a longer transition to keep the inner surface intact.
      const turn = d < -rounding ? 0 : d > rounding ? d : (d + rounding) ** 2 / (4 * rounding)
      centre
        .copy(lower)
        .multiplyScalar(y - turn)
        .addScaledVector(upper, turn)
        .addScaledVector(seam, 1 - ease((y - 16) / 118))
      frame
        .copy(rotations[0])
        .slerp(lowerFrame, ease((y - 17) / 137))
        .slerp(upperFrame, ease(0.5 + d / (2 * rounding)))
      for (let k = 0; k < ring.length; k++, i++) {
        v.set(rest[i].x, 0, rest[i].z)
          .applyQuaternion(frame)
          .add(centre)
          .toArray(cage, 3 * i)
      }
    }
    smooth.update(cage, posed)
    return result
  }
  return { skin, posed, indices: smooth.indices, update, solve: rig.solve }
}

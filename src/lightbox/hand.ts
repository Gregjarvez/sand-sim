import {
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  SkinnedMesh,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { surface } from './sand.ts'
import { subdivide } from './surface.ts'
import type { Pose } from './gesture.ts'
import { left, top } from './stage.ts'
import { vertexShader, fragmentShader } from './skin.ts'

const { scene } = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'lightbox/right.glb')
const source = scene.getObjectByName('r_handMeshNode') as SkinnedMesh
scene.updateMatrixWorld()

// Work in millimetres with the wrist at the origin and the back of the
// hand facing the camera. The source WebXR joints are independent trackers.
function local(p: Vector3) {
  return new Vector3(p.z * 1000 - 9, 56 - p.y * 1000, p.x * 1000 - 39)
}
const pivots = source.skeleton.bones.map((b) => local(b.getWorldPosition(new Vector3())))
const bones = pivots.map(() => new Matrix4())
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
for (let i = 0; i < index.count; i += 3) {
  const a = remap[index.getX(i)],
    b = remap[index.getX(i + 1)],
    c = remap[index.getX(i + 2)]
  // The final twenty vertices are the cap's split normals in right.glb.
  if (index.getX(i) >= 1340 && index.getX(i + 1) >= 1340 && index.getX(i + 2) >= 1340) {
    rim.add(a)
    rim.add(b)
    rim.add(c)
  } else indices.push(a, b, c)
}
const angle = (i: number) => Math.atan2(rest[i].z, rest[i].x)
const ring = [...rim].sort((a, b) => angle(a) - angle(b))
let last = ring
for (const y of [27, 37, 50, 70, 95, 125, 165, 210, 270, 360, 500, 750, 1100]) {
  const next = ring.map((id) => {
    const { x, z } = rest[id]
    const t = Math.min(1, (y - 16) / 210)
    const scale = 1 + 0.72 * Math.sin(t * 1.62) + Math.max(0, y - 220) * 0.00056
    rest.push(new Vector3(x * scale, -y, z * scale))
    return rest.length - 1
  })
  last.forEach((a, i) => {
    const j = (i + 1) % last.length
    indices.push(a, next[j], next[i], a, last[j], next[j])
  })
  last = next
}

const smooth = subdivide(rest.length, indices)
const geometry = new BufferGeometry()
geometry.setIndex(smooth.indices)
const attribute = () => new Float32BufferAttribute(new Float32Array(smooth.count * 3), 3)
const skin = attribute()
smooth.update(Float32Array.from(rest.flatMap((p) => p.toArray())), skin.array)
geometry.setAttribute('rest', skin)
const cage = new Float32Array(rest.length * 3)
const posed = attribute()
geometry.setAttribute('position', posed)
const light = new CanvasTexture(surface(1, 1).canvas)
const uniforms = {
  tray: { value: light },
  contactZ: { value: 0 },
  tension: { value: 0 },
  joints: { value: pivots.map(() => new Vector3()) },
}
const material = new ShaderMaterial({ vertexShader, fragmentShader, uniforms })
const mesh = new Mesh(geometry, material)
mesh.frustumCulled = false
const world = new Scene()
world.add(mesh)
const camera = new OrthographicCamera(0, 1080, 0, -1920, 1, 4000)
camera.position.z = 2000
const canvas = document.createElement('canvas')
const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
export const canShowHand = !!context
let renderer: WebGLRenderer | undefined
const v = new Vector3(),
  sum = new Vector3(),
  part = new Matrix4(),
  pivot = new Matrix4()

function hinge(i: number, parent: number, flex: number, splay = 0, roll = 0) {
  const p = pivots[i]
  bones[i]
    .copy(bones[parent])
    .multiply(pivot.makeTranslation(p))
    .multiply(part.makeRotationY(roll))
    .multiply(part.makeRotationZ(splay))
    .multiply(part.makeRotationX(flex))
    .multiply(pivot.makeTranslation(-p.x, -p.y, -p.z))
}

function renderPose(pose: Pose) {
  if (!context) return
  if (!renderer) {
    renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
    renderer.setSize(1080, 1920, false)
  }
  const { lift, load, dx, dy, vx, vy, grip } = pose
  const x = pose.x + left,
    y = pose.y + top
  const detail = 1 - grip
  const scale = 2.2 + 0.046 * lift

  // Resolve the pad's short-range motion in the hand's local axes. The
  // index can reach sideways and curl before it needs to move the wrist.
  const reach = Math.atan2(959 - left - pose.elbowX, Math.max(820, 2210 - top - pose.elbowY))
  const side = Math.tanh((dx * Math.cos(reach) - dy * Math.sin(reach)) / 60)
  const pull = Math.tanh((dy * Math.cos(reach) + dx * Math.sin(reach)) / 69)
  const sweep = Math.tanh(vx * Math.cos(reach) - vy * Math.sin(reach))
  const stretch = Math.tanh(vy * Math.cos(reach) + vx * Math.sin(reach))
  // A broad wipe rolls onto the outside edge. Short detail strokes
  // come down onto a bent index with the wrist raised above the glass.
  const { precision, hover, follow } = pose
  const edge = grip * (1 - Math.min(1, pose.radius / 93))
  const yaw =
    reach -
    (0.102 * detail + 0.062 * grip) * side -
    0.027 * sweep +
    0.139 * grip +
    0.048 * precision +
    0.22 * edge -
    0.09 * sweep * grip
  const pitch =
    0.012 - detail * (0.39 + 0.127 * pull + 0.014 * stretch + 0.036 * precision) + 0.055 * hover + 0.095 * edge
  const roll =
    0.06 - 0.45 * grip + 0.081 * sweep + 0.037 * side + 0.04 * precision - 0.36 * edge + 0.086 * load * grip
  bones[0].makeRotationZ(yaw).multiply(part.makeRotationX(pitch)).multiply(part.makeRotationY(-roll))

  // Opposition at the base turns the thumb towards the index as the
  // other fingers fold in. The thumb opens in anticipation of a wipe.
  const open = follow[0]
  hinge(
    1,
    0,
    0.31 - 0.17 * grip,
    -0.325 + 0.215 * open - 0.063 * sweep - 0.168 * edge,
    0.39 + 0.29 * grip + 0.18 * edge,
  )
  hinge(2, 1, -0.14 * detail, -0.3 + 0.215 * open)
  hinge(3, 2, -0.18, -0.15 * detail - 0.095 * stretch)
  bones[4].copy(bones[3])
  for (let digit = 0; digit < 4; digit++) {
    const start = 5 + digit * 5
    bones[start].copy(bones[0])
    if (digit === 0) {
      const flex = detail * (0.148 * pull + 0.01 * precision)
      hinge(
        6,
        5,
        0.19 * grip + 0.08 * edge - 0.042 * detail - 0.62 * flex + 0.124 * lift,
        0.131 - 0.121 * detail * side - 0.081 * grip,
      )
      hinge(7, 6, -0.238 * detail - flex - 0.08 * hover - 0.205 * edge - 0.1 * grip)
      hinge(8, 7, -0.164 * detail - 0.33 * flex + 0.123 * load - 0.04)
    } else {
      const relax = follow[digit]
      const bend =
        detail * (0.88 + 0.11 * load - 0.06 * stretch) +
        0.065 * precision -
        0.28 * relax +
        0.23 * edge +
        0.17 * grip
      const spread =
        [0, 0.088, 0.192, 0.278][digit] +
        0.012 * detail -
        0.07 * relax -
        0.027 * sweep -
        grip * [0, 0, 0.053, 0.13][digit]
      const base = 0.38 - 0.049 * digit + 0.045 * relax - 0.085 * pull * detail
      // Each phalanx rotates in the plane of its own finger. The
      // fingers converge towards the thumb when making a loose fist.
      hinge(start + 1, start, base, spread, 0.018 * digit * detail)
      hinge(
        start + 2,
        start + 1,
        -(0.35 + 1.22 * bend + 0.042 * digit),
        0.1 * detail,
        (0.193 + 0.068 * digit + roll) * detail,
      )
      hinge(start + 3, start + 2, -(0.14 + 0.53 * bend), 0.065 * detail)
    }
    bones[start + 4].copy(bones[start + 3])
  }

  // Solve the wrist position from the posed fingertip, preserving contact
  // with the sand even when the proximal and distal joints flex together.
  const tip = new Vector3(-19, 177, -15).applyMatrix4(bones[9])
  const contact = pose.palm
  tip.lerp(new Vector3(21 + 13 * edge, 46 + 14 * edge, -29 + 9 * edge).applyMatrix4(bones[0]), contact)
  // Aim the contact at the mark from a steadier wrist. In the wrist
  // frame, yaw takes lateral error and pitch adjusts projected reach.
  // Limit both corrections so long lines still pull the whole arm along.
  const steady = detail * detail * (1 - 0.48 * lift)
  const right = 65 + 13 * precision
  const down = 326 - 12 * precision + 9 * hover
  const tx = right * Math.cos(reach) + down * Math.sin(reach) - dx
  const ty = down * Math.cos(reach) - right * Math.sin(reach) - dy
  const targetYaw = Math.atan2(tx, ty)
  const turn = steady * 0.158 * Math.tanh((targetYaw - Math.atan2(-tip.x, tip.y)) / 0.18)
  const extension = Math.hypot(tx, ty) / scale - Math.hypot(tip.x, tip.y)
  const incline = steady * 0.146 * Math.tanh(extension / (0.18 * Math.max(68, -tip.z)))
  const correction = part
    .makeRotationZ(yaw + turn)
    .multiply(pivot.makeRotationX(incline))
    .multiply(pivot.makeRotationZ(-yaw))
  tip.applyMatrix4(correction)
  for (const bone of bones) bone.premultiply(correction)
  const wristX = x - tip.x * scale
  const wristY = y + tip.y * scale

  // The elbow trails the wrist. Carry the cross-sections along a straight
  // forearm and let the upper arm turn towards the shoulder at the elbow.
  const targetX =
    left + pose.elbowX + detail * (right * Math.cos(reach) + down * Math.sin(reach)) + grip * 104 * Math.sin(reach)
  const angle = reach + Math.atan2(targetX - wristX, 550) * 0.87 + 0.064
  const upper = Math.atan2(
    915 - wristX - 550 * Math.sin(angle),
    Math.max(540, 2350 - wristY - 550 * Math.cos(angle)),
  )
  const axis = new Vector3(0, -1, 0).applyMatrix4(bones[0])
  const sx = Math.sin(angle),
    sy = Math.cos(angle)
  for (let i = 0; i < rest.length; i++) {
    const p = rest[i]
    if (i < weights.length) {
      sum.set(0, 0, 0)
      for (const { weight, bone } of weights[i]) sum.addScaledVector(v.copy(p).applyMatrix4(bones[bone]), weight)
    } else {
      sum.copy(p).applyMatrix4(bones[0])
      const length = Math.max(0, -p.y - 19)
      const elbow = 0.5 * (length - 219 + Math.hypot(length - 219, 47))
      sum.x += length * (sx - axis.x) + elbow * (Math.sin(upper) - sx)
      sum.y += length * (-sy - axis.y) + elbow * (sy - Math.cos(upper))
      sum.z -= length * axis.z
    }
    // The distal pad compresses as weight settles onto it. Keep the
    // dorsal side and nail rigid, and return to rest before liftoff.
    if (p.y > 160 && p.x < -8 && detail > 0.5) {
      const pad = Math.max(0, 1 - Math.hypot(p.x + 19, p.y - 175, p.z + 17) / 12)
      const press = load * (1 - lift) * detail * pad
      sum.x += (sum.x - tip.x) * press * 0.19
      sum.y += (sum.y - tip.y) * press * 0.16
      sum.z += press * 1.6
    }
    cage[3 * i] = sum.x
    cage[3 * i + 1] = sum.y
    cage[3 * i + 2] = sum.z
  }
  for (let i = 0; i < bones.length; i++) uniforms.joints.value[i].copy(pivots[i]).applyMatrix4(bones[i])
  uniforms.contactZ.value = tip.z - 48 * lift
  uniforms.tension.value = load
  smooth.update(cage, posed.array)
  posed.needsUpdate = true
  geometry.computeVertexNormals()
  mesh.scale.setScalar(scale)
  mesh.position.set(wristX, -wristY, 0)
  renderer.render(world, camera)
}

// Occlusion from the pads follows the height of each digit above the
// glass. A curled fingertip has a much wider penumbra than the drawing tip.
function shadowPads(c: CanvasRenderingContext2D) {
  const scale = mesh.scale.x
  const joints = uniforms.joints.value
  c.save()
  for (let i = 2; i < joints.length; i++) {
    if (i % 5 < 2) continue
    const joint = joints[i]
    const height = Math.max(0, joint.z - uniforms.contactZ.value - 7)
    const radius = (i % 5 === 4 ? 16 : 21) + height * 0.62
    const opacity = 0.34 * Math.exp(-height / 26)
    if (opacity < 0.01) continue
    const x = mesh.position.x + joint.x * scale + height * 0.29
    const y = -mesh.position.y - joint.y * scale + height * 0.21
    const shade = c.createRadialGradient(x, y, 0, x, y, radius * scale)
    shade.addColorStop(0, 'rgba(32,12,5,' + opacity + ')')
    shade.addColorStop(1, 'rgba(32,12,5,0)')
    c.fillStyle = shade
    c.fillRect(x - radius * scale, y - radius * scale, radius * scale * 2, radius * scale * 2)
  }
  c.restore()
}

const exposure = surface(1080, 1920)
export function hand(c: CanvasRenderingContext2D, pose: Pose, shutter: Pose[], halo: HTMLCanvasElement) {
  if (!context) return
  light.image = halo
  light.needsUpdate = true
  const { lift, palm: contact } = pose
  const x = pose.x + left,
    y = pose.y + top
  // Integrate independent 3D poses over a half-frame shutter in the
  // offline renderer. Only the moving limb contributes to the blur.
  if (shutter.length) {
    exposure.clearRect(0, 0, 1080, 1920)
    exposure.globalCompositeOperation = 'lighter'
    exposure.globalAlpha = 1 / shutter.length
    for (const sample of shutter) {
      renderPose(sample)
      exposure.drawImage(canvas, 0, 0)
    }
  } else renderPose(pose)
  shadowPads(c)
  // Near contact, the lifted wrist casts a much softer shadow than the pad.
  if (lift < 1) {
    const radius = 32 + contact * 90
    const shade = c.createRadialGradient(x + 2, y + 5, 0, x + 2, y + 5, radius)
    shade.addColorStop(0, 'rgba(35,12,3,' + 0.62 * (1 - lift) + ')')
    shade.addColorStop(1, 'rgba(35,12,3,0)')
    c.fillStyle = shade
    c.fillRect(x - radius, y - radius, radius * 2 + 4, radius * 2 + 5)
  }
  c.save()
  c.shadowOffsetX = ((6 + lift * 26) * c.canvas.width) / 1080
  c.shadowOffsetY = ((9 + lift * 20) * c.canvas.width) / 1080
  c.shadowBlur = ((18 + lift * 38) * c.canvas.width) / 1080
  c.shadowColor = '#200c058a'
  c.drawImage(shutter.length ? exposure.canvas : canvas, 0, 0)
  c.restore()
}

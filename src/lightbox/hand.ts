import {
  BufferGeometry,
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

const geometry = new BufferGeometry()
geometry.setIndex(indices)
geometry.setAttribute(
  'rest',
  new Float32BufferAttribute(
    rest.flatMap((v) => v.toArray()),
    3,
  ),
)
const posed = new Float32BufferAttribute(new Float32Array(rest.length * 3), 3)
geometry.setAttribute('position', posed)
const material = new ShaderMaterial({ vertexShader, fragmentShader })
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
  const yaw = reach - 0.111 * side - 0.071 * sweep + 0.113 * grip
  const pitch = 0.025 - detail * (0.485 + 0.113 * pull + 0.035 * stretch) + 0.066 * lift
  const roll = -0.07 - 0.33 * grip + 0.09 * sweep + 0.052 * side
  bones[0].makeRotationZ(yaw).multiply(part.makeRotationX(pitch)).multiply(part.makeRotationY(-roll))

  // Relax the thumb and close the free fingers in sequence. They respond
  // to load and direction rather than a clock, so a planted hand is still.
  hinge(1, 0, 0.17 + 0.095 * detail, -0.12 - 0.078 * detail - 0.084 * sweep, 0.22 * detail + 0.59 * grip)
  hinge(2, 1, -0.065 * detail, -0.19 * detail - 0.13 * lift)
  hinge(3, 2, -0.08, -0.13 * detail - 0.07 * stretch)
  bones[4].copy(bones[3])
  for (let digit = 0; digit < 4; digit++) {
    const start = 5 + digit * 5
    bones[start].copy(bones[0])
    if (digit === 0) {
      const flex = detail * (0.19 * pull + 0.05 * stretch)
      hinge(6, 5, 0.23 * grip - detail * 0.07 - flex * 0.58 + 0.085 * lift, 0.054 - detail * 0.196 * side)
      hinge(7, 6, -0.24 * detail - flex - 0.115 * (1 - load))
      hinge(8, 7, -0.102 * detail - 0.24 * flex + 0.096 * load - 0.058)
    } else {
      const curl = Math.min(1, detail * (0.89 + 0.11 * load - 0.135 * lift) + 0.052 * digit + 0.055 * stretch)
      const spread = [0.0, 0.08, 0.137, 0.156][digit] + 0.044 * grip - 0.026 * sweep
      hinge(start + 1, start, 0.38 - 0.027 * digit + 0.09 * lift - 0.09 * grip - 0.11 * pull * detail, spread)
      hinge(start + 2, start + 1, -(0.19 + 1.17 * curl + 0.037 * digit))
      hinge(start + 3, start + 2, -0.44 * curl - 0.09)
    }
    bones[start + 4].copy(bones[start + 3])
  }

  // Solve the wrist position from the posed fingertip, preserving contact
  // with the sand even when the proximal and distal joints flex together.
  const tip = new Vector3(-19, 177, -15).applyMatrix4(bones[9])
  const contact = pose.palm
  tip.lerp(new Vector3(21, 46, -29).applyMatrix4(bones[0]), contact)
  const wristX = x - tip.x * scale
  const wristY = y + tip.y * scale

  // The elbow trails the wrist. Carry the cross-sections along a straight
  // forearm and let the upper arm turn towards the shoulder at the elbow.
  const angle = reach + Math.atan2(pose.elbowX - pose.x, 600) * 0.78 + 0.075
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
    posed.setXYZ(i, sum.x, sum.y, sum.z)
  }
  posed.needsUpdate = true
  geometry.computeVertexNormals()
  mesh.scale.setScalar(scale)
  mesh.position.set(wristX, -wristY, 0)
  renderer.render(world, camera)
}

const exposure = surface(1080, 1920)
export function hand(c: CanvasRenderingContext2D, pose: Pose, shutter: Pose[]) {
  if (!context) return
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

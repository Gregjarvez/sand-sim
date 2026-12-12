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

function hinge(i: number, parent: number, flex: number, splay = 0) {
  const p = pivots[i]
  bones[i]
    .copy(bones[parent])
    .multiply(pivot.makeTranslation(p))
    .multiply(part.makeRotationZ(splay))
    .multiply(part.makeRotationX(flex))
    .multiply(pivot.makeTranslation(-p.x, -p.y, -p.z))
}

export function hand(
  c: CanvasRenderingContext2D,
  x: number,
  y: number,
  contact: number,
  lift: number,
  t: number,
  exit: number,
) {
  if (!context) return
  if (!renderer) {
    renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
    renderer.setSize(1080, 1920, false)
  }
  const detail = 1 - contact
  const wave = Math.sin(t * 32)
  const pitch = -0.045 - 0.38 * detail + 0.06 * lift
  const yaw = 0.23 + (540 - x) * 0.00061 + 0.049 * Math.sin(t * 15)
  const roll = -0.06 - 0.075 * detail + 0.045 * wave
  bones[0].makeRotationZ(yaw).multiply(part.makeRotationX(pitch)).multiply(part.makeRotationY(-roll))
  hinge(1, 0, 0.08 + 0.11 * detail, 0.045 * wave - 0.08 * detail)
  hinge(2, 1, -0.08 * detail, -0.17 * detail)
  hinge(3, 2, -0.1, -0.13 * detail)
  bones[4].copy(bones[3])
  for (let digit = 0; digit < 4; digit++) {
    const start = 5 + digit * 5
    bones[start].copy(bones[0])
    const curl = detail * (1 - 0.21 * lift)
    const arc = 0.04 * Math.sin(t * 24 + digit)
    hinge(
      start + 1,
      start,
      digit === 0 ? -0.065 * detail : (0.16 - 0.056 * digit) * curl + arc,
      [0.05, 0.06, 0.132, 0.148][digit] * detail + [0.058, 0.01, -0.024, -0.036][digit] * contact + arc * 0.34,
    )
    hinge(start + 2, start + 1, digit === 0 ? -0.23 * detail : -(1.38 + 0.084 * digit) * curl + arc)
    hinge(start + 3, start + 2, digit === 0 ? -0.12 * detail : -0.65 * curl)
    bones[start + 4].copy(bones[start + 3])
  }
  // Pin the pad of the index to the exact simulated contact. During a broad
  // wipe the pivot travels into the palm. The forearm follows a gentler arc.
  const tip = new Vector3(-19, 177, -15).applyMatrix4(bones[9])
  tip.lerp(new Vector3(-1, 50, -29).applyMatrix4(bones[0]), contact)
  const scale = 2.2 + 0.07 * lift + 0.08 * contact
  const wristX = x - tip.x * scale + 380 * exit
  const wristY = y + tip.y * scale + 1480 * exit - lift * 19
  const angle = yaw * 0.38 + 0.62 * Math.atan2(950 - wristX, Math.max(810, 2480 - wristY))
  for (let i = 0; i < rest.length; i++) {
    const p = rest[i]
    if (i < weights.length) {
      sum.set(0, 0, 0)
      for (const { weight, bone } of weights[i]) sum.addScaledVector(v.copy(p).applyMatrix4(bones[bone]), weight)
    } else {
      sum.copy(p).applyMatrix4(bones[0])
      const amount = Math.max(0, -p.y - 18)
      const bend = amount * (1 - Math.exp(-amount / 50))
      sum.x += bend * (Math.sin(angle) - Math.sin(yaw) * Math.cos(pitch))
      sum.y -= bend * (Math.cos(angle) - Math.cos(yaw) * Math.cos(pitch))
    }
    posed.setXYZ(i, sum.x, sum.y, sum.z)
  }
  posed.needsUpdate = true
  geometry.computeVertexNormals()
  mesh.scale.setScalar(scale)
  mesh.position.set(wristX, -wristY, 0)
  renderer.render(world, camera)
  // Near contact, the lifted wrist casts a much softer shadow than the pad.
  if (exit === 0 && lift < 1) {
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
  c.drawImage(renderer.domElement, 0, 0)
  c.restore()
}

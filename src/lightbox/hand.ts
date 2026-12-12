import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  type SkinnedMesh,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { surface } from './sand.ts'
import { handSurface } from './handSurface.ts'
import { handful } from './handful.ts'
import { bowl, type Material } from './film.ts'
import { bowlSurface, shapeBowl } from './bowl.ts'
import { mineral } from './mineral.ts'
import { candleX, candleY } from './stage/candle.ts'
import { scale } from './handRig.ts'
import type { Pose } from './gesture.ts'
import { left, top } from './stage.ts'
import { vertexShader, fragmentShader } from './skin.ts'

const { scene } = await new GLTFLoader().loadAsync(import.meta.env.BASE_URL + 'lightbox/right.glb')
const source = scene.getObjectByName('r_handMeshNode') as SkinnedMesh
scene.updateMatrixWorld()

const rig = handSurface(source)
const geometry = new BufferGeometry()
geometry.setIndex(rig.indices)
geometry.setAttribute('rest', new BufferAttribute(rig.skin, 3))
const posed = new BufferAttribute(rig.posed, 3).setUsage(DynamicDrawUsage)
geometry.setAttribute('position', posed)
const light = new CanvasTexture(surface(1, 1).canvas)
const uniforms = {
  tray: { value: light },
  contactZ: { value: 0 },
  tension: { value: 0 },
  flame: { value: new Vector4(candleX - 2, 1920 - candleY + 12, 112, 0) },
  dust: { value: new Vector3() },
  joints: { value: source.skeleton.bones.map(() => new Vector3()) },
}
const material = new ShaderMaterial({ vertexShader, fragmentShader, uniforms })
const mesh = new Mesh(geometry, material)
const held = handful()
mesh.add(held.points)
mesh.frustumCulled = false
const world = new Scene()
world.add(mesh)
// Write the moving mound into the depth buffer before the skin, so the
// fingertips actually disappear into the sand they are gathering.
const mound = new Mesh(bowlSurface(), new MeshBasicMaterial({ colorWrite: false }))
mound.renderOrder = -1
world.add(mound)
const camera = new OrthographicCamera(0, 1080, 0, -1920, 1, 4000)
camera.position.z = 2000
const canvas = document.createElement('canvas')
const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
export const canShowHand = !!context
let renderer: WebGLRenderer | undefined
function renderPose(pose: Pose, amount: number, sand: Material) {
  if (!context) return
  if (!renderer) {
    renderer = new WebGLRenderer({ canvas, context, alpha: true, antialias: true })
    renderer.setSize(1080, 1920, false)
    // Prepare the mound and the held grains before they first enter the shot.
    renderer.compile(world, camera)
  }
  const solved = rig.update(pose)
  const { joints, wrist } = solved
  held.update(solved.mouth, joints, amount, sand)
  mound.visible = !!pose.scoop?.gather
  if (mound.visible) {
    mound.position.set(bowl.x, -bowl.y, -wrist.z * scale)
    shapeBowl(mound, pose.scoop?.bowl ?? 0)
  }
  uniforms.joints.value = joints
  uniforms.contactZ.value = -wrist.z
  uniforms.tension.value = pose.load
  posed.needsUpdate = true
  geometry.computeVertexNormals()
  mesh.scale.setScalar(scale)
  mesh.position.set(left + wrist.x * scale, -top + wrist.y * scale, 0)
  renderer.render(world, camera)
  return solved
}

// Project a soft shadow for each segment, with the penumbra widening
// and fading as that particular part of the arm clears the glass.
function shadows(c: CanvasRenderingContext2D, pose: Pose, solved: ReturnType<typeof rig.solve>) {
  const { wrist, elbow, shoulder, joints, anchor } = solved
  c.save()
  c.translate(left, top)
  c.scale(scale, -scale)
  const shade = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  shade.addColorStop(0, '#1a0904')
  shade.addColorStop(0.4, '#1a09049e')
  shade.addColorStop(1, '#1a090400')
  c.fillStyle = shade
  function segment(a: Vector3, b: Vector3, width: number, opacity: number, base = wrist.z) {
    const height = Math.max(0, base + (a.z + b.z) / 2 - width)
    const radius = width * 1.64 + 0.54 * height
    const dx = b.x - a.x,
      dy = b.y - a.y
    c.save()
    c.translate((a.x + b.x) / 2 + 0.38 * height, (a.y + b.y) / 2 - 0.24 * height)
    c.rotate(Math.atan2(dy, dx))
    c.scale(radius + 0.63 * Math.hypot(dx, dy), radius)
    c.globalAlpha *= opacity * Math.exp(-height / (width * 2.2 + 25))
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }
  segment(wrist, elbow, 39, 0.5, 0)
  segment(elbow, shoulder, 47, 0.46, 0)
  c.translate(wrist.x, wrist.y)
  segment(joints[0], joints[11], 38, 0.4)
  for (let i = 2; i < joints.length; i++) {
    if (i % 5 < 2) continue
    segment(joints[i - 1], joints[i], i % 5 === 4 ? 10 : 12, 0.26)
  }
  const contact = (1 - pose.lift) * (1 - (pose.scoop?.blend ?? 0))
  if (contact > 0) segment(anchor, anchor, 9 + 25 * pose.palm, 0.47 * contact)
  c.restore()
}

const exposure = surface(1080, 1920)
export function hand(
  c: CanvasRenderingContext2D,
  pose: Pose,
  shutter: Pose[],
  halo: HTMLCanvasElement,
  amount = 0,
  sand: Material = 'river',
  flame = 0,
) {
  if (!context) return
  const coating = pose.scoop?.gather ? Math.min(1, 3 * amount) : 1
  uniforms.dust.value.fromArray(mineral[sand].facet).multiplyScalar(coating * (sand === 'basalt' ? 0.11 : 0.28))
  uniforms.flame.value.w = flame
  light.image = halo
  light.needsUpdate = true
  // Integrate independent 3D poses over a half-frame shutter in the
  // offline renderer. Only the moving limb contributes to the blur.
  if (shutter.length) {
    shadows(c, pose, rig.solve(pose))
    exposure.clearRect(0, 0, 1080, 1920)
    exposure.globalCompositeOperation = 'lighter'
    exposure.globalAlpha = 1 / shutter.length
    for (const sample of shutter) {
      renderPose(sample, amount, sand)
      exposure.drawImage(canvas, 0, 0)
    }
  } else {
    const solved = renderPose(pose, amount, sand)
    if (solved) shadows(c, pose, solved)
  }
  c.save()
  const ratio = c.canvas.width / 1080
  c.shadowOffsetX = (5 + 15 * pose.lift) * ratio
  c.shadowOffsetY = (4 + 10 * pose.lift) * ratio
  c.shadowBlur = (26 + 38 * pose.lift) * ratio
  c.shadowColor = '#200c0545'
  c.drawImage(shutter.length ? exposure.canvas : canvas, 0, 0)
  c.restore()
}

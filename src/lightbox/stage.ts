import {
  ACESFilmicToneMapping,
  DirectionalLight,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  OrthographicCamera,
  PCFShadowMap,
  PointLight,
  Scene,
  SpotLight,
  Texture,
  WebGLRenderer,
} from 'three'
import { height, surface, width } from './sand.ts'
import { candle } from './stage/candle.ts'
import { fallback } from './stage/fallback.ts'
import { foliage } from './stage/foliage.ts'
import { bench, studio } from './stage/model.ts'
import { spills, supplyBowl } from './stage/supply.ts'
import { tea } from './stage/tea.ts'
import { frameWidth, frameHeight, left, top } from './stage/wood.ts'

export { left, top }

export const artifacts = {
  candle: 'Beeswax candle',
  foliage: 'Olive sprig',
  tea: 'Steaming tea',
  none: 'Bare table',
} as const
export type Artifact = keyof typeof artifacts

type Frame = { time: number; artifact: Artifact; scooped: number }

function sceneRenderer() {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { antialias: true })
  if (!context) return

  const renderer = new WebGLRenderer({ canvas, context, antialias: true })
  renderer.setSize(frameWidth, top, false)
  renderer.debug.onShaderError = () => {
    throw Error('Unable to compile the lightbox shaders')
  }
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.1
  const scene = new Scene()
  // Three prefilters the reflection probe into a floating-point target.
  // The directional key and fill still work on devices without one.
  if (context.getExtension('EXT_color_buffer_float') || context.getExtension('EXT_color_buffer_half_float')) {
    scene.environment = studio()
  }
  scene.environmentIntensity = 0.26
  // Match the hand's world coordinates. X goes right, -Y down, and Z
  // measures height above the table, all in full-frame pixels.
  const camera = new OrthographicCamera(0, frameWidth, 0, -top, 1, 2000)
  camera.position.z = 1000

  const key = new DirectionalLight('#ffdfb4', 4.2)
  key.target.position.set(540, -120, 0)
  key.position.set(-420, 500, 800)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -540, right: 540, top: 490, bottom: -490, near: 300, far: 2300 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.radius = 9
  key.shadow.intensity = 0.84
  key.shadow.bias = -0.0024
  key.shadow.normalBias = 2.6
  const windowLight = new SpotLight('#ffd39a', 1670000, 800, 0.76, 0.94)
  windowLight.position.set(-198, 14, 192)
  windowLight.target.position.set(9, -148, 0)
  scene.add(windowLight, windowLight.target)
  const fill = new HemisphereLight('#ffe5ce', '#795365', 0.44)
  fill.position.set(0, 0, 1)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false

  const flameLight = new PointLight('#ff922b', 0, 199, 1.24)
  flameLight.castShadow = true
  flameLight.shadow.mapSize.set(256, 256)
  flameLight.shadow.bias = -0.00019
  flameLight.shadow.intensity = 0.99
  flameLight.shadow.radius = 2
  flameLight.shadow.autoUpdate = false
  const props = { candle: candle(flameLight), foliage: foliage(), tea: tea() }
  const supply = supplyBowl()
  const scattered = spills()
  scene.add(key, key.target, fill, flameLight, bench(), scattered, supply.group)
  for (const prop of Object.values(props)) scene.add(prop.group)

  function paint(c: CanvasRenderingContext2D, next: Frame, previous?: Frame) {
    const { artifact, time, scooped } = next
    const prop = artifact === 'none' ? undefined : props[artifact]
    for (const p of Object.values(props)) p.group.visible = p === prop
    flameLight.intensity = 0
    prop?.move(time)
    supply.scoop(scooped)

    const pickup = previous?.scooped !== scooped
    const swap = previous?.artifact !== artifact
    const motion = swap || (previous?.time !== time && artifact !== 'none')
    renderer.shadowMap.needsUpdate = pickup || swap || artifact === 'foliage'
    flameLight.shadow.needsUpdate = !previous || (swap && artifact === 'candle')

    // Reuse a single shallow framebuffer. Only the first frame needs the
    // strips below the header. Later draws touch the bowl or prop region
    // independently, keeping the same raster coordinates even after a seek.
    const split = 468
    const animateOnly = !swap && !pickup
    const x = pickup ? 0 : animateOnly && artifact !== 'foliage' ? 672 : split
    const w = (motion ? frameWidth : split) - x
    // Steam never reaches the rim. Keep the loose grains on the ledge
    // cached below all three moving objects, out of the animation pass.
    const h = !animateOnly ? top : artifact === 'tea' ? 180 : 268
    scattered.visible = !animateOnly
    supply.group.visible = pickup
    renderer.setScissor(x, top - h, w, h)
    renderer.setScissorTest(w !== frameWidth)
    for (let y = 0; y < (previous ? top : frameHeight); y += top) {
      camera.position.y = -y
      renderer.render(scene, camera)
      c.drawImage(canvas, x, 0, w, h, x, y, w, h)
    }
  }

  function dispose() {
    const resources = new Set<{ dispose(): void }>()
    scene.traverse((obj) => {
      if (obj instanceof Mesh) {
        resources.add(obj.geometry)
        if (obj instanceof InstancedMesh) resources.add(obj)
        for (const value of Object.values(obj.material)) if (value instanceof Texture) resources.add(value)
        resources.add(obj.material)
      }
    })
    for (const resource of resources) resource.dispose()
    scene.environment?.dispose()
    key.shadow.dispose()
    flameLight.shadow.dispose()
    renderer.dispose()
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
  }
  return { paint, dispose, lost: () => context.isContextLost() }
}

export function createStage() {
  const frame = surface(frameWidth, frameHeight)
  let gpu: ReturnType<typeof sceneRenderer>
  let flat: ReturnType<typeof fallback> | undefined
  let previous: Frame | undefined
  try {
    gpu = sceneRenderer()
  } catch (error) {
    console.warn('Lightbox stage is using Canvas 2D', error)
  }

  function draw(c: CanvasRenderingContext2D, time: number, artifact: Artifact = 'candle', scooped = 0) {
    const amount = Math.max(0, Math.min(scooped, 1))
    if (gpu?.lost()) {
      gpu.dispose()
      gpu = undefined
      previous = undefined
    }
    if (
      artifact !== previous?.artifact ||
      amount !== previous.scooped ||
      (time !== previous.time && artifact !== 'none')
    ) {
      const next = { time, artifact, scooped: amount }
      try {
        gpu?.paint(frame, next, previous)
      } catch (error) {
        console.warn('Lightbox stage is using Canvas 2D', error)
        gpu?.dispose()
        gpu = undefined
        previous = undefined
      }
      if (!gpu) {
        flat ??= fallback(frame)
        flat(time, artifact, amount)
      }
      if (!previous) {
        const shade = frame.createLinearGradient(0, 1410, 0, frameHeight)
        shade.addColorStop(0, '#10060900')
        shade.addColorStop(0.55, '#10060926')
        shade.addColorStop(1, '#08050784')
        frame.fillStyle = shade
        frame.fillRect(0, 1410, frameWidth, frameHeight - 1410)
        frame.fillStyle = '#ffe7bc'
        frame.fillRect(left, top, width, height)
      }
      previous = next
    }
    c.drawImage(frame.canvas, 0, 0)
  }
  function dispose() {
    gpu?.dispose()
    gpu = undefined
    flat = undefined
    frame.canvas.width = 0
  }
  return { draw, dispose }
}

export function table() {
  const c = surface(frameWidth, frameHeight)
  const stage = createStage()
  try {
    stage.draw(c, 0)
    return c.canvas
  } finally {
    stage.dispose()
  }
}

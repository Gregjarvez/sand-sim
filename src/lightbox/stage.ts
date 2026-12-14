import { deskProps } from './stage/desk.ts'
import { illuminate } from './stage/lighting.ts'
import { finishRails, tableFinish } from './stage/finishes.ts'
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
import { shiftDown, shiftRight, type Material, type Setting, type Tray } from './film.ts'
import type { TableModel } from './model.ts'
import { candle } from './stage/candle.ts'
import { fallback } from './stage/fallback.ts'
import { foliage } from './stage/foliage.ts'
import { bench, studio } from './stage/model.ts'
import type { Bowls } from './reservoir.ts'
import { layerOrder } from './mineral.ts'
import { grainTone, spills, supplyBowl, supplyTurntable } from './stage/supply.ts'
import { tea } from './stage/tea.ts'
import { frameWidth, frameHeight, left, timber, top } from './stage/wood.ts'

export { left, top }

export const artifacts = {
  candle: 'Beeswax candle',
  foliage: 'Olive sprig',
  tea: 'Steaming tea',
  none: 'No extra object',
} as const
export type Artifact = keyof typeof artifacts

type Frame = {
  time: number
  artifact: Artifact | TableModel
  bowls?: Bowls
  scooped: number
  material: Material
  setting: Setting
  tray: Tray
}

function bowlsChanged(a?: Bowls, b?: Bowls) {
  return a?.angle !== b?.angle || layerOrder.some(kind => a?.levels[kind] !== b?.levels[kind])
}

function animated(artifact: Frame['artifact']) {
  return typeof artifact === 'string' && artifact !== 'none'
}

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
  const scene = new Scene()
  // Three prefilters the reflection probe into a floating-point target.
  // The directional key and fill still work on devices without one.
  if (context.getExtension('EXT_color_buffer_float') || context.getExtension('EXT_color_buffer_half_float')) {
    scene.environment = studio()
  }
  // Match the hand's world coordinates. X goes right, -Y down, and Z
  // measures height above the table, all in full-frame pixels.
  const camera = new OrthographicCamera(0, frameWidth, 0, -top, 1, 2000)
  camera.position.z = 1000

  const key = new DirectionalLight()
  key.target.position.set(frameWidth / 2, -120 - shiftDown, 0)
  key.position.set(frameWidth / 2 - 960, 500 - shiftDown, 800)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -760, right: 760, top: 490, bottom: -490, near: 300, far: 2600 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.intensity = 0.84
  key.shadow.bias = -0.0024
  key.shadow.normalBias = 2.6
  const windowLight = new SpotLight('#ffd39a', 1670000, 800, 0.76, 0.94)
  windowLight.position.set(-198, 14 - shiftDown, 192)
  windowLight.target.position.set(9, -148 - shiftDown, 0)
  scene.add(windowLight, windowLight.target)
  const fill = new HemisphereLight()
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
  let row: ReturnType<typeof supplyTurntable> | undefined
  const scattered = spills()
  let model: ReturnType<TableModel['mount']> | undefined
  const desk = bench()
  const decor = deskProps()
  scene.add(decor.morning, decor.rain)
  let location: Setting | undefined
  let finish: Tray | undefined
  scene.add(key, key.target, fill, flameLight, desk.table, scattered, supply.group)
  for (const prop of Object.values(props)) scene.add(prop.group)

  function paint(c: CanvasRenderingContext2D, next: Frame, previous?: Frame) {
    const { artifact, time, scooped, material, setting, tray } = next
    if (setting !== location) {
      illuminate(setting, renderer, scene, { key, fill })
      windowLight.visible = setting !== 'morning'
      desk.map.image = tableFinish(timber.boards, setting)
      desk.map.needsUpdate = true
      decor.morning.visible = setting === 'morning'
      decor.rain.visible = setting === 'rain'
      location = setting
    }
    if (finish !== tray) {
      finishRails(desk.frame, tray)
      finish = tray
    }
    const prop = typeof artifact === 'string' && artifact !== 'none' ? props[artifact] : undefined
    for (const p of Object.values(props)) p.group.visible = p === prop
    flameLight.intensity = 0
    prop?.move(time)
    if (next.bowls && !row) {
      row = supplyTurntable()
      scene.add(row.group)
    }
    row?.update(next.bowls)
    if (!next.bowls) supply.scoop(scooped, material)
    scattered.material.color.set(grainTone[material])

    const pickup = previous?.scooped !== scooped || bowlsChanged(previous?.bowls, next.bowls)
    const swap = previous?.artifact !== artifact
    if (swap) {
      model?.detach()
      model = typeof artifact === 'string' ? undefined : artifact.mount()
      if (model) scene.add(model.instance)
    }
    const motion = swap || (previous?.time !== time && animated(artifact))
    renderer.shadowMap.needsUpdate = pickup || swap || artifact === 'foliage'
    flameLight.shadow.needsUpdate = !previous || (swap && artifact === 'candle')

    // Reuse a single shallow framebuffer. Only the first frame needs the
    // strips below the header. Later draws touch the bowl or prop region
    // independently, keeping the same raster coordinates even after a seek.
    const split = next.bowls || previous?.bowls ? 790 : 468
    const animateOnly = !swap && !pickup
    const x = pickup ? 0 : animateOnly && artifact !== 'foliage' ? 672 + shiftRight : split
    const w = (motion ? frameWidth : split) - x
    // Steam never reaches the rim. Keep the loose grains on the ledge
    // cached below all three moving objects, out of the animation pass.
    // The moving objects sit in a band just beyond the far rail.
    const y0 = animateOnly ? shiftDown : 0
    const h = !animateOnly ? top : artifact === 'tea' ? 180 : 268
    scattered.visible = !animateOnly
    supply.group.visible = pickup && !next.bowls
    renderer.setScissor(x, top - y0 - h, w, h)
    renderer.setScissorTest(w !== frameWidth || h !== top)
    for (let y = 0; y < (previous ? top : frameHeight); y += top) {
      camera.position.y = -y
      renderer.render(scene, camera)
      c.drawImage(canvas, x, y0, w, h, x, y + y0, w, h)
    }
  }

  function dispose() {
    model?.detach()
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

  function draw(
    c: CanvasRenderingContext2D,
    time: number,
    artifact: Frame['artifact'] = 'candle',
    scooped = 0,
    material: Material = 'river',
    setting: Setting = 'morning',
    tray: Tray = 'walnut',
    bowls?: Bowls,
  ) {
    const amount = Math.max(0, Math.min(scooped, 1))
    if (gpu?.lost()) {
      gpu.dispose()
      gpu = undefined
      previous = undefined
    }
    // A new mineral also recolours grains on the lower ledge, so the
    // otherwise static frame needs a complete repaint.
    if (previous?.material !== material || previous.setting !== setting || previous.tray !== tray) {
      previous = undefined
      flat = undefined
    }
    if (
      artifact !== previous?.artifact ||
      amount !== previous.scooped ||
      bowlsChanged(previous.bowls, bowls) ||
      (time !== previous.time && animated(artifact))
    ) {
      const next = { time, artifact, scooped: amount, material, setting, tray, bowls }
      try {
        gpu?.paint(frame, next, previous)
      } catch (error) {
        console.warn('Lightbox stage is using Canvas 2D', error)
        gpu?.dispose()
        gpu = undefined
        previous = undefined
      }
      if (!gpu) {
        flat ??= fallback(frame, material, setting, tray)
        flat(time, typeof artifact === 'string' ? artifact : 'none', amount, bowls)
      }
      if (!previous) {
        const shade = frame.createLinearGradient(0, 1410, 0, frameHeight)
        shade.addColorStop(0, '#10060900')
        shade.addColorStop(0.55, '#10060914')
        shade.addColorStop(1, '#08050740')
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
  return {
    draw,
    dispose,
    get canImport() {
      return !!gpu
    },
  }
}

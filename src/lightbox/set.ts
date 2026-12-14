import { diffuser, warmLight, type Backlight } from './backlight.ts'
import { illuminate } from './stage/lighting.ts'
import { crystals } from './stage/crystals.ts'
import { raisedSand } from './stage/clumps.ts'
import type { Clump } from './clumps.ts'
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  CanvasTexture,
  Color,
  DirectionalLight,
  HemisphereLight,
  Group,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  RectAreaLight,
  Points,
  Scene,
  ShadowMaterial,
  SpotLight,
  SRGBColorSpace,
  Texture,
  Vector3,
  WebGLRenderer,
} from 'three'
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js'
import { aim, focus, type View } from './camera.ts'
import { lens } from './focus.ts'
import { reach, type Rig } from './machine.ts'
import { ease, supplyOffset, type Pivot, type PivotPath } from './pivot.ts'
import { pivotArm, type Trail } from './stage/pivot.ts'
import { bowl, shiftDown, type Material, type Setting, type Tray } from './film.ts'
import type { TableModel } from './model.ts'
import { height, surface, width } from './sand.ts'
import type { Artifact } from './stage.ts'
import { candle } from './stage/candle.ts'
import { foliage } from './stage/foliage.ts'
import { machine } from './stage/machine.ts'
import { studio } from './stage/model.ts'
import { room } from './stage/room.ts'
import type { Bowls } from './reservoir.ts'
import { grainTone, spills, supplyBowl, supplyTurntable } from './stage/supply.ts'
import { sunCookie } from './stage/finishes.ts'
import { rooms } from './stage/scenery.ts'
import type { Light } from './dial.ts'
import { lightboxConsole, twist } from './stage/console.ts'
import { tea } from './stage/tea.ts'
import { frameHeight, frameWidth, left, top } from './stage/wood.ts'

export type Shot = {
  view: View
  setting?: Setting
  tray?: Tray
  backlight?: Backlight
  brightness?: number
  // The values on the lightbox's knobs.
  dial?: Light
  // Ambient seconds for the flame, steam and leaves.
  time: number
  artifact: Artifact | TableModel
  scooped: number
  material: Material
  bowls?: Bowls
  supplyMaterial?: Material
  // The lit sand, with anything else that lies flat on the glass.
  glass: HTMLCanvasElement
  halo: HTMLCanvasElement
  airborne?: Points
  pieces?: Clump[]
  composition?: Float32Array
  // The drawing machine and the share of a dipper of sand it still holds.
  rig?: Rig
  pivot?: Pivot
  impact?: ReturnType<PivotPath['impact']>
  trail?: Trail
  armLayout: boolean
  trackFocus: boolean
  held: number
}

// The whole table as one scene: the lightbox, the bowl, the props and the
// falling grains share a depth buffer and a movable camera.
// World units are the full-frame pixels of the overhead layout.
export function createSet() {
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { antialias: true })
  if (!context) return

  const renderer = new WebGLRenderer({ canvas, context, antialias: true })
  renderer.setSize(1080, 1920, false)
  renderer.debug.onShaderError = () => {
    throw Error('Unable to compile the lightbox shaders')
  }
  renderer.toneMapping = ACESFilmicToneMapping
  const scene = new Scene()
  scene.background = new Color('#030202')
  if (context.getExtension('EXT_color_buffer_float') || context.getExtension('EXT_color_buffer_half_float')) {
    scene.environment = studio()
  }
  const painted = scene.environment
  const photographs = rooms(renderer)
  const camera = new PerspectiveCamera()
  const optics = lens(renderer, 1080, 1920)
  const focusPoint = new Vector3()

  const key = new DirectionalLight()
  key.target.position.set(frameWidth / 2, -120 - shiftDown, 0)
  key.position.copy(key.target.position).add(new Vector3(-960, 620, 800))
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -1130, right: 1130, top: 1050, bottom: -1050, near: 230, far: 3350 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.intensity = 0.84
  key.shadow.bias = -0.0024
  key.shadow.normalBias = 2.6
  // A lamp beyond the far left corner pools around the bowl and thins
  // out across the table. Seen from the side, its edge must stay soft.
  const windowLight = new SpotLight('#ffd39a', 3.1e7, 0, 0.86, 1)
  windowLight.position.set(-880, 480 - shiftDown, 1280)
  windowLight.target.position.set(260, -260 - shiftDown, 0)
  // Morning sun through a window, carrying the sash and leaves across the
  // desk, the tray and the machine. Without decay it acts as a distant sun.
  const sun = new SpotLight('#ffdcaa', 0, 0, 0.34, 0.45, 0)
  const cookie = new CanvasTexture(sunCookie())
  cookie.colorSpace = SRGBColorSpace
  sun.map = cookie
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.00012
  sun.shadow.normalBias = 1.4
  sun.shadow.camera.near = 3000
  sun.shadow.camera.far = 12000
  sun.visible = false
  windowLight.shadow.mapSize.set(1024, 1024)
  windowLight.shadow.bias = -0.0002
  windowLight.shadow.radius = 6
  const strip = new DirectionalLight(0xffffff, 1.85)
  strip.position.set(160, -1280, 400)
  strip.target.position.set(left + width / 2, -top, 0)
  const fill = new HemisphereLight()
  fill.position.set(0, 0, 1)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.shadowMap.autoUpdate = false

  // The pane lights whatever is above it, more as the sand is cleared.
  RectAreaLightUniformsLib.init()
  const uplight = new RectAreaLight(0xffffff, 0, width, height)
  uplight.position.set(left + width / 2, -top - height / 2, 2)
  uplight.lookAt(left + width / 2, -top - height / 2, 100)
  const meter = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!
  meter.canvas.width = meter.canvas.height = 1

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

  // The pane is its own light. Show the sand exactly as the bed lit it.
  const lit = new CanvasTexture(surface(1, 1).canvas)
  // The shader reads the display colours of the backlit bed directly.
  lit.minFilter = LinearMipmapLinearFilter
  lit.magFilter = LinearFilter
  lit.anisotropy = renderer.capabilities.getMaxAnisotropy()
  const grains = crystals(lit)
  const pane = new Mesh(new PlaneGeometry(width, height), grains.material)
  pane.position.set(left + width / 2, -top - height / 2, 0)

  // Bright glass flares in the lens, over the rim of the tray and the edge
  // of anything that passes in front of it.
  const margin = 0.26
  const flare = surface(Math.round((width * (1 + margin)) / 12), Math.round((height * (1 + margin)) / 12))
  const veil = new CanvasTexture(flare.canvas)
  veil.colorSpace = SRGBColorSpace
  const halation = new Mesh(
    new PlaneGeometry(width * (1 + margin), height * (1 + margin)),
    new MeshBasicMaterial({
      map: veil,
      blending: AdditiveBlending,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
      transparent: true,
      opacity: 0.3,
    }),
  )
  halation.position.copy(pane.position)
  halation.renderOrder = 20
  // The corners of the lens gather less light.
  const corners = surface(270, 480)
  const falloff = corners.createRadialGradient(135, 240, 150, 135, 240, 300)
  falloff.addColorStop(0, '#0000')
  falloff.addColorStop(0.6, '#0301011a')
  falloff.addColorStop(1, '#03010150')
  corners.fillStyle = falloff
  corners.fillRect(0, 0, 270, 480)

  // Soft shadows of the machine on the sand. The glass shines through them.
  const penumbra = surface(width / 2, height / 2)
  const shade = new CanvasTexture(penumbra.canvas)
  shade.colorSpace = SRGBColorSpace
  const cast = new Mesh(
    new PlaneGeometry(width, height),
    new MeshBasicMaterial({ map: shade, transparent: true, toneMapped: false, depthWrite: false }),
  )
  cast.position.set(left + width / 2, -top - height / 2, 0.4)
  cast.renderOrder = -1
  const receiver = new Mesh(
    pane.geometry,
    new ShadowMaterial({ opacity: 0.36, color: '#150c08', depthWrite: false }),
  )
  receiver.position.copy(pane.position)
  receiver.position.z = 0.24
  receiver.receiveShadow = true
  let clumps: ReturnType<typeof raisedSand> | undefined
  const arm = pivotArm()
  const plotter = machine()
  const corner = new Group()
  corner.add(props.candle.group, props.tea.group, flameLight)
  const interior = room()
  const device = lightboxConsole()
  let layout: boolean | undefined
  let location: Setting | undefined
  function lightTable(pivot: boolean, setting: Setting = 'morning', tray: Tray = 'walnut') {
    const room = photographs.get(setting)
    interior.update(setting, tray, room)
    if (layout === pivot && location === setting) return
    location = setting
    layout = pivot
    // The arm needs room to fold into the space between the glass
    // and the two objects. Move the flame and its light together.
    corner.position.set(pivot ? -104 : 0, pivot ? 192 : 0, 0)
    supply.group.position.set(bowl.x + (pivot ? supplyOffset.x : 0), -bowl.y - (pivot ? supplyOffset.y : 0), 0)
    illuminate(setting, renderer, scene, { key, fill, sun, lamp: windowLight }, pivot, room?.look)
    if (room) {
      scene.environment = room.environment
      scene.background = room.background
      scene.backgroundIntensity = room.look.background
      // The probes stand upright on Y. The table's up is Z.
      scene.backgroundRotation.set(Math.PI / 2, 0, (room.look.yaw * Math.PI) / 180)
      scene.environmentRotation.copy(scene.backgroundRotation)
    } else {
      scene.environment = painted
      scene.background = new Color(setting === 'morning' ? '#dfc59f' : setting === 'rain' ? '#243b54' : '#23140e')
    }
    sun.target.position.set(left + width / 2, -top - height / 2, 0)
    sun.position.copy(sun.target.position).add(new Vector3(-0.6, 0.42, 0.68).setLength(7400))
    if (pivot) key.target.position.set(left + width / 2, -top - height / 2, 0)
    else key.target.position.set(frameWidth / 2, -120 - shiftDown, 0)
    key.position.copy(key.target.position).add(pivot ? new Vector3(-690, 870, 1490) : new Vector3(-960, 620, 800))
    key.shadow.bias = pivot ? -0.00015 : -0.0024
    key.shadow.normalBias = pivot ? 1.25 : 2.6
    strip.color.set(setting === 'rain' ? '#97caff' : '#fff8ef')
    strip.visible = pivot
  }

  let model: ReturnType<TableModel['mount']> | undefined
  let airborne: Points | undefined
  scene.add(key, key.target, windowLight, windowLight.target, fill, strip, strip.target, uplight, sun, sun.target)
  scene.add(
    interior.group,
    device.group,
    pane,
    cast,
    receiver,
    halation,
    scattered,
    supply.group,
    arm.group,
    arm.sprayGroup,
    corner,
    props.foliage.group,
  )

  let previous: Pick<Shot, 'setting' | 'artifact' | 'scooped' | 'armLayout' | 'pivot' | 'rig'> | undefined
  function render(c: CanvasRenderingContext2D, shot: Shot) {
    const { artifact, time, scooped, material } = shot
    if (shot.pieces?.length && !clumps) {
      clumps = raisedSand()
      scene.add(clumps.group)
    }
    clumps?.update(shot.pieces ?? [], material)
    lightTable(shot.armLayout, shot.setting, shot.tray)
    aim(camera, shot.view)
    if (lit.image !== shot.glass) lit.image = shot.glass
    lit.needsUpdate = true
    const lamp = shot.backlight ?? warmLight
    const look = photographs.get(shot.setting ?? 'morning')?.look
    const brightness = shot.brightness ?? 1
    grains.update(material, lamp, look?.sandLight, (look?.pane ?? 1) * brightness, shot.impact, shot.composition)
    halation.material.opacity = 0.3 * brightness
    // The bounce on the underside of the arm follows the glass. Keep
    // its deeper colour relative to the bright, exposed diffuser.
    const [r, g, b] = diffuser(lamp).map(value => Math.max(0, 1 - (268 - value) / 159))
    uplight.color.setRGB(r, g, b, SRGBColorSpace)
    const fw = flare.canvas.width,
      fh = flare.canvas.height
    flare.filter = 'none'
    flare.fillStyle = '#000'
    flare.fillRect(0, 0, fw, fh)
    flare.filter = 'blur(5px)'
    const inset = margin / (2 * (1 + margin))
    flare.drawImage(shot.halo, fw * inset, fh * inset, fw * (1 - 2 * inset), fh * (1 - 2 * inset))
    veil.needsUpdate = true

    const prop = typeof artifact === 'string' && artifact !== 'none' ? props[artifact] : undefined
    for (const p of Object.values(props)) p.group.visible = p === prop
    flameLight.intensity = 0
    prop?.move(time)
    const supplyMaterial = shot.supplyMaterial ?? material
    if (shot.bowls && !row) {
      row = supplyTurntable()
      scene.add(row.group)
    }
    row?.update(shot.bowls)
    supply.group.visible = !shot.bowls
    if (!shot.bowls) supply.scoop(scooped, supplyMaterial)
    scattered.material.color.set(grainTone[material])
    const swap = previous?.artifact !== artifact
    if (swap) {
      model?.detach()
      model = typeof artifact === 'string' ? undefined : artifact.mount()
      if (model) corner.add(model.instance)
    }
    meter.drawImage(shot.halo, 0, 0, 1, 1)
    const [red, green, blue] = meter.getImageData(0, 0, 1, 1).data
    uplight.intensity = (brightness * (shot.armLayout ? 0.56 : 2.6) * (0.3 * red + 0.6 * green + 0.1 * blue)) / 255

    const { rig, pivot } = shot
    arm.group.visible = receiver.visible = !!pivot
    device.update(shot.dial)
    if (pivot) arm.move(pivot, shot.held, supplyMaterial, camera, twist(pivot.knob, shot.dial))
    arm.spray(time, supplyMaterial, shot.trail, pivot?.head === 'wheel', shot.impact)
    cast.visible = !!rig || !!pivot
    if (pivot) {
      // The large light casts the link shadows. Tighten the contact
      // separately so the sprung tip meets its own mark on glowing glass.
      const { x, y, z } = pivot
      penumbra.clearRect(0, 0, width / 2, height / 2)
      const spot = (cx: number, cy: number, r: number, alpha: number) => {
        const shade = penumbra.createRadialGradient(cx / 2, cy / 2, 0, cx / 2, cy / 2, r / 2)
        shade.addColorStop(0, '#100604')
        shade.addColorStop(1, '#10060400')
        penumbra.fillStyle = shade
        penumbra.globalAlpha = alpha
        penumbra.fillRect((cx - r) / 2, (cy - r) / 2, r, r)
      }
      const radius = pivot.tip === 'ball' ? 17 : pivot.tip === 'rake' ? 25 : Math.min(19, Math.max(6, pivot.r))
      spot(x + 15, y + 18, 72 + z / 2, 0.38 * Math.exp(-z / 78))
      spot(x + 2, y + 2, 1.45 * radius + z / 2, 0.87 * Math.exp(-z / 16))
      penumbra.globalAlpha = 1
      shade.needsUpdate = true
    }
    if (rig) {
      scene.add(plotter.group)
      plotter.move(rig, shot.held, supplyMaterial)
      // The lamp is high on the far left, so each part's shadow falls a
      // little to the right of it and softens with its height.
      const s = 0.5
      penumbra.clearRect(0, 0, width * s, height * s)
      penumbra.fillStyle = '#1a0904'
      const soft = (x: number, y: number, w: number, h: number, blur: number, alpha: number) => {
        penumbra.filter = `blur(${blur * s}px)`
        penumbra.globalAlpha = alpha
        penumbra.fillRect((x - w / 2) * s, (y - h / 2) * s, w * s, h * s)
      }
      soft(rig.bridge + 46, height / 2, plotter.beam.width + 10, height + 200, 30, 0.26)
      soft(rig.bridge + 46, rig.carriage + 22, 190, 130, 56, 0.2)
      soft(rig.bridge + reach + 34, rig.carriage + 18, 70, 70, 22 + rig.spout * 0.08, 0.16)
      // The blade throws a narrow shadow that tightens as it meets the sand.
      penumbra.save()
      penumbra.translate((rig.bridge - reach + 2 + rig.lift * 0.3) * s, (rig.carriage + 2 + rig.lift * 0.2) * s)
      penumbra.rotate(rig.yaw)
      penumbra.filter = `blur(${(3 + rig.lift * 0.3) * s}px)`
      penumbra.globalAlpha = 0.5 / (1 + rig.lift / 30)
      penumbra.fillRect((-plotter.blade / 2) * s, -6 * s, plotter.blade * s, 12 * s)
      penumbra.restore()
      penumbra.filter = 'none'
      penumbra.globalAlpha = 1
      shade.needsUpdate = true
    } else plotter.group.removeFromParent()
    const moved =
      previous?.setting !== shot.setting ||
      previous?.armLayout !== shot.armLayout ||
      !!pivot ||
      !!rig ||
      !!previous.pivot ||
      !!previous.rig
    renderer.shadowMap.needsUpdate =
      !!clumps || moved || swap || previous?.scooped !== scooped || artifact === 'foliage'
    // A folded arm crosses the light from the candle. Reusing the first
    // shadow here would bake that frame's elbow position into later shots.
    flameLight.shadow.needsUpdate = (swap || moved) && artifact === 'candle'
    previous = { setting: shot.setting, artifact, scooped, armLayout: shot.armLayout, pivot, rig }

    if (airborne !== shot.airborne) {
      airborne?.removeFromParent()
      airborne = shot.airborne
      if (airborne) {
        airborne.position.set(left, -top, 0)
        airborne.scale.set(1, -1, 1)
        scene.add(airborne)
      }
    }
    if (airborne) {
      const material = airborne.material as { uniforms?: Record<string, { value: number }> }
      material.uniforms!.zoom.value = 1920 * camera.projectionMatrix.elements[5] * 0.5
    }

    const { distance, blur } = focus(shot.view)
    renderer.render(scene, camera)
    const focal =
      shot.trackFocus && pivot
        ? -focusPoint
            .set(left + pivot.x, -top - pivot.y, (pivot.changer ? 71 : 12) + pivot.z)
            .applyMatrix4(camera.matrixWorldInverse).z
        : distance
    // The pulled-back overhead reveal keeps the whole drawing sharp.
    const aperture = shot.trackFocus ? blur * (1 - ease(shot.view.tilt, 65, 78)) : blur
    optics.develop(scene, camera, focal, aperture, time, photographs.get(shot.setting ?? 'morning')?.look)
    c.drawImage(canvas, 0, 0, frameWidth, frameHeight)
    c.drawImage(corners.canvas, 0, 0, frameWidth, frameHeight)
  }

  function dispose() {
    model?.detach()
    plotter.dispose()
    // The stream belongs to its own module.
    airborne?.removeFromParent()
    const resources = new Set<{ dispose(): void }>()
    scene.traverse((obj) => {
      if (obj instanceof Mesh || obj instanceof Points) {
        resources.add(obj.geometry)
        if (obj instanceof InstancedMesh) resources.add(obj)
        for (const value of Object.values(obj.material)) if (value instanceof Texture) resources.add(value)
        resources.add(obj.material)
      }
    })
    for (const resource of resources) resource.dispose()
    grains.dispose()
    lit.dispose()
    key.shadow.dispose()
    sun.shadow.dispose()
    windowLight.shadow.dispose()
    cookie.dispose()
    photographs.dispose()
    if (painted) painted.dispose()
    flameLight.shadow.dispose()
    optics.dispose()
    renderer.dispose()
    if (!renderer.getContext().isContextLost()) renderer.forceContextLoss()
    flare.canvas.width = corners.canvas.width = penumbra.canvas.width = 0
  }
  return { render, dispose, camera, lost: () => context.isContextLost() }
}

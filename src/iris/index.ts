import * as T from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { CreateEngine } from '../contract.ts'
import { altitude, follow, lead, pitch, radius, tau } from './score.ts'
import { iris } from './petals.ts'
import { stage, spray } from './stage.ts'
import { gilt } from './optics.ts'
import { lens } from '../lens.ts'

export const createIris: CreateEngine = async (canvas) => {
  const { width, height } = canvas
  const renderer = new T.WebGLRenderer({ canvas, alpha: false, powerPreference: 'high-performance' })
  renderer.setSize(width, height, false)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.94
  const scene = new T.Scene()
  scene.background = new T.Color('#0b2028')
  scene.fog = new T.FogExp2(0x07151f, 0.033)
  const eye = new T.PerspectiveCamera(56, width / height, 0.1, 40)
  const room = new RoomEnvironment()
  const pmrem = new T.PMREMGenerator(renderer)
  const environment = pmrem.fromScene(room, 0.035)
  scene.environment = environment.texture
  scene.environmentIntensity = 0.34
  room.dispose()
  pmrem.dispose()
  const sun = new T.DirectionalLight(0xffeed7, 2.75)
  sun.castShadow = true
  sun.shadow.mapSize.set(1536, 1536)
  Object.assign(sun.shadow.camera, { left: -4.5, right: 4.5, top: 4.5, bottom: -4.5, near: 0.1, far: 30 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.normalBias = 0.018
  sun.shadow.bias = -0.00018
  sun.shadow.radius = 3
  const rim = new T.DirectionalLight(0xd4f8ff, 1.75)
  rim.position.set(3, 3, -5)
  const fill = new T.HemisphereLight(0xe9f1ff, 0xa87945, 0.24)
  scene.add(sun, rim, fill)
  const well = stage(scene),
    keys = iris(scene),
    beads = spray(scene)
  const mirror = new T.WebGLCubeRenderTarget(128, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter })
  const probe = new T.CubeCamera(0.2, 25, mirror)
  const ball = new T.Mesh(new T.SphereGeometry(radius, 96, 64), gilt(mirror.texture))
  ball.castShadow = true
  scene.add(ball)
  const optics = lens(renderer, width, height)
  const simple = new T.MeshBasicMaterial({ color: 0xababab })
  return {
    name: 'Three.js · Iris Drop',
    grains: 0,
    async render(shot, seconds, interval = 0) {
      // Sample symmetrically around the presentation timestamp. Live playback
      // uses one sample and the exporter integrates a short virtual shutter.
      const samples = interval ? 5 : 1
      for (let i = 0; i < samples; i++) {
        const exposure = ((i - (samples - 1) / 2) / samples) * interval * 0.42
        const u = T.MathUtils.euclideanModulo((seconds + exposure) / shot.duration, 1)
        const t = u * shot.turns - lead
        const level = 0.28 * follow(t) + 0.72 * (1.56 - pitch * t)
        const y = altitude(t) - level
        ball.position.y = y
        well(shot, t, level)
        keys(shot, t, level)
        beads(shot, t, level)
        const phi = tau * u
        const elevation = 0.62 + 0.28 * Math.sin(phi - 0.35) + 0.065 * Math.cos(t * tau)
        const angle = 0.46 * Math.sin(phi) + 0.13 * Math.cos(phi * 2)
        const distance = 11.2 * (1 + 0.044 * Math.cos(phi * 2) - 0.046 * Math.cos(t * tau))
        const aim = -0.36 + 0.11 * Math.sin(phi)
        const orbit = distance * Math.cos(elevation)
        eye.position.set(orbit * Math.sin(angle), distance * Math.sin(elevation) + aim, orbit * Math.cos(angle))
        eye.lookAt(0, aim, 0)
        const aspect = width / height
        eye.fov =
          (2 * Math.atan((3.31 / (Math.min(aspect, 1.05) * 11.2)) * Math.pow(1 / shot.zoom, 0.48)) * 180) / Math.PI
        eye.updateProjectionMatrix()
        const az = (shot.light * tau) / 360
        sun.position.set(5.4 * Math.sin(az), 7.1, 5.4 * Math.cos(az))

        // Capture the keys and the fluted room from the ball's centre. Glossy
        // secondary reflections don't need another set of shadow maps.
        if (i === 0) {
          probe.position.copy(ball.position)
          ball.visible = false
          scene.overrideMaterial = simple
          renderer.shadowMap.enabled = false
          probe.update(renderer, scene)
          renderer.shadowMap.enabled = true
          scene.overrideMaterial = null
          ball.visible = true
        }
        optics.render(scene, eye, eye.position.distanceTo(ball.position) - 0.42, i, samples)
      }
    },
    dispose() {
      scene.traverse((object) => {
        if (object instanceof T.Mesh) {
          object.geometry.dispose()
          object.material.dispose()
          if (object instanceof T.InstancedMesh) object.dispose()
        }
      })
      sun.shadow.dispose()
      mirror.dispose()
      simple.dispose()
      optics.dispose()
      environment.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

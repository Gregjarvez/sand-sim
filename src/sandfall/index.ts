import * as T from 'three'
import type { CreateEngine } from '../contract.ts'
import { lens } from '../lens.ts'
import { dune } from './dune.ts'
import { grains } from './grains.ts'

const tau = 2 * Math.PI
export const createSandfall: CreateEngine = async (canvas) => {
  const { width, height } = canvas
  const renderer = new T.WebGLRenderer({ canvas, alpha: false, powerPreference: 'high-performance' })
  renderer.setSize(width, height, false)
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 0.96
  const scene = new T.Scene()
  const eye = new T.PerspectiveCamera(50, width / height, 0.1, 40)
  const optics = lens(renderer, width, height)
  const uniforms = {
    time: { value: 0 },
    duration: { value: 10 },
    cycles: { value: 5 },
    ridges: { value: 5 },
    relief: { value: 0.7 },
    base: { value: new T.Color() },
    accent: { value: new T.Color() },
    sun: { value: new T.Vector3() },
    pixels: { value: height },
    size: { value: 1 },
    seed: { value: 0 },
    strength: { value: 1 },
  }
  scene.add(dune(uniforms))
  grains(scene, uniforms, width <= 300)
  const sky = new T.Mesh(
    new T.SphereGeometry(27, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms,
      vertexShader: `varying vec3 dir;
      void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 dir;
      uniform vec3 base;
      void main(){
        vec3 v=normalize(dir);
        float soft=pow(max(0.,dot(v,normalize(vec3(-.34,.2,-1.)))),7.);
        vec3 c=vec3(.004,.007,.011)+(.014+.16*base)*soft;
        gl_FragColor=vec4(c,1.);
      }`,
    }),
  )
  sky.renderOrder = -1
  scene.add(sky)
  return {
    name: 'Three.js · Sandfall',
    grains: 0,
    async render(shot, seconds, interval = 0) {
      uniforms.duration.value = shot.duration
      uniforms.cycles.value = shot.turns
      uniforms.ridges.value = shot.teeth
      uniforms.relief.value = shot.depth
      uniforms.base.value.set(shot.sand)
      uniforms.accent.value.set(shot.accent)
      uniforms.strength.value = shot.mix
      uniforms.size.value = 0.72 + shot.coarseness * 0.95
      uniforms.seed.value = (shot.seed * 0.37) % tau
      const az = (shot.light * tau) / 360
      uniforms.sun.value.set(Math.sin(az), 0.84, Math.cos(az)).normalize()
      const samples = interval ? 4 : 1
      for (let i = 0; i < samples; i++) {
        const t = T.MathUtils.euclideanModulo(
          seconds + interval * 0.32 * ((i + 0.5) / samples - 0.5),
          shot.duration,
        )
        uniforms.time.value = t
        const phase = (t * tau) / shot.duration
        const elevation = 0.56 + 0.285 * Math.sin(phase - 0.19)
        const angle = 0.4 * Math.sin(phase + 0.75)
        // Lean into the avalanche at the high point of the orbit.
        const close = Math.pow(0.5 + 0.5 * Math.sin(phase - 0.61), 3)
        const distance = 11.1 + 0.82 * Math.cos(phase - 0.14) - 2.65 * close
        const aim = 1.02 + 0.16 * Math.sin(phase + 0.35) + 0.41 * close
        const orbit = distance * Math.cos(elevation)
        eye.position.set(orbit * Math.sin(angle), distance * Math.sin(elevation) + aim, orbit * Math.cos(angle))
        eye.lookAt(0, aim, 0)
        eye.fov =
          (2 * Math.atan(3.05 / (Math.min(eye.aspect, 1.1) * 11 * Math.pow(shot.zoom, 0.73))) * 180) / Math.PI
        eye.updateProjectionMatrix()
        uniforms.pixels.value = height * eye.projectionMatrix.elements[5] * 0.5
        optics.render(scene, eye, distance - 1.12, i, samples)
      }
    },
    dispose() {
      scene.traverse((o) => {
        if (o instanceof T.Points || o instanceof T.Mesh) {
          o.material.dispose()
          o.geometry.dispose()
        }
      })
      optics.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

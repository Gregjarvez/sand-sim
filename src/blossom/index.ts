import * as T from 'three'
import type { CreateEngine } from '../contract.ts'
import { lens } from '../lens.ts'
import heightField from './field.glsl?raw'
import surface from './sand.glsl?raw'

const tau = 2 * Math.PI
const fragment = `
  varying vec3 colour;
  varying float sparkle;
  varying vec2 lightDir;
  void main(){
    #ifdef GRAINS
      vec2 q=(gl_PointCoord-.5)*vec2(2.,-2.);
      float d=dot(q,q);
      if(d>1.)discard;
      float side=dot(q,lightDir);
      float facet=.66+.52*sqrt(1.-d)+.32*side;
      float glint=smoothstep(.20,.75,side)*sparkle;
      gl_FragColor=vec4(colour*facet+vec3(1.15,.85,.53)*glint,1.);
    #else
      gl_FragColor=vec4(colour,1.);
    #endif
  }`

export const createBlossom: CreateEngine = async (canvas) => {
  const { width, height } = canvas
  const renderer = new T.WebGLRenderer({ canvas, alpha: false, powerPreference: 'high-performance' })
  renderer.setSize(width, height, false)
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
  const lensPass = lens(renderer, width, height)
  const scene = new T.Scene()
  scene.background = new T.Color('#080508')
  const eye = new T.PerspectiveCamera(52, width / height, 0.1, 40)
  const target = new T.WebGLRenderTarget(768, 384, {
    type: renderer.extensions.has('EXT_color_buffer_float') ? T.HalfFloatType : T.UnsignedByteType,
    wrapS: T.RepeatWrapping,
    depthBuffer: false,
  })
  const uniforms = {
    relief: { value: target.texture },
    phase: { value: 0 },
    pulse: { value: 0 },
    seed: { value: 0 },
    lobes: { value: 6 },
    amount: { value: 1 },
    strength: { value: 1 },
    pixels: { value: height },
    size: { value: 1 },
    base: { value: new T.Color() },
    accent: { value: new T.Color() },
    key: { value: new T.Vector3() },
  }
  // Compute the polar displacement once per sample and share it between
  // the bed and every airborne grain, including normal calculations.
  const field = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: 'void main(){gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader: heightField,
    }),
  )
  field.frustumCulled = false
  const ortho = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const dune = new T.Mesh(
    new T.PlaneGeometry(1, 1, 512, 320),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: surface,
      fragmentShader: fragment,
      side: T.DoubleSide,
    }),
  )
  dune.frustumCulled = false
  const count = width <= 300 ? 108000 : 525000
  let state = 7903
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(Float32Array.from({ length: 3 * count }, random), 3))
  const grains = new T.Points(
    geo,
    new T.ShaderMaterial({
      uniforms,
      defines: { GRAINS: 1 },
      vertexShader: surface,
      fragmentShader: fragment,
    }),
  )
  grains.frustumCulled = false
  scene.add(dune, grains)
  return {
    name: 'Three.js · Blossom',
    grains: 0,
    async render(shot, seconds, interval = 0) {
      uniforms.base.value.set(shot.sand)
      uniforms.accent.value.set(shot.accent)
      uniforms.size.value = 0.77 + 0.96 * shot.coarseness
      uniforms.strength.value = shot.mix
      uniforms.amount.value = shot.depth
      uniforms.seed.value = (shot.seed * 0.051) % tau
      uniforms.lobes.value = shot.teeth
      const az = (shot.light * tau) / 360
      uniforms.key.value.set(Math.sin(az), 1.12, Math.cos(az)).normalize()
      const samples = interval ? 4 : 1
      for (let i = 0; i < samples; i++) {
        const t = T.MathUtils.euclideanModulo(
          seconds + interval * 0.36 * ((i + 0.5) / samples - 0.5),
          shot.duration,
        )
        const phase = (t * tau) / shot.duration
        uniforms.phase.value = phase
        uniforms.pulse.value = phase * shot.turns + 0.8
        renderer.setRenderTarget(target)
        renderer.render(field, ortho)
        const elevation = 1.03 + 0.47 * Math.sin(phase + 0.36)
        const angle = 0.43 * Math.cos(phase - 0.14)
        const distance = 10.14 + 0.76 * Math.sin(phase - 0.25)
        const aim = 0.47 + 0.15 * Math.cos(phase * shot.turns)
        const orbit = distance * Math.cos(elevation)
        eye.position.set(orbit * Math.sin(angle), distance * Math.sin(elevation) + aim, orbit * Math.cos(angle))
        eye.lookAt(0, aim, 0)
        eye.fov =
          (2 * Math.atan(3.01 / (Math.min(eye.aspect, 1.05) * 10.9 * Math.pow(shot.zoom, 0.72))) * 180) / Math.PI
        eye.updateProjectionMatrix()
        uniforms.pixels.value = height * eye.projectionMatrix.elements[5] * 0.5
        lensPass.render(scene, eye, distance - 0.54, i, samples)
      }
    },
    dispose() {
      for (const mesh of [dune, grains, field]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
      target.dispose()
      lensPass.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

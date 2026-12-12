import * as T from 'three'
import type { CreateEngine } from '../contract.ts'
import { lens } from '../lens.ts'
import vertex from './braid.glsl?raw'

const tau = 2 * Math.PI
const fragment = `
varying vec3 albedo;
varying float glint;
varying vec2 lightDir;
void main() {
  vec2 uv=(gl_PointCoord-.5)*vec2(2.,-2.);
  float r=dot(uv,uv);
  if(r>1.)discard;
  float key=dot(lightDir,uv);
  float facet=.61+.64*sqrt(1.-r)+.39*key;
  gl_FragColor=vec4(albedo*facet+glint*smoothstep(.28,.83,key)*vec3(1.,.85,.6),1.);
}
`

export const createLoom: CreateEngine = async (canvas) => {
  const { width, height } = canvas
  const renderer = new T.WebGLRenderer({ canvas, powerPreference: 'high-performance', alpha: false })
  renderer.setSize(width, height, false)
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  const scene = new T.Scene()
  const eye = new T.PerspectiveCamera(45, width / height, 0.1, 40)
  const optics = lens(renderer, width, height)
  const uniforms = {
    t: { value: 0 },
    cycles: { value: 1 },
    laps: { value: 1 },
    strands: { value: 3 },
    twist: { value: 0.65 },
    seed: { value: 0 },
    base: { value: new T.Color() },
    accent: { value: new T.Color() },
    strength: { value: 1 },
    sun: { value: new T.Vector3() },
    scale: { value: 1 },
  }
  const background = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      vertexShader: `varying vec2 xy;
     void main(){xy=position.xy;gl_Position=vec4(xy,.999,1.);}`,
      fragmentShader: `varying vec2 xy;
     uniform vec3 base, accent;
     uniform float t;
     void main(){
       vec2 p=xy+vec2(.08*sin(t),.12*cos(t));
       float glow=exp(-1.07*dot(p+vec2(.72,-.46),p+vec2(.72,-.46)));
       float glow2=exp(-2.03*dot(p-vec2(.96,-.74),p-vec2(.96,-.74)));
       gl_FragColor=vec4(vec3(.002,.004,.008)+.073*glow*base+.022*glow2*accent,1.);
     }`,
    }),
  )
  background.frustumCulled = false
  background.renderOrder = -1
  scene.add(background)
  let state = 685
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const count = width <= 300 ? 155000 : 810000
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(Float32Array.from({ length: count * 3 }, random), 3))
  geometry.setAttribute('grain', new T.BufferAttribute(Float32Array.from({ length: count * 3 }, random), 3))
  const material = new T.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader: fragment })
  const cloud = new T.Points(geometry, material)
  cloud.frustumCulled = false
  scene.add(cloud)
  return {
    name: 'Three.js · Sand Loom',
    grains: 0,
    async render(shot, seconds, interval = 0) {
      uniforms.cycles.value = shot.turns
      uniforms.laps.value = Math.max(1, Math.round(shot.duration / 6.2))
      uniforms.strands.value = shot.teeth
      uniforms.twist.value = shot.depth
      uniforms.seed.value = (shot.seed * 0.371) % tau
      uniforms.base.value.set(shot.sand)
      uniforms.accent.value.set(shot.accent)
      uniforms.strength.value = shot.mix
      const light = (shot.light * tau) / 360
      uniforms.sun.value.set(Math.sin(light), 0.57, Math.cos(light)).normalize()
      const samples = interval ? 4 : 1
      for (let i = 0; i < samples; i++) {
        const time = T.MathUtils.euclideanModulo(
          seconds + interval * 0.32 * ((i + 0.5) / samples - 0.5),
          shot.duration,
        )
        const phase = (time * tau) / shot.duration
        uniforms.t.value = phase
        const az = 0.22 * Math.sin(phase)
        const distance = 10.35 + 0.57 * Math.cos(phase - 0.8)
        eye.position.set(distance * Math.sin(az), 0.62 * Math.cos(phase), distance * Math.cos(az))
        eye.lookAt(0, 0, 0)
        eye.fov =
          (2 * Math.atan(2.14 / (Math.min(eye.aspect, 1.14) * 10.35 * Math.pow(shot.zoom, 0.6))) * 180) / Math.PI
        eye.updateProjectionMatrix()
        uniforms.scale.value = height * 0.5 * eye.projectionMatrix.elements[5] * (0.67 + shot.coarseness * 0.89)
        optics.render(scene, eye, distance - 0.84, i, samples)
      }
    },
    dispose() {
      geometry.dispose()
      material.dispose()
      background.geometry.dispose()
      background.material.dispose()
      optics.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}

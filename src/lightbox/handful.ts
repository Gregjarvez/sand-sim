import { BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector3 } from 'three'
import type { Material } from './film.ts'
import { mineral } from './mineral.ts'
import { randomSource } from './sand.ts'

// A small exposed surface inside the curled fingers. It shares the hand's
// depth buffer so the thumb, knuckles and palm occlude the grains as they
// turn. The opening stays fixed while the surface drains towards it.
export function handful() {
  const random = randomSource(9243)
  const geometry = new BufferGeometry()
  const count = 16800
  const position = new Float32Array(count * 3)
  const light = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const radius = Math.sqrt(random())
    const angle = random() * Math.PI * 2
    const x = radius * Math.cos(angle)
    const y = radius * Math.sin(angle)
    position[3 * i] = 0.475 + 0.495 * x
    position[3 * i + 1] = 0.394 * y * (1 + 0.35 * x)
    position[3 * i + 2] = -0.24 + 0.32 * Math.sqrt(1 - radius * radius) + random() * 0.046
    light[i] = random()
  }
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('salt', new BufferAttribute(light, 1))
  const base = { value: new Vector3() }
  const tint = { value: new Vector3() }
  const empty = { value: 0 }
  const shader = new ShaderMaterial({
    uniforms: { base, tint, empty },
    vertexShader: /* glsl */ `
      attribute float salt;
      uniform float empty;
      varying float grain, shade;
      void main() {
        grain = salt;
        shade = clamp(.69 + position.z * 2.3 + position.y * .77 - position.x * .29, .13, 1.);
        gl_PointSize = 1.32 + 1.31 * fract(salt * 25.);
        // As the pocket empties, the last grains run along the underside
        // of the index, curving down to the gap above the thumb.
        vec3 local = position;
        local.y *= 1. - empty;
        local.y += empty * (.14 * sin(3.14159 * position.x) + .14 * (salt - .5));
        local.y += .022 * sin(position.x * 19. + position.y * 6.);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(local, 1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 base, tint;
      varying float grain, shade;
      void main() {
        vec2 uv = gl_PointCoord - .5;
        if(dot(uv,uv) > .25) discard;
        float sparkle = smoothstep(.949,1.,grain) * max(0.,.25-uv.x-uv.y);
        float light = (.137 + grain * .48) * (.72 - .35 * uv.x - .39 * uv.y) + sparkle;
        gl_FragColor = vec4(base + tint * light * shade, 1.);
      }`,
  })
  const points = new Points(geometry, shader)
  points.frustumCulled = false
  const axis = new Vector3()
  function update(mouth: Vector3, joints: Vector3[], amount: number, material: Material) {
    points.visible = amount > 0.00001
    if (!points.visible) return
    const look = mineral[material]
    base.value.fromArray(look.bed).multiplyScalar(1 / 255)
    tint.value.fromArray(look.facet)
    axis.copy(joints[2]).lerp(joints[6], 0.5).sub(mouth)
    points.position.copy(mouth)
    points.rotation.z = Math.atan2(axis.y, axis.x)
    const span = 24 + 0.57 * Math.hypot(axis.x, axis.y)
    const thickness = Math.sqrt(amount)
    empty.value = 1 - thickness
    points.scale.set(span, span, span * thickness)
    geometry.setDrawRange(0, Math.ceil(count * Math.min(thickness, 6 * amount ** 1.26)))
  }
  return { points, update }
}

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
    // Order by volume remaining when this grain leaves. The first
    // grains to be gathered sit furthest back against the palm.
    position[3 * i] = (i + random()) / count
    position[3 * i + 1] = 2 * random() - 1
    position[3 * i + 2] = random()
    light[i] = random()
  }
  geometry.setAttribute('position', new BufferAttribute(position, 3))
  geometry.setAttribute('salt', new BufferAttribute(light, 1))
  const base = { value: new Vector3() }
  const tint = { value: new Vector3() }
  const load = { value: 0 }
  const shader = new ShaderMaterial({
    uniforms: { base, tint, load },
    vertexShader: /* glsl */ `
      attribute float salt;
      uniform float load;
      varying float grain, shade;
      void main() {
        grain = salt;
        gl_PointSize = 1.32 + 1.31 * fract(salt * 25.);
        // As the pocket opens, the loose surface runs towards the
        // aperture faster than the sand lodged in the folds of the skin.
        float amount = max(0., load - position.x);
        float x = pow(amount, .69 + .27 * position.z + .16 * abs(position.y));
        float side = position.y;
        float bank = sqrt(max(0., 4. * x * (1. - x)));
        float ripple = sin(19. * x + 4. * side + 7. * load);
        float y = side * (.065 + bank * (.19 + .24 * x)) + .021 * bank * ripple;
        float z = (.31 * bank * sqrt(max(0., 1. - side * side)) - .236) * sqrt(load);
        z += .037 * position.z + .016 * ripple;
        vec3 local = vec3(x, y, z);
        shade = clamp(.72 + z * 2.2 + y * .79 - x * .22 + .07 * ripple, .17, 1.);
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
    load.value = amount
    points.scale.setScalar(span)
    geometry.setDrawRange(0, Math.ceil(count * amount))
  }
  return { points, update }
}

import {
  BufferGeometry,
  ConstantAlphaFactor,
  CustomBlending,
  DynamicDrawUsage,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  Points,
  Scene,
  ShaderMaterial,
  SrcAlphaFactor,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { Material } from './film.ts'
import { mineral } from './mineral.ts'
import { width, height } from './sand.ts'
import { supplyForFilm } from './deposition.ts'

const shadowDensity = 0.24
const vertexShader = /* glsl */ `
attribute vec3 grain;
uniform bool shadow;
varying vec2 trail;
varying float size, radius, salt, altitude;
void main() {
  salt = grain.z;
  altitude = position.z;
  vec2 p = position.xy;
  radius = (.48 + .46 * fract(salt * 23.68)) * (1. + .0016 * altitude);
  // A short exposure streak is aligned to the grain's instantaneous
  // trajectory. Cap it to keep individual crystals visible in the fan.
  trail = grain.xy * min(.0012, 1.65 / max(1., length(grain.xy)));
  if (shadow) {
    // An area key casts a softer shadow as the stream rises. Each grain
    // samples one point on that light and keeps it throughout its flight.
    vec2 penumbra = fract(salt * vec2(13.9, 57.44)) + fract(salt * vec2(87.13, 37.03)) - 1.;
    p += (vec2(.37, .24) + .24 * penumbra) * altitude;
    trail = vec2(0.);
    size = 2.2 + .48 * sqrt(altitude);
  } else {
    size = 2. * (radius + length(trail) + .65);
  }
  gl_PointSize = size;
  gl_Position = vec4(p / vec2(${width / 2}., -${height / 2}.) + vec2(-1., 1.), -altitude / 320., 1.);
}
`

const fragmentShader = /* glsl */ `
uniform bool shadow;
uniform vec3 tint, base;
uniform float sparkle;
varying vec2 trail;
varying float size, radius, salt, altitude;
void main() {
  vec2 d = gl_PointCoord - .5;
  if (shadow) {
    float q = max(0., 1. - 4. * dot(d,d));
    gl_FragColor = vec4(vec3(.19, .09, .034) * ${shadowDensity}, q*q * 2.35 / (size * size));
    return;
  }
  vec2 p = d * size;
  float t = clamp(dot(p, trail) / max(.00001, dot(trail, trail)), -1., 1.);
  vec2 local = p - t * trail;
  float r = length(local);
  if (r > radius + .51) discard;
  float alpha = (1. - smoothstep(radius - .44, radius + .51, r)) * radius / (radius + length(trail) * .63);
  float face = clamp(.53 - dot(local, vec2(.6,.44)) / radius, 0., 1.);
  float glint = smoothstep(.92, .997, salt) * pow(face, 4.) * sparkle;
  vec3 body = base + tint * ((.19 + .49 * salt) * (.47 + .73 * face) + .62 * glint);
  gl_FragColor = vec4(body, alpha);
}
`

type Range = ReturnType<ReturnType<typeof supplyForFilm>['at']>

// The opening is the same for the GPU and CPU beds. Render the actual
// destination of each moving grain, with a ballistic drop followed by a
// short, damped bounce. Its final frame becomes the solver's first frame.
export function fallingSand() {
  const { flights, counts, seed, order, bounce, at } = supplyForFilm()
  let capacity = 0
  for (let i = 0; i < flights.length; i++) {
    const { first } = at(flights[i].start)
    capacity = Math.max(capacity, counts[i + 1] - counts[first])
  }
  const particles = new Float32Array(capacity * 6)
  function update(time: number, { first, last }: Range) {
    let cursor = 0
    for (let i = first; i < last; i++) {
      const { x, y, z, start, fall, centre } = flights[i]
      const flight = Math.min(1, (time - start) / fall)
      const rebound = Math.max(0, (time - start - fall) / bounce)
      const rest = 1 - rebound
      const hop = Math.min(1, rebound / 0.46)
      const altitude = z * (1 - flight * flight) + 52 * hop * (1 - hop)
      for (let j = counts[i]; j < counts[i + 1]; j++) {
        const id = order[j]
        const dest = seed.packed[id]
        const hash = Math.imul(id ^ 0xfba3, 0x9e3779b1) >>> 0
        const px = x + ((hash & 255) + ((hash >>> 16) & 255) - 255) * 0.046
        const py = y + (((hash >>> 8) & 255) + (hash >>> 24) - 255) * 0.033
        // Most of the throw falls in a narrow stream. On impact the
        // grains scatter out from its core and lose speed on the bed.
        const loose = ((hash >>> 16) & 255) / 255
        const scatter = 0.058 + loose * loose * 0.39
        const dx = (dest & 65535) / 16 + 0.5 - centre.x
        const dy = (dest >>> 16) / 16 + 0.5 - centre.y
        const ax = centre.x - px + dx * scatter
        const ay = centre.y - py + dy * scatter
        // A collision redirects the grain slightly. Sideways motion and
        // sliding both die away at its exact resting place on the glass.
        const drag = (hash & 255) / 150 - 0.5
        const deflect = (((hash >>> 8) & 255) / 255 - 0.5) * 0.71
        const slip = rebound * rest * rest
        const distance = (1 - rest * rest + drag * slip) * (1 - scatter)
        const turn = deflect * slip
        particles[cursor++] = px + flight * ax + distance * dx - turn * dy
        particles[cursor++] = py + flight * ay + distance * dy + turn * dx
        particles[cursor++] = altitude
        const slipRate = rest * (1 - 3 * rebound)
        const speed = ((2 * rest + drag * slipRate) * (1 - scatter)) / bounce
        const drift = (deflect * slipRate) / bounce
        particles[cursor++] = flight < 1 ? ax / fall : speed * dx - drift * dy
        particles[cursor++] = flight < 1 ? ay / fall : speed * dy + drift * dx
        particles[cursor++] = (hash >>> 24) / 255
      }
    }
    return cursor / 6
  }

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: true })
  const gl = context && new WebGLRenderer({ canvas, context, alpha: true })
  gl?.setSize(width, height, false)
  const geometry = new BufferGeometry()
  const data = new InterleavedBuffer(particles, 6).setUsage(DynamicDrawUsage)
  geometry.setAttribute('position', new InterleavedBufferAttribute(data, 3, 0))
  geometry.setAttribute('grain', new InterleavedBufferAttribute(data, 3, 3))
  const scene = new Scene()
  const camera = new OrthographicCamera()
  const tint = { value: new Vector3() }
  const base = { value: new Vector3() }
  const sparkle = { value: 1 }
  function layer(shadow: boolean) {
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { tint, base, sparkle, shadow: { value: shadow } },
      depthTest: !shadow,
      depthWrite: !shadow,
      transparent: true,
    })
    const points = new Points(geometry, material)
    points.frustumCulled = false
    points.renderOrder = shadow ? 0 : 1
    scene.add(points)
    return material
  }
  const shadows = layer(true)
  // Even a dense stream can only block the key light. Limit the opacity
  // of the combined shadow so the illuminated glass still shines through.
  shadows.blending = CustomBlending
  shadows.blendSrc = SrcAlphaFactor
  shadows.blendSrcAlpha = ConstantAlphaFactor
  shadows.blendDst = shadows.blendDstAlpha = OneMinusSrcAlphaFactor
  shadows.blendAlpha = shadowDensity
  const grains = layer(false)
  function draw(c: CanvasRenderingContext2D, time: number, range: Range, material: Material) {
    const count = update(time, range)
    if (!count) return
    const look = mineral[material]
    if (!gl || context.isContextLost()) {
      // Keep the falling stream in browsers without a WebGL context.
      c.save()
      c.globalAlpha = 0.72
      c.fillStyle = material === 'basalt' ? '#26232a' : material === 'river' ? '#74411b' : '#ab7947'
      for (let i = 0; i < count * 6; i += 18) c.fillRect(particles[i], particles[i + 1], 1.8, 1.8)
      c.restore()
      return
    }
    tint.value.fromArray(look.facet)
    base.value.fromArray(look.bed).multiplyScalar(1 / 255)
    sparkle.value = look.sparkle
    geometry.setDrawRange(0, count)
    data.addUpdateRange(0, count * 6)
    data.needsUpdate = true
    gl.render(scene, camera)
    c.drawImage(canvas, 0, 0)
  }
  function dispose() {
    geometry.dispose()
    shadows.dispose()
    grains.dispose()
    gl?.dispose()
    gl?.forceContextLoss()
  }
  return { draw, dispose }
}

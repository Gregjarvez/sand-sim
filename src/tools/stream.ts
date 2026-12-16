import { pigment } from '../sand/mineral.ts'
import { wheelRelease } from './dispenser.ts'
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
import type { Material } from '../sand/material.ts'
import { scale } from './film.ts'
import { mineral } from '../sand/mineral.ts'
import { width, height } from '../sand/sand.ts'
import { impactScale, lastRebound, supplyForFilm, type PourFrame } from './deposition.ts'
import { parcelSize } from '../sand/pour.ts'
import { release, spoutAt, stream, streamDuration } from './prelude.ts'

const shadowDensity = 0.24
const vertexShader = /* glsl */ `
attribute vec4 grain;
uniform bool shadow;
uniform float zoom;
varying vec2 trail;
varying float size, radius, salt, light, bounce, opacity;
void main() {
  salt = grain.z;
  float altitude = position.z;
  light = abs(grain.w);
  bounce = grain.w < 0. ? smoothstep(0., 5., altitude) : 0.;
  // The bed already contains the rebounding grains. Blend their extra
  // highlights and shadows into the bed as they come back to rest.
  opacity = grain.w < 0. ? smoothstep(0., 2.5, altitude) : 1.;
  vec2 p = position.xy;
  radius = (.38 + .45 * fract(salt * 23.68)) * (1. + .0012 * altitude);
  // A short exposure streak is aligned to the grain's instantaneous
  // trajectory. Cap it to keep individual crystals visible in the fan.
  trail = grain.xy * min(.0017, 2.4 / max(1., length(grain.xy)));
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
#ifdef SPATIAL
  // Glass pixels and height above the sand, seen through the scene camera.
  // The same sprite covers fewer screen pixels as it recedes.
  vec4 view = modelViewMatrix * vec4(p, altitude, 1.);
  gl_PointSize = max(1.6, size * zoom / -view.z);
  gl_Position = projectionMatrix * view;
#else
  gl_PointSize = size;
  gl_Position = vec4(p / vec2(${width / 2}., -${height / 2}.) + vec2(-1., 1.), -altitude / 320., 1.);
#endif
}
`

const fragmentShader = /* glsl */ `
uniform bool shadow;
uniform vec3 tint, base;
uniform float sparkle;
varying vec2 trail;
varying float size, radius, salt, light, bounce, opacity;
void main() {
  vec2 d = gl_PointCoord - .5;
  if (shadow) {
    float q = max(0., 1. - 4. * dot(d,d));
    gl_FragColor = vec4(vec3(.19, .09, .034) * ${shadowDensity}, opacity * q*q * 2.35 / (size * size));
    return;
  }
  vec2 p = d * size;
  float t = clamp(dot(p, trail) / max(.00001, dot(trail, trail)), -1., 1.);
  vec2 local = p - t * trail;
  float r = length(local);
  // Keep the soft edge under a pixel as the lens approaches the stream.
  float edge = clamp(.5 * fwidth(r), .06, .5);
  if (r > radius + edge) discard;
  float alpha = (1. - smoothstep(radius - edge, radius + edge, r)) * radius / (radius + length(trail) * .63);
  float face = clamp(.53 - dot(local, vec2(.6,.44)) / radius, 0., 1.);
  float glint = smoothstep(.92, .997, salt) * pow(face, 4.) * sparkle;
  vec3 body = base + tint * ((.18 + .53 * salt) * (.47 + .73 * face) * light + (.62 + bounce) * glint);
  gl_FragColor = vec4(body, opacity * alpha);
}
`

// The falling grains arrive at the same locations and times as the
// impacts that feed the shallow-layer simulation on the glass.
export function fallingSand() {
  const { flights, counts, seed, hit, final, at } = supplyForFilm()
  let capacity = 0
  for (let i = 0; i < flights.length; i++) {
    const { bouncing } = at(flights[i].start)
    capacity = Math.max(capacity, counts[i + 1] - counts[bouncing])
  }
  const particles = new Float32Array(capacity * 7)
  function update({ time, first, last, bouncing, wheel }: PourFrame, field: Float32Array) {
    let cursor = 0
    // The backlight already sees the mass in these columns. The key light
    // also catches the upper grains as they skip over the spreading bank.
    for (let i = bouncing; i < first; i++) {
      const age = time - flights[i].land
      for (let j = counts[i]; j < counts[i + 1]; j += parcelSize) {
        const parcel = j / parcelSize
        const offset = parcel * 4
        const dx = field[offset],
          dy = field[offset + 1]
        const size = field[offset + 2],
          twist = field[offset + 3]
        const end = Math.min(j + parcelSize, counts[i + 1])
        for (let k = j; k < end; k += 4) {
          const h = Math.imul(k ^ 0x4caf, 0x85ebca6b) >>> 0
          const duration = lastRebound * (0.3 + 0.7 * (h / 4294967296) ** 2)
          if (age >= duration) continue
          const p = seed.packed[k]
          const x = (p & 65535) + 8,
            y = (p >>> 16) + 8
          const light = (h & 255) / 255
          particles[cursor++] = (x * size - y * twist + dx) / 16
          particles[cursor++] = (x * twist + y * size + dy) / 16
          particles[cursor++] = 0.5 * 9810 * scale * age * (duration - age)
          particles[cursor++] = hit.vx[parcel] * (1 - age * 2)
          particles[cursor++] = hit.vy[parcel] * (1 - age * 2)
          particles[cursor++] = light
          particles[cursor++] = -1.22
        }
      }
    }
    for (let i = first; i < last; i++) {
      const { x, y, centre, land } = flights[i]
      // A pocket gives its grains a downward launch. Preserve each
      // simulated impact and solve the shorter arc from the moving lip.
      const start = wheel ? wheelRelease(flights[i].start) : flights[i].start
      const z = wheel ? stream((start - release) / streamDuration).z : flights[i].z
      const fall = land - start
      const flight = Math.min(1, (time - start) / fall)
      const altitude = (1 - flight) * (z + 0.5 * 9810 * scale * fall * fall * flight)
      // Each grain keeps the travel of the spout it left. It was released
      // where the spout stood one fall earlier and lands under it now.
      const spout = spoutAt(start)
      const span = Math.hypot(x - centre.x, y - centre.y)
      const nx = (y - centre.y) / span,
        ny = (centre.x - x) / span
      const pinch = 0.85 + 0.18 * Math.sin(start * 31) + 0.09 * Math.sin(start * 73)
      for (let j = counts[i]; j < counts[i + 1]; j += parcelSize) {
        const parcel = j / parcelSize
        const q = final[parcel]
        const tx = hit.x[parcel] - (q & 65535) * (impactScale / 16)
        const ty = hit.y[parcel] - (q >>> 16) * (impactScale / 16)
        const across = nx * (hit.x[parcel] - centre.x) + ny * (hit.y[parcel] - centre.y)
        const shade = (0.94 - 0.44 * Math.tanh(across / 18)) * (0.65 + 0.5 * flight)
        const end = Math.min(j + parcelSize, counts[i + 1])
        for (let k = j; k < end; k++) {
          const grain = seed.packed[k]
          const h = Math.imul(k ^ 0xfba3, 0x9e3779b1)
          const hash = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0
          const px = spout.x + ((hash & 255) + ((hash >>> 16) & 255) - 255) * 0.048 * pinch
          const py = spout.y + (((hash >>> 8) & 255) + (hash >>> 24) - 255) * 0.039 * pinch
          const dx = tx + ((grain & 65535) + 8) * (impactScale / 16) - px
          const dy = ty + ((grain >>> 16) + 8) * (impactScale / 16) - py
          particles[cursor++] = px + dx * flight
          particles[cursor++] = py + dy * flight
          particles[cursor++] = altitude
          particles[cursor++] = dx / fall
          particles[cursor++] = dy / fall
          particles[cursor++] = (hash >>> 24) / 255
          particles[cursor++] = shade
        }
      }
    }
    return cursor / 7
  }

  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: true })
  const gl = context && new WebGLRenderer({ canvas, context, alpha: true })
  gl?.setSize(width, height, false)
  const geometry = new BufferGeometry()
  const data = new InterleavedBuffer(particles, 7).setUsage(DynamicDrawUsage)
  geometry.setAttribute('position', new InterleavedBufferAttribute(data, 3, 0))
  geometry.setAttribute('grain', new InterleavedBufferAttribute(data, 4, 3))
  const scene = new Scene()
  const camera = new OrthographicCamera()
  const tint = { value: new Vector3() }
  const base = { value: new Vector3() }
  const sparkle = { value: 1 }
  function layer(shadow: boolean, spatial = false) {
    const material = new ShaderMaterial({
      vertexShader,
      fragmentShader,
      uniforms: { tint, base, sparkle, shadow: { value: shadow }, zoom: { value: 1 } },
      defines: spatial ? { SPATIAL: '' } : {},
      depthTest: !shadow,
      depthWrite: !shadow,
      transparent: true,
    })
    const points = new Points(geometry, material)
    points.frustumCulled = false
    points.renderOrder = shadow ? 0 : 1
    if (!spatial) scene.add(points)
    return points
  }
  const shadows = layer(true).material
  // Even a dense stream can only block the key light. Limit the opacity
  // of the combined shadow so the illuminated glass still shines through.
  shadows.blending = CustomBlending
  shadows.blendSrc = SrcAlphaFactor
  shadows.blendSrcAlpha = ConstantAlphaFactor
  shadows.blendDst = shadows.blendDstAlpha = OneMinusSrcAlphaFactor
  shadows.blendAlpha = shadowDensity
  const flat = layer(false)
  const grains = flat.material
  // The same grains for a scene with its own camera. Their shadows stay
  // on the glass, so only the airborne layer needs the third dimension.
  const airborne = layer(false, true)
  airborne.visible = false
  // Allocate the GPU buffers before the release instead of interrupting
  // the first visible grains for context creation and shader compilation.
  geometry.setDrawRange(0, 0)
  gl?.render(scene, camera)
  function draw(c: CanvasRenderingContext2D, range: PourFrame, field: Float32Array, material: Material) {
    const count = update(range, field)
    if (!count) return
    const look = mineral[material]
    if (!gl || context.isContextLost()) {
      // Keep the falling stream in browsers without a WebGL context.
      c.save()
      c.globalAlpha = 0.72
      c.fillStyle = `rgb(${pigment[material].join(',')})`
      for (let i = 0; i < count * 7; i += 21) c.fillRect(particles[i], particles[i + 1], 1.8, 1.8)
      c.restore()
      return
    }
    tint.value.fromArray(look.facet)
    base.value.fromArray(look.bed).multiplyScalar(1 / 255)
    sparkle.value = look.sparkle
    geometry.setDrawRange(0, count)
    data.addUpdateRange(0, count * 7)
    data.needsUpdate = true
    gl.render(scene, camera)
    c.drawImage(canvas, 0, 0)
  }
  // Draw the shadows on the glass and leave the grains to the caller's
  // scene. Returns the points while any grains are in the air.
  function cast(c: CanvasRenderingContext2D, range: PourFrame, field: Float32Array, material: Material) {
    const count = update(range, field)
    airborne.visible = count > 0
    if (!count) return
    const look = mineral[material]
    tint.value.fromArray(look.facet)
    base.value.fromArray(look.bed).multiplyScalar(1 / 255)
    sparkle.value = look.sparkle
    geometry.setDrawRange(0, count)
    data.addUpdateRange(0, count * 7)
    data.needsUpdate = true
    if (gl && !context!.isContextLost()) {
      flat.visible = false
      gl.render(scene, camera)
      flat.visible = true
      c.drawImage(canvas, 0, 0)
      // The first renderer consumed the range. Offer it to the next one
      // as well, instead of uploading every grain of the pour.
      data.addUpdateRange(0, count * 7)
    }
    return airborne
  }
  function dispose() {
    airborne.removeFromParent()
    airborne.material.dispose()
    geometry.dispose()
    shadows.dispose()
    grains.dispose()
    gl?.dispose()
    if (context && !context.isContextLost()) gl?.forceContextLoss()
  }
  return { draw, cast, dispose }
}

import type { Backlight } from './backlight.ts'
import { evenLight, type GlowField } from './localLight.ts'
import {
  Camera,
  DataTexture,
  FloatType,
  GLSL3,
  IntType,
  Mesh,
  PlaneGeometry,
  RedFormat,
  RedIntegerFormat,
  Scene,
  ShaderMaterial,
  Vector3,
  Vector4,
  WebGLRenderer,
} from 'three'
import type { Material } from '../tools/film.ts'
import { layerOrder, mineral } from './mineral.ts'
import { cell } from './pour.ts'

// The planar solver also runs on browsers that have WebGL 2 but no
// WebGPU. During the pour a single moving front can span the whole tray.
// Evaluate the same transmission and bank lighting as sand.ts in parallel.
const fragmentShader = /* glsl */ `
precision highp isampler2D;
uniform isampler2D mass, layers[${layerOrder.length}];
uniform bool mixed, enabledLayers[${layerOrder.length}];
uniform vec3 beds[${layerOrder.length}], facets[${layerOrder.length}], depths[${layerOrder.length}];
uniform float glints[${layerOrder.length}];
uniform sampler2D relief, grain, lamp;
uniform vec3 base, facet, extinction, backlight;
uniform float sparkle;
// Local light: the panel's level, three pools and Mica's lamp, each pool
// as x, y, sigma and gain in glass pixels.
uniform float level;
uniform vec4 pools[3], worklamp;
out vec4 color;

float pool(vec2 p, vec4 q) {
  vec2 d = p - q.xy;
  return q.w * exp(-dot(d, d) / (2. * q.z * q.z));
}

float loadAt(ivec2 p) {
  return float(texelFetch(mass, p, 0).r);
}

float bank(ivec2 p) {
  vec2 last = vec2(textureSize(relief, 0) - 1);
  vec2 q = clamp((vec2(p) + .5) / ${cell}. - .5, vec2(0.), last);
  ivec2 a = ivec2(min(q, last - 1.));
  vec2 f = q - vec2(a);
  float left = mix(texelFetch(relief,a,0).r, texelFetch(relief,a+ivec2(0,1),0).r, f.y);
  float right = mix(texelFetch(relief,a+ivec2(1,0),0).r, texelFetch(relief,a+ivec2(1,1),0).r, f.y);
  return mix(left, right, f.x);
}

float density(isampler2D layer, ivec2 p, ivec2 lo, ivec2 hi, ivec2 dx, ivec2 dy) {
  float near = float(texelFetch(layer,ivec2(lo.x,p.y),0).r + texelFetch(layer,ivec2(hi.x,p.y),0).r +
    texelFetch(layer,ivec2(p.x,lo.y),0).r + texelFetch(layer,ivec2(p.x,hi.y),0).r);
  float corners = float(texelFetch(layer,lo,0).r + texelFetch(layer,hi,0).r +
    texelFetch(layer,ivec2(hi.x,lo.y),0).r + texelFetch(layer,ivec2(lo.x,hi.y),0).r);
  float farMass = float(texelFetch(layer,p-dx,0).r + texelFetch(layer,p-dy,0).r +
    texelFetch(layer,p+dx,0).r + texelFetch(layer,p+dy,0).r);
  return .246 * float(texelFetch(layer,p,0).r) + .086 * near + .059 * corners + .0435 * farMass;
}

void main() {
  ivec2 last = textureSize(mass, 0) - 1;
  ivec2 p = ivec2(gl_FragCoord.xy);
  p.y = last.y - p.y;
  ivec2 lo = max(p - 1, ivec2(0)), hi = min(p + 1, last);
  float m = loadAt(p);
  float near = loadAt(ivec2(lo.x,p.y)) + loadAt(ivec2(hi.x,p.y)) + loadAt(ivec2(p.x,lo.y)) + loadAt(ivec2(p.x,hi.y));
  float corners = loadAt(lo) + loadAt(hi) + loadAt(ivec2(hi.x,lo.y)) + loadAt(ivec2(lo.x,hi.y));
  ivec2 dx = ivec2(min(p.x,last.x-p.x) < 3 ? 0 : 3, 0);
  ivec2 dy = ivec2(0, min(p.y,last.y-p.y) < 3 ? 0 : 3);
  float a = loadAt(p - dx) + loadAt(p - dy), b = loadAt(p + dx) + loadAt(p + dy);
  float d = .246 * m + .086 * near + .059 * corners + .0435 * (a + b);
  float slope = (b - a) / (540. + a + b);
  float fleck = (m - near * .25) / (330. + m);
  float diffuse = min(1., d / 440.);
  float highlight = max(0., slope * .48 + fleck * .9);
  float ridge = bank(p);
  vec3 bedColor = base, reflection = facet, depth = extinction;
  float shine = sparkle;
  if (mixed && d > 0.) {
    ${layerOrder.map((_, i) => `if (enabledLayers[${i}]) {
      float w = density(layers[${i}],p,lo,hi,dx,dy) / d;
      bedColor += w * (beds[${i}] - base);
      reflection += w * (facets[${i}] - facet);
      depth += w * (depths[${i}] - extinction);
      shine += w * (glints[${i}] - sparkle);
    }`).join('\n')}
  }
  float glint = shine * 113. * highlight * highlight * highlight;
  float reflected = diffuse * (12. + ridge + 17. * slope + 15. * fleck + glint);
  float light = texelFetch(lamp,p,0).r * (1. - .13 * max(0.,-slope) + min(0.,ridge) * .004);
  vec2 at = vec2(p) + .5;
  vec3 sand = mix(vec3(24.,12.,7.), bedColor, diffuse) + (texelFetch(grain,p,0).r + reflected) * reflection
    + vec3(133., 101., 64.) * pool(at, worklamp) * diffuse;
  vec3 through = exp(-min(vec3(8191.), floor(d * depth)) / 256.);
  vec3 normal = (sand + backlight * light * through) / 255.;
  float panel = clamp(level * (1. + pool(at, pools[0]) + pool(at, pools[1]) + pool(at, pools[2])), .6, 1.35);
  vec3 lit = (sand + backlight * light * through * panel) / 255.;
  vec3 room = max(vec3(.001), 1. - normal);
  color = vec4(min(lit, normal) + room * (1. - exp(-max(lit - normal, vec3(0.)) / room)), 1.);
}
`

export function planarLight(
  ctx: CanvasRenderingContext2D,
  coverage: Int32Array,
  banks: Float32Array,
  noise: Float32Array,
  back: Float32Array,
) {
  const { width, height } = ctx.canvas
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('webgl2', { alpha: false })
  if (!context) return
  const renderer = new WebGLRenderer({ canvas, context, alpha: false })
  renderer.setSize(width, height, false)
  renderer.debug.onShaderError = () => {
    throw Error('WebGL could not light the planar bed')
  }
  const mass = new DataTexture(coverage, width, height, RedIntegerFormat, IntType)
  const relief = new DataTexture(banks, width / cell, height / cell, RedFormat, FloatType)
  const grain = new DataTexture(noise, width, height, RedFormat, FloatType)
  const lamp = new DataTexture(back, width, height, RedFormat, FloatType)
  grain.needsUpdate = lamp.needsUpdate = true
  const looks = layerOrder.map(kind => mineral[kind])
  const uniforms = {
    mixed: { value: false },
    layers: { value: layerOrder.map(() => mass) },
    enabledLayers: { value: layerOrder.map(() => false) },
    beds: { value: looks.map(m => new Vector3(...m.bed)) },
    facets: { value: looks.map(m => new Vector3(...m.facet)) },
    depths: { value: looks.map(m => new Vector3(...m.extinction)) },
    glints: { value: looks.map(m => m.sparkle) },
    mass: { value: mass },
    relief: { value: relief },
    grain: { value: grain },
    lamp: { value: lamp },
    backlight: { value: new Vector3() },
    base: { value: new Vector3() },
    facet: { value: new Vector3() },
    extinction: { value: new Vector3() },
    sparkle: { value: 1 },
    level: { value: 1 },
    pools: { value: [new Vector4(0, 0, 1, 0), new Vector4(0, 0, 1, 0), new Vector4(0, 0, 1, 0)] },
    worklamp: { value: new Vector4(0, 0, 1, 0) },
  }
  const material = new ShaderMaterial({
    uniforms,
    glslVersion: GLSL3,
    fragmentShader,
    vertexShader: 'void main() { gl_Position = vec4(position, 1.); }',
    depthTest: false,
    depthWrite: false,
  })
  const geometry = new PlaneGeometry(2, 2)
  const mesh = new Mesh(geometry, material)
  mesh.frustumCulled = false
  const scene = new Scene()
  const camera = new Camera()
  scene.add(mesh)
  function draw(sand: Material, backlight: Backlight, channels: Int32Array[], glow: GlowField = evenLight) {
    if (context!.isContextLost()) return false
    uniforms.mixed.value = !!channels.length
    channels.forEach((data, i) => {
      if (!uniforms.enabledLayers.value[i]) {
        uniforms.layers.value[i] = new DataTexture(data, width, height, RedIntegerFormat, IntType)
        uniforms.enabledLayers.value[i] = true
      }
      uniforms.layers.value[i].needsUpdate = true
    })
    const look = mineral[sand]
    uniforms.backlight.value.fromArray(backlight)
    uniforms.base.value.fromArray(look.bed)
    uniforms.facet.value.fromArray(look.facet)
    uniforms.extinction.value.fromArray(look.extinction)
    uniforms.sparkle.value = look.sparkle
    uniforms.level.value = glow.level
    glow.pools.forEach((q, i) => uniforms.pools.value[i].fromArray(q))
    uniforms.worklamp.value.fromArray(glow.lamp)
    mass.needsUpdate = relief.needsUpdate = true
    renderer.render(scene, camera)
    ctx.drawImage(canvas, 0, 0)
    return true
  }
  function dispose() {
    for (const texture of new Set([mass, relief, grain, lamp, ...uniforms.layers.value])) texture.dispose()
    material.dispose()
    geometry.dispose()
    renderer.dispose()
    if (!context!.isContextLost()) renderer.forceContextLoss()
  }
  return { draw, dispose }
}

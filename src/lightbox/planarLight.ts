import type { Backlight } from './backlight.ts'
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
  WebGLRenderer,
} from 'three'
import type { Material } from './film.ts'
import { mineral } from './mineral.ts'
import { cell } from './pour.ts'

// The planar solver also runs on browsers that have WebGL 2 but no
// WebGPU. During the pour a single moving front can span the whole tray.
// Evaluate the same transmission and bank lighting as sand.ts in parallel.
const fragmentShader = /* glsl */ `
precision highp isampler2D;
uniform isampler2D mass;
uniform sampler2D relief, grain, lamp;
uniform vec3 base, facet, extinction, backlight;
uniform float sparkle;
out vec4 color;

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
  float glint = sparkle * 113. * highlight * highlight * highlight;
  float reflected = diffuse * (12. + ridge + 17. * slope + 15. * fleck + glint);
  float light = texelFetch(lamp,p,0).r * (1. - .13 * max(0.,-slope) + min(0.,ridge) * .004);
  vec3 sand = mix(vec3(24.,12.,7.), base, diffuse) + (texelFetch(grain,p,0).r + reflected) * facet;
  vec3 through = exp(-min(vec3(8191.), floor(d * extinction)) / 256.);
  color = vec4((sand + backlight * light * through) / 255., 1.);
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
  const uniforms = {
    mass: { value: mass },
    relief: { value: relief },
    grain: { value: grain },
    lamp: { value: lamp },
    backlight: { value: new Vector3() },
    base: { value: new Vector3() },
    facet: { value: new Vector3() },
    extinction: { value: new Vector3() },
    sparkle: { value: 1 },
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
  function draw(sand: Material, backlight: Backlight) {
    if (context!.isContextLost()) return false
    const look = mineral[sand]
    uniforms.backlight.value.fromArray(backlight)
    uniforms.base.value.fromArray(look.bed)
    uniforms.facet.value.fromArray(look.facet)
    uniforms.extinction.value.fromArray(look.extinction)
    uniforms.sparkle.value = look.sparkle
    mass.needsUpdate = relief.needsUpdate = true
    renderer.render(scene, camera)
    ctx.drawImage(canvas, 0, 0)
    return true
  }
  function dispose() {
    for (const texture of [mass, relief, grain, lamp]) texture.dispose()
    material.dispose()
    geometry.dispose()
    renderer.dispose()
    if (!context!.isContextLost()) renderer.forceContextLoss()
  }
  return { draw, dispose }
}

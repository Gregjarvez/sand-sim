import type { Grade } from './stage/scenery.ts'
import {
  type Camera,
  DepthTexture,
  FramebufferTexture,
  HalfFloatType,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three'

// Pixel sizes are set for a 1920 pixel long side. A larger picture spreads
// the same discs and film grain over more pixels, with more taps to keep
// the discs smooth.
function shader(scale: number) {
  const reach = Math.max(8, Math.round(24 * scale))
  const taps = Math.max(32, Math.round(56 * Math.sqrt(scale)))
  const grain = (1.5 * scale).toFixed(3)
  return fragmentShader(reach, taps, grain)
}
const fragmentShader = (reach: number, taps: number, grain: string) => `
uniform sampler2D frame, depth, glow;
uniform vec2 size;
uniform float near, far, focus, blur, seed, bloom, saturation;
uniform vec3 lift, gain, gamma;
varying vec2 st;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float distanceAt(vec2 p) {
  float z = texture2D(depth, p).r * 2. - 1.;
  return 2. * near * far / (far + near - z * (far - near));
}
// Radius of the disc that a point at this distance spreads into, in pixels.
float confusion(float d) {
  return min(${reach}., blur * abs(d - focus) / d);
}
void main() {
  vec3 colour = texture2D(frame, st).rgb;
  if (blur > 0.) {
    float d0 = distanceAt(st);
    float c0 = confusion(d0);
    // Every neighbour whose disc reaches this pixel adds its share. Sharp
    // sand keeps its edge, and anything nearer the lens spills softly over it.
    float weight = 1. / max(1., 3.14159 * c0 * c0);
    colour *= weight;
    float turn = 6.2832 * hash(gl_FragCoord.xy);
    for (int i = 0; i < ${taps}; i++) {
      // Equal radial steps put more samples near the focal plane, where
      // a disc can be only a pixel wide. Weight by the annulus area.
      float r = ${reach}. * (float(i) + .5) / ${taps}.;
      float a = float(i) * 2.39996 + turn;
      vec2 p = st + r * vec2(cos(a), sin(a)) / size;
      float d = distanceAt(p);
      float c = confusion(d);
      // A blurred background stays behind whatever is sharp in front of it.
      if (d > d0) c = min(c, c0);
      float w = smoothstep(r - .32, r + .32, c) * r * ${((2 * reach) / taps).toFixed(3)} / max(.32, c * c);
      colour += texture2D(frame, p).rgb * w;
      weight += w;
    }
    colour /= weight;
  }
  // Bright glass, flame and brass spill into the lens. Each level of the
  // glow's mip chain is a wider, fainter halo.
  vec3 halo = textureLod(glow, st, 1.).rgb * .3 + textureLod(glow, st, 2.).rgb * .26
    + textureLod(glow, st, 3.).rgb * .2 + textureLod(glow, st, 4.).rgb * .14 + textureLod(glow, st, 5.).rgb * .1;
  // Screen the halo into the remaining headroom of each display channel.
  // A bright reflection keeps its colour even against the lit glass.
  colour += (1. - colour) * halo * bloom;
  // The grade of each room, in display colours.
  colour = pow(max(vec3(0.), colour * gain + lift * (1. - colour)), gamma);
  float luma = dot(colour, vec3(.2126, .7152, .0722));
  colour = max(vec3(0.), mix(vec3(luma), colour, saturation));
  // Grain is coarser than a pixel and shows most in the shadows.
  float lum = dot(colour, vec3(.3, .6, .1));
  vec2 cell = floor(gl_FragCoord.xy / ${grain});
  colour += (hash(cell + seed) + hash(cell.yx + 1.7 * seed) - 1.) * .026 * (1. - .7 * lum);
  gl_FragColor = vec4(colour, 1.);
}`

// The lens: a second look at the finished frame, already in display
// colours. It focuses at one distance, lets the rest spread into discs in
// proportion to the aperture, and adds the grain of the film.
export function lens(renderer: WebGLRenderer, width: number, height: number) {
  const frame = new FramebufferTexture(width, height)
  frame.minFilter = frame.magFilter = LinearFilter
  const range = new WebGLRenderTarget(width, height, { depthTexture: new DepthTexture(width, height) })
  // The brightest parts of the frame at a quarter size, with mipmaps for
  // the widening halo.
  const glowTarget = new WebGLRenderTarget(width / 4, height / 4, {
    type: HalfFloatType,
    generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    depthBuffer: false,
  })
  const pass = { frame: { value: frame }, threshold: { value: 1 }, texel: { value: new Vector2(1 / width, 1 / height) } }
  const bright = new Mesh(
    new PlaneGeometry(2, 2),
    new ShaderMaterial({
      uniforms: pass,
      vertexShader: 'varying vec2 st; void main() { st = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D frame; uniform float threshold; uniform vec2 texel; varying vec2 st;
void main() {
  vec3 c = vec3(0.);
  for (int i = 0; i < 4; i++) c += texture2D(frame, st + texel * vec2(i % 2 == 0 ? -1. : 1., i < 2 ? -1. : 1.)).rgb;
  c *= .25;
  float peak = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * smoothstep(threshold, threshold + .25, peak), 1.);
}`,
      depthTest: false,
      depthWrite: false,
    }),
  )
  bright.frustumCulled = false
  const uniforms = {
    frame: { value: frame },
    depth: { value: range.depthTexture },
    size: { value: new Vector2(width, height) },
    near: { value: 1 },
    far: { value: 2 },
    focus: { value: 1 },
    blur: { value: 0 },
    seed: { value: 0 },
    glow: { value: glowTarget.texture },
    bloom: { value: 0 },
    saturation: { value: 1 },
    lift: { value: new Vector3() },
    gain: { value: new Vector3(1, 1, 1) },
    gamma: { value: new Vector3(1, 1, 1) },
  }
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 st; void main() { st = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: shader(Math.max(width, height) / 1920),
    depthTest: false,
    depthWrite: false,
  })
  const quad = new Mesh(new PlaneGeometry(2, 2), material)
  quad.frustumCulled = false
  const still = new OrthographicCamera()

  // Call with the frame just drawn to the canvas. Distances are in the
  // scene's units, and blur is the disc radius in pixels of a point at
  // infinity. Zero keeps everything sharp.
  function develop(
    scene: Scene,
    camera: Camera & { near: number; far: number },
    focus: number,
    blur: number,
    seconds: number,
    look?: { grade: Grade; bloom: { threshold: number; strength: number } },
  ) {
    renderer.copyFramebufferToTexture(frame)
    uniforms.bloom.value = look?.bloom.strength ?? 0
    if (look) {
      uniforms.lift.value.fromArray(look.grade.lift)
      uniforms.gain.value.fromArray(look.grade.gain)
      uniforms.gamma.value.fromArray(look.grade.gamma)
      uniforms.saturation.value = look.grade.saturation
      pass.threshold.value = look.bloom.threshold
      renderer.setRenderTarget(glowTarget)
      renderer.render(bright, still)
      renderer.setRenderTarget(null)
    } else {
      uniforms.lift.value.set(0, 0, 0)
      uniforms.gain.value.set(1, 1, 1)
      uniforms.gamma.value.set(1, 1, 1)
      uniforms.saturation.value = 1
    }
    if (blur > 0) {
      renderer.setRenderTarget(range)
      renderer.render(scene, camera)
      renderer.setRenderTarget(null)
    }
    uniforms.near.value = camera.near
    uniforms.far.value = camera.far
    uniforms.focus.value = focus
    uniforms.blur.value = blur
    // A new pattern for each sixtieth of a second, the same in every replay.
    uniforms.seed.value = (Math.round(seconds * 60) % 4096) * 0.618
    renderer.render(quad, still)
  }
  function dispose() {
    frame.dispose()
    range.dispose()
    glowTarget.dispose()
    bright.geometry.dispose()
    bright.material.dispose()
    material.dispose()
    quad.geometry.dispose()
  }
  return { develop, dispose }
}

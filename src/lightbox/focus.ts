import {
  type Camera,
  DepthTexture,
  FramebufferTexture,
  LinearFilter,
  Mesh,
  OrthographicCamera,
  PlaneGeometry,
  type Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type WebGLRenderer,
} from 'three'

const taps = 56
const reach = 24
const fragmentShader = `
uniform sampler2D frame, depth;
uniform vec2 size;
uniform float near, far, focus, blur, seed;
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
  // Grain is coarser than a pixel and shows most in the shadows.
  float lum = dot(colour, vec3(.3, .6, .1));
  vec2 cell = floor(gl_FragCoord.xy / 1.5);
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
  const uniforms = {
    frame: { value: frame },
    depth: { value: range.depthTexture },
    size: { value: new Vector2(width, height) },
    near: { value: 1 },
    far: { value: 2 },
    focus: { value: 1 },
    blur: { value: 0 },
    seed: { value: 0 },
  }
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: 'varying vec2 st; void main() { st = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader,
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
  ) {
    renderer.copyFramebufferToTexture(frame)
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
    material.dispose()
    quad.geometry.dispose()
  }
  return { develop, dispose }
}

import { hash, contacts } from './contacts.ts'

// Browser port of the Kare grain bed. Distances are in grain diameters, z points up.
export const radius = 208
export const layer = Math.floor(Math.PI * (radius - 0.5) ** 2)
export const layers = 4
export const count = layer * layers
export const wakeTicks = 10
export const fieldSize = radius * 2
const cell = 1.25 // slightly wider than the largest grain
export const gridSize = 2 * Math.ceil(radius / cell) + 4

export const common = /* wgsl */ `
const R = ${radius}.0;
const SIDE = ${fieldSize};
const COUNT = ${count}u;
const LAYER = ${layer}u;
const BED = ${(1+(layers-1)*.92).toFixed(2)};

struct Frame {
  viewport: vec2f,
  center: vec2f,
  light: vec2f,
  scale: f32,
  seed: u32,
  sand: vec3f,
  blend: f32,
  accent: vec3f,
  depth: f32,
  teeth: u32,
  ball: f32,
  coarseness: f32,
  pad: f32,
  // One swept capsule per tooth. xy is its previous centre, zw the current one.
  paths: array<vec4f, 7>,
  bounds: vec4f,
}
@group(0) @binding(0) var<uniform> frame: Frame;

${hash}
fn unit(k: u32, salt: u32) -> f32 {
  return f32(hashU(k ^ frame.seed ^ hashU(salt + 1u))) / 4294967296.0;
}
`

export const simulation = /* wgsl */ `
${common}
const GRID = ${gridSize};
const CELL = ${cell};
const WAKE = ${wakeTicks}.0;
const GRAVITY = 0.105;
const MAX_STEP = 0.35;

// xyz, signed radius. Its sign permanently records which half it started in.
@group(0) @binding(1) var<storage, read_write> pos: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> next: array<vec4f>;
// Position before prediction and remaining awake ticks.
@group(0) @binding(3) var<storage, read_write> old: array<vec4f>;
@group(0) @binding(4) var<storage, read_write> heads: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> links: array<u32>;

@compute @workgroup_size(128)
fn lay(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= COUNT) { return; }
  let r = 0.5 * (0.74 + 0.48 * unit(k, 1u));
  let level = k / LAYER;
  // Rotate equal-area disc layers independently to break up lattice lines.
  // A Fibonacci stride nearly completes an integer number of golden-angle
  // turns. Store those neighbours side by side so sleeping GPU lanes agree.
  let i = k % LAYER;
  let rows = LAYER / 377u;
  let spot = select(i, i / rows + (i % rows) * 377u, i < rows * 377u);
  let a = f32(spot) * 2.39996323 + unit(level, 5u) * 6.2831853;
  let rr = sqrt((f32(spot) + 0.5) / f32(LAYER)) * (R - 0.8);
  let jitter = vec3f(unit(k, 2u), unit(k, 3u), unit(k, 4u)) - 0.5;
  let xy = vec2f(cos(a), sin(a)) * rr + jitter.xy * 0.9;
  let x = vec3f(xy, r + f32(level) * 0.92 + jitter.z * 0.26);
  pos[k] = vec4f(x, select(r, -r, xy.x >= 0.0));
  old[k] = vec4f(x, 7.0);
}

fn bucket(x: vec2f) -> u32 {
  let c = vec2i(floor(x / CELL)) + GRID / 2;
  return u32(c.y * GRID + c.x);
}

@compute @workgroup_size(128)
fn clear(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < GRID * GRID) { atomicStore(&heads[id.x], COUNT); }
}

${contacts}
fn contain(x: vec3f, r: f32) -> vec3f {
  return vec3f(x.xy * min(1.0, (R - r) / max(length(x.xy), 1e-6)), max(x.z, r));
}

@compute @workgroup_size(128)
fn predict(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= COUNT) { return; }
  let p = pos[k];
  let o = old[k];
  // The hash grid only needs sleepers within reach of an awake grain.
  if (o.w == 0.0 && (any(p.xy < frame.bounds.xy) || any(p.xy > frame.bounds.zw))) { return; }
  let r = abs(p.w);
  var awake = max(0.0, o.w - 1.0);
  var x = p.xyz;
  var gap = 1e6;
  var away = vec2f(0.0);
  var sweep = vec2f(0.0);
  for (var i = 0u; i < frame.teeth; i++) {
    let path = frame.paths[i];
    let d = p.xy - closestOn(p.xy, path.xy, path.zw);
    let d2 = dot(d, d);
    if (d2 < gap) {
      gap = d2;
      away = d;
      sweep = path.zw - path.xy;
    }
  }
  let dist = sqrt(gap);
  let reach = frame.ball + r;
  if (frame.depth > 0.0 && dist < reach + 3.5) { awake = WAKE; }
  if (awake > 0.0) {
    var v = limit((x - o.xyz) * 0.68, 0.53);
    v.z = min(v.z, 0.15) - GRAVITY;
    x += v;

    // Project out of the rounded underside. The swept section pushes sideways
    // even when a tooth travels several diameters in a single simulation tick.
    if (frame.depth > 0.0 && dist < reach) {
      let bite = frame.depth * (BED - 0.25);
      let profile = dist / reach;
      let low = BED - bite + BED * profile * profile;
      let pen = x.z + r - low;
      if (pen > 0.0) {
        let side = away / max(dist, 1e-5);
        let shift = min(reach - dist, pen * (0.65 + profile));
        let carry = limit(vec3f(sweep, 0.0), 0.68).xy;
        x += vec3f(side * shift + carry * min(pen, 1.0), -0.30 * pen);
      }
    }
    x = contain(x, r);
    pos[k] = vec4f(x, p.w);
    old[k] = vec4f(p.xyz, awake);
  } else if (o.w > 0.0) {
    next[k] = p;
    old[k] = vec4f(x, 0.0);
  }
  // A linked list permits an arbitrary number of grains in a column at a bank.
  links[k] = atomicExchange(&heads[bucket(x.xy)], k);
}

@compute @workgroup_size(128)
fn solve(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= COUNT || old[k].w == 0.0) { return; }
  let p = pos[k];
  let x = p.xyz;
  let r = abs(p.w);
  let moved = x - old[k].xyz;
  let push = forces(x, r, moved);
  let stepBy = limit(1.55 * push.xyz / max(push.w, 1.0), MAX_STEP);
  next[k] = vec4f(contain(x + stepBy, r), p.w);
}
`

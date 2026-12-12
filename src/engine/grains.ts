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

fn hashU(v: u32) -> u32 {
  var h = v * 747796405u + 2891336453u;
  h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  return (h >> 22u) ^ h;
}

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

fn closestOn(p: vec2f, a: vec2f, b: vec2f) -> vec2f {
  let ab = b - a;
  let s = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  return a + ab * s;
}

fn limit(v: vec3f, speed: f32) -> vec3f {
  return v * min(1.0, speed / max(length(v), 1e-6));
}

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

// Static and kinetic Coulomb friction from the original grain solver.
fn stick(slip: vec3f, pen: f32) -> vec3f {
  let s = length(slip);
  if (s < 0.9 * pen) { return slip; }
  return slip * min(0.55 * pen / max(s, 1e-9), 1.0);
}

fn meet(j: u32, x: vec3f, r: f32, moved: vec3f) -> vec4f {
  let q = pos[j];
  let d = x - q.xyz;
  let reach = r + abs(q.w);
  let d2 = dot(d, d);
  if (d2 >= reach * reach || d2 < 1e-10) { return vec4f(0.0); }
  let dist = sqrt(d2);
  let nrm = d / dist;
  let pen = reach - dist;
  let other = old[j];
  let rel = moved - (q.xyz - other.xyz);
  let slip = rel - nrm * dot(rel, nrm);
  // Let the higher grain move further, so lower grains support a bank.
  let lighter = select(1.0, 1.0 / (1.0 + exp(5.0 * (q.z - x.z))), other.w > 0.0);
  return vec4f(lighter * (nrm * pen - stick(slip, pen)), 1.0);
}

@compute @workgroup_size(128)
fn solve(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= COUNT || old[k].w == 0.0) { return; }
  let p = pos[k];
  let x = p.xyz;
  let r = abs(p.w);
  let moved = x - old[k].xyz;
  let b = i32(bucket(x.xy));
  var push = vec4f(0.0);
  for (var dy = -1; dy <= 1; dy++) {
    for (var dx = -1; dx <= 1; dx++) {
      var j = atomicLoad(&heads[u32(b + dy * GRID + dx)]);
      while (j < COUNT) {
        // Quantize each contribution so atomic insertion order can't perturb a replay.
        push += round(meet(j, x, r, moved) * 16384.0);
        j = links[j];
      }
    }
  }
  push /= 16384.0;
  if (x.z <= r + 0.001) {
    push += vec4f(-stick(vec3f(moved.xy, 0.0), GRAVITY), 1.0);
  }
  let stepBy = limit(1.55 * push.xyz / max(push.w, 1.0), MAX_STEP);
  next[k] = vec4f(contain(x + stepBy, r), p.w);
}
`

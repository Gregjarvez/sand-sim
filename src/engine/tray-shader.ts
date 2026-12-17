import { bladeEdge, feltEdge, bristleDepth } from './blade.ts'
import { contacts, hash } from './contacts.ts'

// The rake and the tray share the same contact law. The tray additionally
// indexes sleeping grains between steps. Only bins under a recent sweep
// participate, even when a drawing has over a million grains.
export const cellSize = 1.25
export const wakeSteps = 20
export const iterations = 4
export const travelLimit = 0.72
export const correctionLimit = 0.33
const tile = 4
export const tileCount = (extent: number) => Math.ceil(extent / tile)
export const binCount = (extent: number) => Math.ceil(extent / cellSize) + 2

export function trayShader(width: number, height: number, count: number) {
  return /* wgsl */ `
const SIZE = vec2f(${width}.0, ${height}.0);
const GRID = ${binCount(width)};
const CELLS = ${binCount(width) * binCount(height)}u;
const COUNT = ${count}u;
const CELL = ${cellSize};
const WAKE = ${wakeSteps}.0;
const TRAVEL = ${travelLimit};
const CORRECTION = ${correctionLimit};
const GRAVITY = 0.115;
const TILE = ${tile}.0;
const COLS = ${tileCount(width)}u;
const ROWS = ${tileCount(height)}u;

struct Step {
  origin: vec2u,
  size: vec2u,
  a: vec2f,
  b: vec2f,
  ra: f32,
  rb: f32,
  pressure: f32,
  salt: u32,
  tool: u32, // 0 free fall, 1 finger, 2 palm, 3 blend
  angle: f32,
  momentum: f32, // negative for legacy circular contacts
  edge: u32,
}
@group(0) @binding(0) var<uniform> step: Step;
@group(0) @binding(1) var<storage, read_write> pos: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> next: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> old: array<vec4f>;
// Temporary neighbour lists, built from predicted 3D positions.
@group(0) @binding(4) var<storage, read_write> heads: array<atomic<u32>>;
@group(0) @binding(5) var<storage, read_write> links: array<u32>;
// The spatial index of the whole bed. Lists have no fixed capacity.
@group(0) @binding(6) var<storage, read_write> bins: array<atomic<u32>>;
@group(0) @binding(7) var<storage, read_write> chain: array<u32>;
struct Moving {
  count: atomic<u32>,
  volume: array<atomic<u32>, COLS * ROWS>,
  ids: array<u32>,
}
@group(0) @binding(8) var<storage, read_write> moving: Moving;

${hash}

fn unit(k: u32, salt: u32) -> f32 {
  return f32(hashU(k ^ salt)) / 4294967296.0;
}

fn bucket(x: vec2f) -> u32 {
  let ij = vec2u(x / CELL) + 1u;
  return ij.y * GRID + ij.x;
}

fn contain(p: vec3f, r: f32) -> vec3f {
  return vec3f(clamp(p.xy, vec2f(r), SIZE - r), max(p.z, r));
}

${contacts}

// A coarse, conservative estimate of the free surface. Sum spherical
// volumes in fixed point at the end of the step, so all grains see the
// same relief during the next prediction, independent of GPU ordering.
fn tileAt(p: vec2f) -> u32 {
  let ij = vec2u(clamp(p / TILE, vec2f(0.0), vec2f(f32(COLS-1u), f32(ROWS-1u))));
  return ij.x + ij.y * COLS;
}
fn volume(r: f32) -> u32 {
  return u32(4.18879 * 256.0 * r * r * r + 0.5);
}
fn heightAt(p: vec2f) -> f32 {
  return f32(atomicLoad(&moving.volume[tileAt(p)])) / (256.0 * 0.59 * TILE * TILE);
}

// Kare's angle of repose. A bank steeper than the resting slope slides
// down its exposed face. Crowded columns also relieve pressure sideways.
fn slump(p: vec3f, r: f32) -> vec2f {
  let here = heightAt(p.xy);
  if (here < 2.0 || (here < 5.0 && p.z + 3.0 * r < here)) { return vec2f(0.0); }
  let e = vec2f(TILE, 0.0);
  let g = vec2f(heightAt(p.xy + e) - heightAt(p.xy - e),
                heightAt(p.xy + e.yx) - heightAt(p.xy - e.yx)) / (2.0 * TILE);
  let steep = length(g);
  if (steep < 0.76) { return vec2f(0.0); }
  return -g * (min(0.48, 0.38 * (steep - 0.76)) / steep);
}

@compute @workgroup_size(128)
fn clear(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= CELLS) { return; }
  if (id.x < COLS * ROWS) { atomicStore(&moving.volume[id.x], 0u); }
  atomicStore(&bins[id.x], COUNT);
  atomicStore(&heads[id.x], COUNT);
}

// On first pour, links holds packed 16-bit coordinates. A subsequent
// restore starts from a copy of the settled positions, including radii.
@compute @workgroup_size(128)
fn lay(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= COUNT) { return; }
  let xy = vec2f(f32(links[k] & 65535u), f32(links[k] >> 16u)) / 16.0 + 0.5;
  let r = 0.36 + unit(k, 491u) * 0.24;
  let x = contain(vec3f(xy, r + unit(k, 7421u) * 1.4), r);
  pos[k] = vec4f(x, r);
  atomicAdd(&moving.volume[tileAt(x.xy)], volume(r));
  old[k] = vec4f(x, WAKE);
  chain[k] = atomicExchange(&bins[bucket(x.xy)], k);
}

@compute @workgroup_size(128)
fn restore(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= COUNT) { return; }
  let p = pos[k];
  atomicAdd(&moving.volume[tileAt(p.xy)], volume(p.w));
  old[k] = vec4f(p.xyz, 0.0);
  chain[k] = atomicExchange(&bins[bucket(p.xy)], k);
}

// Where the tufts of a brush part, along the ferrule.
fn tuft(s: f32) -> f32 {
  let i = u32(i32(floor(s)) + 4096);
  return mix(unit(i, 12139u), unit(i + 1u, 12139u), smoothstep(0.0, 1.0, fract(s)));
}

// Project a moving grain out of a rounded contact patch. A light pass
// skims the top of the bed. A firm pad reaches the glass. The swept
// section keeps a quick fingertip from tunnelling through a thin line.
fn press(k: u32, x: vec3f, r: f32, path: vec2f, radius: f32) -> vec3f {
  let expressive = step.momentum >= 0.0;
  if (expressive && step.pressure <= 0.0) { return x; }
  let blade = expressive && step.tool == 2u;
  let thin = blade && (step.edge & 2u) != 0u;
  let scatter = select(1.0, 0.65 + 0.65 * step.momentum, expressive);
  var pad = radius;
  var centre = path;
  if (blade) {
    // rollBlade bounds the travel of both corners of the edge per solve.
    pad = step.rb * ${feltEdge(1)};
    if (thin) { pad = min(pad, ${bladeEdge(100)}.0); }
    let along = vec2f(cos(step.angle), sin(step.angle)) * (step.rb - pad);
    centre = closestOn(x.xy, step.b - along, step.b + along);
  }
  let travel = step.b - step.a;
  let speed = length(travel);
  let heading = travel / max(speed, 0.0001);
  let d = x.xy - centre;
  var gap = length(d);
  let reach = pad + r;
  var swept = 0.0;
  if (thin) {
    // A thin lip can clear more glass in one step than its own thickness.
    // It carries every grain that it passed over on its leading face.
    let axis = vec2f(cos(step.angle), sin(step.angle));
    let normal = travel - axis * dot(axis, travel);
    let stride = length(normal);
    if (stride > 0.0001 && abs(dot(x.xy - step.b, axis)) < step.rb - pad) {
      let behind = -dot(d, normal) / stride;
      if (behind > 0.0) {
        if (behind > stride) { return x; }
        swept = behind;
        gap = 0.0;
      }
    }
  }
  if (gap >= reach) { return x; }
  let t = gap / reach;
  let palm = step.tool == 2u;
  let noise = unit(k ^ step.salt, 2417u);
  if (step.tool == 3u) {
    // Friction from the underside of the hand drags loose surface grains.
    let loose = smoothstep(0.7, 2.2, x.z + r);
    // A large brush is an oval of separate tufts, as on the bare glass. It
    // is over each grain for a shorter way and so has to drag it harder.
    var fan = t;
    var firm = 1.0;
    if (pad > 8.0) {
      let axis = vec2f(cos(step.angle), sin(step.angle));
      let bristles = max(8.0, pad * ${bristleDepth(100) / 100});
      let at = x.xy - step.b;
      let s = dot(at, axis);
      fan = length(vec2f(s / (pad + r), dot(at, vec2f(-axis.y, axis.x)) / (bristles + r)));
      if (fan >= 1.0) { return x; }
      firm = min(2.0, pad / bristles) * (0.82 + 0.2 * tuft(s / 4.3) + 0.17 * tuft(s / 11.7 + 900.0));
    }
    let coupling = min(1.0, (1.0 - fan * fan) * (0.18 + 0.57 * loose) * firm);
    let slide = min(speed, pad * 0.42);
    let along = heading * (slide * (noise + 0.2));
    let shear = vec2f(-heading.y, heading.x) * (unit(k ^ step.salt, 51u) - 0.5);
    let drift = sqrt(slide * min(42.0, pad)) * shear;
    let load = select(1.0, step.pressure, expressive);
    return x + vec3f((along + drift * scatter) * coupling * load, 0.0);
  }
  let curve = select(t * t * t * t, t * t, palm);
  let skim = (1.0 - step.pressure) * (1.4 + 0.36 * (unit(k, 861u) - 0.5));
  // A fingertip leans towards the wrist. A palm rolls onto its outer
  // edge as it narrows, loading one side of a shading stroke more.
  let axis = vec2f(sin(step.angle), cos(step.angle));
  let lean = select(axis * 0.07, vec2f(axis.y, -axis.x) * (0.34 - 0.0015 * pad), palm);
  let profile = skim + curve * select(1.25, 1.45, palm) + dot(lean, d) / reach;
  let low = select(profile, skim + 0.7 * curve, blade);
  let penetration = x.z + r - low;
  if (penetration <= 0.0) { return x; }
  // The frame lifts a pad that overhangs it. Grains caught between skin
  // and rim can pass underneath instead of being trapped at the two
  // intersections of the circular pad and the wall.
  let edge = min(centre, SIZE - centre);
  let lip = min(x.xy, SIZE - x.xy);
  let overhang = max(vec2f(0.0), pad - edge);
  let under = smoothstep(0.025 * overhang, 0.33 * overhang + 0.01, lip);
  let trapped = max(overhang.x, overhang.y);
  let rim = min(lip.x, lip.y);
  let cushion = smoothstep(2.0, 8.0, heightAt(x.xy)) * (1.0 - smoothstep(trapped, trapped + 12.0, rim));
  let lift = smoothstep(0.0, clamp(pad * 0.33, 1.0, 16.0), -min(edge.x, edge.y));
  let grip = smoothstep(0.0, 0.65, penetration) * min(under.x, under.y) * (1.0 - cushion) * (1.0 - lift);
  var side = d / max(0.0001, length(d));
  let gather = blade && (step.edge & 1u) != 0u;
  if (blade) {
    let axis = vec2f(cos(step.angle), sin(step.angle));
    let normalTravel = travel - axis * dot(axis, travel);
    // The pitched edge keeps the bow on the leading side. At the
    // rounded corners grains remain free to run out to either side.
    let onFace = abs(dot(x.xy - step.b, axis)) < step.rb - pad;
    let bias = select(d + 0.75 * normalTravel, normalTravel, gather && onFace && length(normalTravel) > 0.0001);
    side = bias / max(0.0001, length(bias));
  }
  // Tangential slip and a bow of grains travelling with the leading edge.
  let lead = max(0.0, dot(side, heading)) * smoothstep(0.0, 5.0, speed);
  let tangent = vec2f(-side.y, side.x);
  let slip = (unit(k, 8723u) - 0.5) * (0.5 + 0.52 * lead);
  let normal = side + tangent * slip - heading * (0.25 * lead);
  let out = normal / max(length(normal), 0.0001);
  let depth = reach - gap + swept;
  // The cross-section of material displaced into each bank grows with
  // the width of the cut. At a fixed angle of repose its width and
  // height both grow with the square root of that cross-section.
  let cut = select(pad, step.rb * 0.28, blade);
  let bank = sqrt(cut) * min(1.0, sqrt(depth * 0.45));
  let push = (depth + 2.7 * bank * noise * noise * scatter) * grip;
  let rise = min(8.0, bank * (1.0 - noise) * scatter) * unit(k, 183u);
  // Reflect excess pad displacement at the frame. Simply clamping the
  // projection would pin an entire palmful to a single column of glass.
  let span = SIZE - 2.0 * r;
  let shear = (unit(k ^ step.salt, 4363u) - 0.5) * select(1.0, 0.2, gather);
  let xy = x.xy + out * push + tangent * shear * bank * 3.4 * grip;
  let reflected = r + span - abs(abs(xy - r) - span);
  // As in Kare's levelling board, let grains rolling off a crowded
  // crest fall into the lower hollows alongside it.
  var landing = reflected;
  var level = heightAt(landing);
  if (level > 3.0) {
    let seed = hashU(k ^ step.salt);
    for (var i = 0u; i < 3u; i++) {
      let dx = bank * 2.0 * unit(seed, 4u + i);
      let dy = bank * 3.5 * (unit(seed, 7u + i) - 0.5);
      let pt = reflected + (side * dx + tangent * dy) * grip;
      if (any(pt < vec2f(r)) || any(pt > SIZE - r)) { continue; }
      let h = heightAt(pt);
      if (h + 1.5 < level) {
        landing = pt;
        level = h;
      }
    }
  }
  return vec3f(landing, max(x.z, r + max(rise, min(level, 11.0) * noise) * grip));
}

fn predictOne(k: u32) {
  let p = pos[k];
  let o = old[k];
  let r = p.w;
  let path = closestOn(p.xy, step.a, step.b);
  let pad = mix(step.ra, step.rb, length(path - step.a) / max(length(step.b - step.a), 0.0001));
  let near = step.tool != 0u && distance(p.xy, path) < pad + 5.0 + 1.8 * sqrt(pad);
  let life = select(o.w, WAKE, near);
  var x = p.xyz;
  if (life > 0.0) {
    var v = limit((p.xyz - o.xyz) * 0.81, TRAVEL);
    v.z = min(v.z, 0.16) - GRAVITY;
    v = limit(v + vec3f(slump(p.xyz, r), 0.0), TRAVEL);
    x += v;
    if (near) { x = press(k, x, r, path, pad); }
    x = contain(x, r);
    // Preserve list ownership even if an unusually large pad spans the
    // whole tray. Every predicted grain must reach settle in this dispatch.
    let lo = (vec2f(step.origin) - 1.0) * CELL;
    let hi = (vec2f(step.origin + step.size) - 1.0) * CELL;
    x = vec3f(clamp(x.xy, lo + 0.01, hi - 0.01), x.z);
    pos[k] = vec4f(x, r);
    old[k] = vec4f(p.xyz, life);
  } else {
    // Both Jacobi buffers must contain identical sleeping neighbours.
    next[k] = p;
  }
  links[k] = atomicExchange(&heads[bucket(x.xy)], k);
}

fn cell(id: vec2u) -> u32 {
  let ij = step.origin + id;
  return ij.y * GRID + ij.x;
}

// Compact the awake grains as in Kare. One entry per grain, so a deep
// pile at the glass edge doesn't serialize all its contact tests.
var<workgroup> listed: atomic<u32>;
var<workgroup> start: u32;

@compute @workgroup_size(8, 8)
fn predict(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) lane: u32) {
  var first = COUNT;
  if (all(id.xy < step.size)) {
    first = atomicExchange(&bins[cell(id.xy)], COUNT);
  }
  var n = 0u;
  var k = first;
  while (k < COUNT) {
    predictOne(k);
    if (old[k].w > 0.0) { n++; }
    k = chain[k];
  }
  var offset = 0u;
  if (n > 0u) { offset = atomicAdd(&listed, n); }
  workgroupBarrier();
  if (lane == 0u) { start = atomicAdd(&moving.count, atomicLoad(&listed)); }
  workgroupBarrier();
  k = first;
  while (k < COUNT) {
    if (old[k].w > 0.0) {
      moving.ids[start + offset] = k;
      offset++;
    }
    k = chain[k];
  }
}

@compute @workgroup_size(128)
fn solve(@builtin(global_invocation_id) id: vec3u, @builtin(num_workgroups) groups: vec3u) {
  let n = atomicLoad(&moving.count);
  for (var i = id.x; i < n; i += groups.x * 128u) {
    let k = moving.ids[i];
    let o = old[k];
    let p = pos[k];
    let f = forces(p.xyz, p.w, p.xyz - o.xyz);
    let correction = limit(1.55 * f.xyz / max(f.w, 1.0), CORRECTION);
    next[k] = vec4f(contain(p.xyz + correction, p.w), p.w);
  }
}

@compute @workgroup_size(8, 8)
fn settle(@builtin(global_invocation_id) id: vec3u) {
  if (any(id.xy >= step.size)) { return; }
  if (all(id.xy == vec2u(0))) { atomicStore(&moving.count, 0u); }
  var k = atomicExchange(&heads[cell(id.xy)], COUNT);
  while (k < COUNT) {
    let x = pos[k].xyz;
    let o = old[k];
    if (o.w > 0.0) {
      let a = tileAt(o.xy);
      let b = tileAt(x.xy);
      if (a != b) {
        let size = volume(pos[k].w);
        atomicSub(&moving.volume[a], size);
        atomicAdd(&moving.volume[b], size);
      }
      let motion = x - o.xyz;
      // Do not turn a correction from a fast tool into a ballistic launch.
      let v = limit(motion, 0.84);
      let sleep = o.w <= 1.0 || length(motion) < 0.006;
      old[k] = select(vec4f(x - v, o.w - 1.0), vec4f(x, 0.0), sleep);
    }
    chain[k] = atomicExchange(&bins[bucket(x.xy)], k);
    k = links[k];
  }
}
`
}

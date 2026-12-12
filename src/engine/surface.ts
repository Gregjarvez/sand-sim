import { common } from './grains.ts'

// Splat upper hemispheres, then smooth the envelope separately from the crystal
// normals. The large-scale shadow of a bank should span several grains.
export const heightField = /* wgsl */ `
${common}
@group(0) @binding(1) var<storage, read> grains: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> tops: array<atomic<u32>>;
@group(0) @binding(3) var field: texture_storage_2d<rgba16float, write>;

@compute @workgroup_size(128)
fn splat(@builtin(global_invocation_id) id: vec3u) {
  if (id.x >= COUNT) { return; }
  let p = grains[id.x];
  let c = p.xy + R - 0.5;
  let r = abs(p.w);
  let reach = r + 0.52;
  for (var y = i32(ceil(c.y - reach)); y <= i32(floor(c.y + reach)); y++) {
    for (var x = i32(ceil(c.x - reach)); x <= i32(floor(c.x + reach)); x++) {
      let d = vec2f(f32(x), f32(y)) - c;
      let d2 = dot(d, d);
      if (d2 < reach * reach && x >= 0 && x < SIDE && y >= 0 && y < SIDE) {
        let h = p.z + sqrt(max(r * r - d2, 0.0));
        atomicMax(&tops[y * SIDE + x], u32(h * 1024.0));
      }
    }
  }
}

@compute @workgroup_size(8,8)
fn filterField(@builtin(global_invocation_id) id: vec3u) {
  let c = vec2i(id.xy);
  if (any(c >= vec2i(SIDE))) { return; }
  var sum = 0.0;
  var weight = 0.0;
  for (var y = -2; y <= 2; y++) {
    for (var x = -2; x <= 2; x++) {
      let q = clamp(c + vec2i(x,y), vec2i(0), vec2i(SIDE - 1));
      let w = f32((3-abs(x)) * (3-abs(y)));
      sum += w * f32(atomicLoad(&tops[q.y * SIDE + q.x]));
      weight += w;
    }
  }
  textureStore(field, c, vec4f(sum / (1024.0 * weight), 0.0, 0.0, 1.0));
}
`

// Kare's instanced triangle per particle. The three interlocking crystals share
// its mass and trajectory, but each has a different facet and a chipped outline.
export const crystals = /* wgsl */ `
${common}
@group(0) @binding(1) var<storage, read> grains: array<vec4f>;
@group(0) @binding(2) var field: texture_2d<f32>;

struct Corner {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) grain: vec4f,
  @location(2) @interpolate(flat) color: vec3f,
}

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) k: u32) -> Corner {
  let p = grains[k];
  let r = abs(p.w);
  var out: Corner;
  let h = textureLoad(field, vec2i(p.xy + R), 0).x;
  if (p.z + r < h - 0.94) {
    out.position = vec4f(2.0, 2.0, 0.0, 1.0);
    return out;
  }
  let a = 6.2831853 * unit(k, 10u);
  let turn = vec2f(cos(a), sin(a));
  let stretch = 1.0 + 0.16 * unit(k, 11u);
  let uv = array(vec2f(-1.732,-1.0), vec2f(1.732,-1.0), vec2f(0.0,2.0))[vi];
  let local = (turn * uv.x * stretch + vec2f(-turn.y,turn.x) * uv.y / stretch) * (1.31 * r);
  let clip = (p.xy + local - frame.center) * frame.scale / frame.viewport;
  out.position = vec4f(clip * vec2f(2.0,-2.0), clamp(1.0 - (p.z + 0.5 * r) / 32.0, 0.0, 1.0), 1.0);
  out.uv = uv;
  out.grain = vec4f(turn, unit(k, 13u), unit(k, 14u));
  let tint = 0.90 + 0.20 * unit(k, 15u);
  out.color = mix(frame.sand, frame.accent, select(0.0, frame.blend, p.w < 0.0)) * tint;
  return out;
}

fn subCrystal(q: vec2f, center: vec2f, r: f32, ang: f32) -> vec3f {
  let d = (q - center) / r;
  let chip = max(0.76 * (abs(d.x) + abs(d.y)), 0.94 * (0.6 * d.x + 0.8 * d.y));
  let dist = mix(length(d), chip, ang);
  return vec3f(d, sqrt(max(1.0 - dist * dist, 0.0)));
}

@fragment
fn fs(c: Corner) -> @location(0) vec4f {
  if (dot(c.uv,c.uv) > 1.16) { discard; }
  let seed = fract(c.grain.z * vec3f(7.13,19.37,41.71));
  let g0 = subCrystal(c.uv, vec2f(-0.34,-0.22) + 0.14 * seed.xy, 0.56 + 0.06 * seed.z, 0.36);
  let g1 = subCrystal(c.uv, vec2f(0.34,-0.16) + vec2f(-0.12,0.18) * seed.yz, 0.52 + 0.06 * seed.x, 0.42);
  let g2 = subCrystal(c.uv, vec2f(-0.08,0.36) + vec2f(0.2,-0.1) * seed.zx, 0.50 + 0.07 * seed.y, 0.38);
  var best = select(g0, g1, g1.z > g0.z);
  best = select(best, g2, g2.z > best.z);
  if (best.z <= 0.0) { discard; }
  let turn = c.grain.xy;
  let n = turn * best.x + vec2f(-turn.y, turn.x) * best.y;
  let direct = dot(n, frame.light);
  let tone = 0.80 + 0.26 * best.z + 0.145 * direct;
  let glint = smoothstep(0.91,1.0,c.grain.w) * pow(max(0.0, 0.6 * direct + 0.8 * best.z), 22.0);
  return vec4f(c.color * tone + vec3f(0.6,0.56,0.49) * glint, 1.0);
}
`

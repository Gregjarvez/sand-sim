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

// A particle carries one crystal or several smaller chips. The projected surface height
// chooses the visible facet at an overlap and feeds the contact-shadow pass.
export const crystals = /* wgsl */ `
${common}
@group(0) @binding(1) var<storage, read> grains: array<vec4f>;
@group(0) @binding(2) var field: texture_2d<f32>;

struct Corner {
  @builtin(position) position: vec4f,
  @location(0) uv: vec2f,
  @location(1) @interpolate(flat) shape: vec4f,
  @location(2) @interpolate(flat) pigment: vec4f,
  @location(3) @interpolate(flat) bed: vec4f,
}

@vertex
fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) k: u32) -> Corner {
  let p = grains[k];
  let r = abs(p.w);
  var out: Corner;
  let level = textureLoad(field,vec2i(p.xy+R),0).x;
  if (p.z + r < level - 1.95) {
    out.position = vec4f(2.0, 2.0, 0.0, 1.0);
    return out;
  }
  let a = 6.2831853 * unit(k,10u);
  let turn = vec2f(cos(a),sin(a));
  let stretch = 1.0 + 0.29 * unit(k,11u);
  let uv = array(vec2f(-1.732051,-1.0),vec2f(1.732051,-1.0),vec2f(0.0,2.0))[vi];
  let local = turn * uv.x * stretch + vec2f(-turn.y,turn.x) * uv.y / stretch;
  let clip = (p.xy + local * (1.27*r) - frame.center) * frame.scale / frame.viewport;
  out.position = vec4f(clip * vec2f(2.0,-2.0), 0.0, 1.0);
  out.uv = uv;
  out.shape = vec4f(turn, unit(k,12u), unit(k,13u));
  out.bed = vec4f(p.z, r, level, unit(k,14u));

  // Tint stays with each grain as the two materials mix. Most are fine
  // feldspar, with a few dark inclusions and pale, light-catching quartz.
  let mineral = unit(k,15u);
  let sand = mix(frame.sand, frame.accent, select(0.0,frame.blend,p.w < 0.0));
  let warm = vec3f(0.045,-0.008,-0.070) * (unit(k,16u)*2.0-1.0);
  var albedo = sand * (vec3f(0.91 + 0.18*unit(k,17u)) + warm);
  if (mineral < 0.027) { albedo *= vec3f(0.72,0.68,0.65); }
  if (mineral > 0.87) { albedo = mix(albedo,vec3f(1.0,0.98,0.94),0.12 + 0.16*unit(k,18u)); }
  out.pigment = vec4f(albedo, smoothstep(0.87,0.97,mineral));
  return out;
}

struct Surface {
  @location(0) color: vec4f,
  @builtin(frag_depth) depth: f32,
}

// xy is the facet coordinate, z its height above the particle centre.
// The nearest chip wins by height, including where two chips touch.
fn chip(q: vec2f, center: vec2f, r: f32) -> vec3f {
  let u = (q-center)/r;
  let cut = max(abs(u.x-0.29*u.y),abs(u.y+0.24*u.x));
  let square = mix(dot(u,u),cut*cut,0.48);
  return vec3f(u,sqrt(max(0.0,1.0-square))*r);
}

@fragment
fn fs(c: Corner) -> Surface {
  let q = c.uv;
  if (dot(q,q) > 1.0) { discard; }
  // Irregular broken faces with a rounded bevel. Avoid a repeated cluster
  // pattern and keep the orientation fixed as the camera moves.
  let seed = c.shape.zw;
  var s = q + (seed-0.5) * q.yx * q.yx * 0.26;
  let cut = max(abs(s.x+0.38*s.y),abs(s.y-0.27*s.x));
  let outline = max(cut, abs(s.x-s.y) * (0.60+0.2*seed.x));
  var d = mix(length(s),outline,0.26+0.42*seed.y) * 1.075;
  var height = sqrt(max(0.0,1.0-d*d));
  var seam = 1.0;
  if (c.bed.w > frame.coarseness) {
    let a = chip(s,vec2f(-0.38,-0.29)+0.16*seed,0.53+0.13*seed.y);
    let b = chip(s,vec2f(0.39,-0.11)-0.16*seed.yx,0.57-0.10*seed.x);
    let e = chip(s,vec2f(0.22*seed.x-0.09,0.44-0.10*seed.y),0.46+0.14*seed.x);
    let ab = select(a,b,b.z>a.z);
    let best = select(ab,e,e.z>ab.z);
    if (best.z <= 0.0) { discard; }
    let second = max(min(a.z,b.z),min(ab.z,e.z));
    let tint = select(select(seed.x,seed.y,b.z>a.z),1.0-seed.y,e.z>ab.z);
    seam = (0.93+0.14*tint) * (0.90+0.10*smoothstep(0.0,0.14,best.z-second));
    height = 0.34 + best.z;
    s = best.xy;
    d = min(0.999,length(s));
  }
  if (d >= 1.0) { discard; }
  let z = sqrt(1.0-d*d);
  let tilt = (seed-0.5)*0.44;
  let face = select(vec2f(0.0,sign(s.y)),vec2f(sign(s.x),0.0),abs(s.x)>abs(s.y));
  let bevel = smoothstep(0.26,0.95,d);
  let local = tilt + mix(s*0.40,0.68*s+face*0.27,bevel);
  let n = normalize(vec3f(c.shape.xy*local.x + vec2f(-c.shape.y,c.shape.x)*local.y,0.60+0.48*z));
  let top = c.bed.x + c.bed.y*(0.91*height - dot(tilt,s)*0.32);
  let recess = 1.0 - 0.17*smoothstep(0.12,1.25,c.bed.z-top);
  let light = normalize(vec3f(frame.light,0.65));
  let diffuse = max(0.0,dot(light,n));
  let wrap = 0.37 + 0.63 * n.z;
  let lit = sqrt(0.64*wrap + 0.70*diffuse);
  let edge = 0.88+0.12*smoothstep(0.0,0.66,z);
  let halfVector = normalize(light+vec3f(0.0,0.0,1.0));
  let facet = normalize(n + vec3f((c.bed.w-0.5)*0.54,0.0,0.0));
  let glint = c.pigment.w * pow(max(0.0,dot(halfVector,facet)),56.0);
  let color = c.pigment.rgb * (lit*edge*recess*seam) + vec3f(0.97,0.96,0.92)*glint;
  // Store height in alpha for the final pass. The RGB headroom keeps the
  // bright facets on pale sand from clipping before the lighting pass.
  return Surface(vec4f(color*0.72,top/16.0),clamp(1.0-top/32.0,0.0,1.0));
}
`

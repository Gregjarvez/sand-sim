// Shared by the circular rake and the backlit tray. Both keep positions
// in units of one grain diameter and store the previous position in old.
// A sleeping grain has old.w = 0. The rake signs radii to record colour.
export const hash = /* wgsl */ `
fn hashU(v: u32) -> u32 {
  var h = v * 747796405u + 2891336453u;
  h = ((h >> ((h >> 28u) + 4u)) ^ h) * 277803737u;
  return (h >> 22u) ^ h;
}
`

export const contacts = /* wgsl */ `
fn closestOn(p: vec2f, a: vec2f, b: vec2f) -> vec2f {
  let ab = b - a;
  let s = clamp(dot(p - a, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
  return a + ab * s;
}

fn limit(v: vec3f, speed: f32) -> vec3f {
  return v * min(1.0, speed / max(length(v), 1e-6));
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

fn forces(x: vec3f, r: f32, moved: vec3f) -> vec4f {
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
  return push;
}
`

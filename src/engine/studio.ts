import { common } from './grains.ts'

export const studio = /* wgsl */ `
${common}
@group(0) @binding(1) var particles: texture_2d<f32>;
@group(0) @binding(2) var field: texture_2d<f32>;
@group(0) @binding(3) var linear: sampler;

@vertex
fn vs(@builtin(vertex_index) vi: u32) -> @builtin(position) vec4f {
  let p = array(vec2f(-1,-1),vec2f(3,-1),vec2f(-1,3))[vi];
  return vec4f(p, 0.0, 1.0);
}

fn noise(p: vec2f) -> f32 {
  let q = bitcast<vec2u>(vec2i(floor(p)));
  return f32(hashU(q.x ^ hashU(q.y))) / 4294967296.0;
}

fn height(p: vec2f) -> f32 {
  return textureSampleLevel(field, linear, 0.5 + p / (2.0 * R), 0.0).x;
}

fn softShoulder(c: vec3f) -> vec3f {
  let over = max(c - 0.87, vec3f(0.0));
  return min(c, vec3f(0.87)) + over / (1.0 + over / 0.13);
}

// Sample actual crystal tops at sub-grain distances. The bed height field
// alone cannot tell whether an individual facet is in another grain's shade.
fn topAt(uv: vec2f) -> f32 {
  return textureSampleLevel(particles, linear, uv, 0.0).a * 16.0;
}

fn sandAt(p: vec2f, pixel: vec2i, grain: f32) -> vec3f {
  let uv = (vec2f(pixel)+0.5)/frame.viewport;
  let crystal = textureSampleLevel(particles,linear,uv,0.0);
  let h = height(p);
  // Account for the uncovered sub-pixels between crystals. Treating the
  // cleared samples as black would leave moving pinholes on the ridges.
  var coverage = step(0.001,crystal.a);
  if (textureDimensions(particles).x == 2u*u32(frame.viewport.x)) {
    let c = pixel * 2;
    let taps = vec4f(textureLoad(particles,c,0).a,
                     textureLoad(particles,c+vec2i(1,0),0).a,
                     textureLoad(particles,c+vec2i(0,1),0).a,
                     textureLoad(particles,c+vec2i(1,1),0).a);
    coverage = dot(step(vec4f(0.001),taps),vec4f(0.25));
  }
  let top = max(crystal.a*16.0/max(coverage,0.25),h-1.32);
  let light = frame.light;
  let texel = frame.scale / frame.viewport;
  let towards = light*texel;
  let across = vec2f(-light.y,light.x)*texel;
  let ahead = topAt(uv + towards*0.74);
  let neighbours = vec4f(ahead,topAt(uv-towards*0.74),topAt(uv+across*0.74),topAt(uv-across*0.74));
  let contact = dot(smoothstep(vec4f(0.03),vec4f(0.84),neighbours-top),vec4f(0.25));
  let overhang = max(ahead-0.32,topAt(uv+towards*1.55)-0.68);
  let exposed = 1.0 - 0.38*smoothstep(-0.11,0.74,overhang-top);

  // A second, much wider lighting footprint resolves the walls of furrows
  // and lets the shadow of a tall crest stretch across a trough.
  let dx = vec2f(1.30,0.0);
  let dy = dx.yx;
  let near = vec4f(height(p+dx),height(p+dy),height(p-dx),height(p-dy));
  let far = vec4f(height(p+3.0*dx),height(p+3.0*dy),height(p-3.0*dx),height(p-3.0*dy));
  let slope = (near.xy-near.zw + 0.42*(far.xy-far.zw)) / 4.7;
  let n = normalize(vec3f(-slope,1.0));
  let horizon = max(max(height(p+light*2.4)-1.02,height(p+light*4.6)-1.98),
                    max(height(p+light*7.5)-3.22,height(p+light*11.0)-4.73));
  let sun = 1.0 - 0.87*smoothstep(-0.25,1.20,horizon-mix(h,top,0.52));
  let trough = smoothstep(0.08,1.45,dot(far,vec4f(0.25))-h);
  let packed = 1.0-smoothstep(0.45*BED,0.94*BED,h);
  let cavity = (1.0-0.32*contact) * (1.0-0.44*trough) * (1.0-0.38*packed);
  let diffuse = max(0.0,dot(n,vec3f(light,0.53))/0.53);
  let energy = diffuse * sun * exposed;
  let at = p/R;
  let falloff = 1.02 + 0.095*dot(at,light) - 0.115*dot(at,at);
  let wall = 1.0 - 0.55*exp(min(0.0,(length(p)-R)*0.42));
  let shade = 1.0 - 0.53*smoothstep(R-4.0,R+4.0,length(p+8.0*light));
  let floorTint = mix(frame.sand,frame.accent,step(0.0,p.x)*frame.blend);
  let base = floorTint*(0.67+0.16*grain)*(1.0-coverage) + crystal.rgb/0.72;
  let fill = vec3f(0.16,0.17,0.195) + 0.115 * base * (1.0-min(energy,1.0));
  let direct = vec3f(0.97,0.94,0.90)*energy;
  let illumination = (fill + direct) * cavity;
  return softShoulder(base*sqrt(illumination)*falloff*wall*shade);
}

fn table(p: vec2f, grain: f32) -> vec3f {
  let distance = length(p + 0.042 * frame.light);
  let vignette = 0.5 + 0.5 * exp(-0.85 * dot(p-0.9*frame.light,p-0.9*frame.light));
  let shadow = 0.28 + 0.72 * smoothstep(1.02,1.18,distance);
  return vec3f(0.15,0.133,0.119) * vignette * shadow + (grain-0.5) * 0.016;
}

// A machined lip with a narrow inset, turned brushing and two rolled edges.
fn rim(p: vec2f, grain: f32) -> vec3f {
  let t = (length(p) - 1.0) / 0.045;
  let l = dot(normalize(p),frame.light);
  let spec = pow(abs(l),9.0);
  let edge = exp(-abs(t-0.15)*45.0) + exp(-abs(t-0.88)*48.0);
  let brush = noise(vec2f(t*74.0,0.0)) * 0.045 + 0.06 * (grain - 0.5);
  var tone = 0.13 + 0.25*spec + 0.06*l + brush;
  tone += 0.085 * smoothstep(0.6,0.95,t);
  tone *= 0.35 + 0.65 * smoothstep(0.025,0.06,abs(t-0.31));
  if (t < 0.15) { tone = 0.06 + 0.29 * max(-l,0.0) + brush; }
  if (t > 0.88) { tone = 0.07 + 0.21 * max(l,0.0) + brush; }
  return vec3f(1.04,1.01,0.96) * tone + edge * (0.16 + 0.48*spec);
}

fn chrome(q: vec2f, sand: vec3f) -> vec3f {
  let side = vec2f(-frame.light.y,frame.light.x);
  let n = vec3f(dot(q,side), dot(q,frame.light), sqrt(max(0.0,1.0-dot(q,q))));
  let ray = 2.0 * n.z * n - vec3f(0.0,0.0,1.0);
  let floorTint = mix(vec3f(0.68,0.65,0.61), sand, 0.62);
  let floorLight = floorTint * (0.33 + 0.55*max(0.0,ray.y)) + 0.09;
  let sky = vec3f(0.70,0.76,0.81) * (0.46 + 0.45 * ray.y + 0.28 * ray.z);
  let horizon = ray.z + 0.24 * ray.y - 0.07;
  var col = mix(floorLight,sky,smoothstep(-0.07,0.06,horizon));
  col *= 1.0 - 0.82 * exp(-abs(horizon+0.03)*7.0);
  // A broad strip light, its white core, a dark flag and a cool kicker.
  let box = max(abs(ray.x)*0.68, abs(ray.y-0.74)*1.64);
  let shine = (1.0 - smoothstep(0.33,0.42,box)) * smoothstep(0.0,0.35,ray.z);
  col = mix(col,vec3f(1.0,0.998,0.976),shine);
  col += 0.6 * pow(max(0.0, dot(ray,normalize(vec3f(-0.45,0.77,0.54)))),36.0);
  col *= 1.0 - 0.81 * smoothstep(0.65,0.74,ray.x) * smoothstep(-0.6,-0.3,ray.y);
  col += vec3f(0.62,0.71,0.79) * exp(-abs(ray.x+0.91)*23.0) * smoothstep(0.0,0.45,ray.z);
  col += floorTint * 0.54 * exp(-abs(ray.z+0.55)*6.0);
  let fresnel = pow(1.0 - n.z,3.0);
  return mix(col,vec3f(0.97,0.94,0.89),fresnel);
}

@fragment
fn fs(@builtin(position) pixel: vec4f) -> @location(0) vec4f {
  let p = (pixel.xy - 0.5 * frame.viewport) / frame.scale + frame.center;
  let d = length(p) / R;
  let grain = noise(p*5.0);
  let aa = 0.65 / (frame.scale * R);
  var color = table(p/R,grain);
  if (d <= 1.045 + aa) {
    color = mix(rim(p/R,grain),color,smoothstep(1.045-aa,1.045+aa,d));
  }
  if (d <= 1.0 + aa) {
    color = mix(sandAt(p,vec2i(pixel.xy),grain),color,smoothstep(1.0-aa,1.0+aa,d));
  }
  var near = 1e6;
  var q = vec2f(0.0);
  var shadow = 0.0;
  for (var i = 0u; i < frame.teeth; i++) {
    let v = (p-frame.paths[i].zw) / frame.ball;
    let r = length(v);
    if (r < near) { near = r; q = v; }
    let offset = v + 0.91*frame.light;
    let footprint = length(offset - frame.light * (0.35 * dot(offset,frame.light)));
    let cover = 1.0 - smoothstep(0.45,1.42,footprint);
    shadow = max(shadow,0.57*cover + 0.27*exp(-max(0.0,r-0.94)*4.0));
  }
  color *= vec3f(1.0) - shadow * vec3f(0.92,0.98,1.03);
  let edge = aa * R / frame.ball;
  if (near < 1.0 + edge) {
    let base = mix(frame.sand,frame.accent,step(0.0,p.x) * frame.blend);
    color = mix(chrome(q,base),color,smoothstep(1.0-edge,1.0+edge,near));
  }
  return vec4f(color,1.0);
}
`

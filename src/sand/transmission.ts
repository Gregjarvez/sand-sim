import type { Backlight } from './backlight.ts'
import { evenLight, glowUniforms, type GlowField } from './localLight.ts'
import { hash } from '../engine/contacts.ts'
import { width, height, surface } from './sand.ts'
import type { Material } from '../tools/film.ts'
import { mineral } from './mineral.ts'
import { parcelSize, supply } from './pour.ts'

// Each cell accumulates two different quantities. Transmission depends
// on all the grains in the light path, even those underneath a pile.
// Only the highest surface catches light from the side.
const grid = /* wgsl */ `
const W = ${width}u;
const H = ${height}u;
const COLS = W / 4u;
const ROWS = H / 4u;
struct Glass {
  extinction: vec3f,
  landed: f32,
  bed: vec3f,
  sparkle: f32,
  facet: vec3f,
  pouring: f32,
  backlight: vec3f,
  // Local light: the panel's level, three soft pools under the glass and
  // Mica's lamp on the surface, each as x, y, sigma and gain.
  level: f32,
  pools: array<vec4f, 3>,
  lamp: vec4f,
}
${hash}
`
const project = /* wgsl */ `
${grid}
struct Column {
  mass: atomic<u32>,
  top: atomic<u32>,
}
@group(0) @binding(0) var<storage, read> pos: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> columns: array<Column>;
@group(0) @binding(2) var<storage, read> motion: array<vec4f>;
@group(0) @binding(3) var<uniform> glass: Glass;

@compute @workgroup_size(128)
fn splat(@builtin(global_invocation_id) id: vec3u) {
  let landed = u32(glass.landed);
  if (id.x >= landed) { return; }
  let k = id.x;
  let p = pos[k];
  let span = vec2f(f32(W-1u), f32(H-1u)) * 16.0 - 1.0;
  var q = clamp((p.xy - 0.5) * 16.0, vec2f(0), span);
  if (glass.pouring > 0.5) {
    let m = motion[k / ${parcelSize}u];
    if (any(m != vec4f(0, 0, 1, 0))) {
      let travel = (q + 8.0) * m.z + vec2f(-q.y - 8.0, q.x + 8.0) * m.w + m.xy - 8.0;
      q = span - abs(span - abs(travel));
    }
  }
  let i = u32(q.y / 16.0) * W + u32(q.x / 16.0);
  let u = u32(q.x) & 15u;
  let v = u32(q.y) & 15u;
  // Vary the optical cross-section with radius and mineral. All sums
  // are integers so the order of arrivals cannot change an export.
  let h = hashU(k);
  let area = u32(p.w * p.w * (36.0 + f32(h & 127u) * 0.5));
  atomicAdd(&columns[i].mass, area * (16u-u) * (16u-v));
  atomicAdd(&columns[i+1u].mass, area * u * (16u-v));
  atomicAdd(&columns[i+W].mass, area * (16u-u) * v);
  atomicAdd(&columns[i+W+1u].mass, area * u * v);
  let nearest = i + u / 8u + (v / 8u) * W;
  let facet = (u32((p.z + p.w) * 1024.0) << 16u) | (h & 65535u);
  atomicMax(&columns[nearest].top, facet);
  // The volume of a tile gives a continuous surface even at sub-pixel
  // grain sizes. A single tall crystal should not shadow its neighbours.
  let tile = (nearest % W) / 4u + (nearest / W / 4u) * COLS;
  atomicAdd(&columns[W * H + tile].mass, u32(256.0 * p.w * p.w * p.w + 0.5));
}
`

const light = /* wgsl */ `
${grid}
@group(0) @binding(0) var<storage, read> columns: array<vec2u>;
@group(0) @binding(1) var<uniform> glass: Glass;

@vertex fn vs(@builtin(vertex_index) id: u32) -> @builtin(position) vec4f {
  let p = array(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3));
  return vec4f(p[id],0,1);
}

fn index(p: vec2i) -> u32 {
  let q = vec2u(clamp(p, vec2i(0), vec2i(i32(W)-1, i32(H)-1)));
  return q.y * W + q.x;
}

fn depth(p: vec2i) -> f32 {
  return f32(columns[index(p)].x) / 15.4;
}

fn slope(p: vec2i) -> f32 {
  let c = columns[index(p)];
  return f32(c.y >> 16u) / 1024.0 + f32(c.x) / 6200.0;
}

fn volume(p: vec2i) -> f32 {
  let q = vec2u(clamp(p, vec2i(0), vec2i(i32(COLS)-1, i32(ROWS)-1)));
  // 4 pi r^3 / 3, divided by the tile area and a packing fraction of .59.
  return f32(columns[W * H + q.x + q.y * COLS].x) * 0.001733;
}

fn pool(p: vec2f, q: vec4f) -> f32 {
  let d = p - q.xy;
  return q.w * exp(-dot(d, d) / (2.0 * q.z * q.z));
}

// The excess over the table's normal light rolls off before white.
fn roll(normal: vec3f, lit: vec3f) -> vec3f {
  // Only the excess is rolled off. Dimming passes straight through, and no
  // term can overflow when the glass is already near white.
  let room = max(vec3f(0.001), 1.0 - normal);
  return min(lit, normal) + room * (1.0 - exp(-max(lit - normal, vec3f(0.0)) / room));
}

fn bank(uv: vec2f, offset: vec2i) -> f32 {
  let t = vec2i(floor(uv)) + offset;
  let f = fract(uv);
  let a = mix(volume(t), volume(t + vec2i(1,0)), f.x);
  let b = mix(volume(t + vec2i(0,1)), volume(t + vec2i(1,1)), f.x);
  return mix(a, b, f.y);
}

@fragment fn fs(@builtin(position) point: vec4f) -> @location(0) vec4f {
  let p = vec2i(point.xy);
  let ux = vec2i(1,0);
  let uy = vec2i(0,1);
  let mass = depth(p);
  let near = depth(p - ux) + depth(p + ux) + depth(p - uy) + depth(p + uy);
  let corners = depth(p-ux-uy) + depth(p+ux-uy) + depth(p-ux+uy) + depth(p+ux+uy);
  let dx = ux * 3;
  let dy = uy * 3;
  let far = depth(p-dx) + depth(p-dy) + depth(p+dx) + depth(p+dy);
  let d = (0.28 * mass + near * 0.086 + corners * 0.053 + far * 0.041) / 256.0;
  let lo = slope(p-dx) + slope(p-dy);
  let hi = slope(p+dx) + slope(p+dy);
  let tilt = (hi - lo) / (4.0 + hi + lo);
  let fleck = (mass - near * 0.25) / (330.0 + mass);
  let sheen = max(0.0, tilt * 0.48 + fleck * 0.9);
  let facet = f32(columns[index(p)].y & 65535u) / 65535.0;
  let tile = point.xy * 0.25 - 0.5;
  let here = bank(tile, vec2i(0));
  let up = bank(tile, vec2i(-1,-1));
  let down = bank(tile, vec2i(1,1));
  let crest = bank(tile, vec2i(-2,-1));
  let face = (down - up) / (3.0 + down + up);
  let shade = max(0.0, max(up - here - 0.84, crest - here - 1.9));
  let shadow = shade / (2.6 + shade);
  let glint = smoothstep(0.948, 1.0, facet) * (21.0 + 47.0 * max(0.0,tilt + face));
  let diffuse = min(1.0, d / 1.7);
  let specular = glass.sparkle * (113.0 * sheen * sheen * sheen + glint);
  let reflected = diffuse * (12.0 + 42.0 * face + 17.0 * tilt + 15.0 * fleck + specular) * (1.0 - 0.8 * shadow);
  let size = vec2f(f32(W), f32(H));
  let edge = min(point.xy - 0.5, size - point.xy - 0.5);
  let gap = min(edge.x, edge.y);
  let uv = point.xy / size - vec2f(0.46,0.48);
  let lamp = 1.016 - 0.27 * dot(uv,uv) - 0.61 * exp(-gap / 6.0) - 0.1 * exp(-gap / 44.0);
  let glow = lamp * (1.0 - 0.13 * max(0.0, -tilt) - 0.18 * shadow);
  let noise = f32(hashU(index(p))) / 4294967296.0 - 0.5;
  let warm = vec3f(133, 101, 64) * pool(point.xy, glass.lamp) * diffuse;
  let sand = mix(vec3f(24,12,7), glass.bed, diffuse) + glass.facet * (reflected + noise * 6.0) + warm;
  let transmission = exp(-d * glass.extinction);
  let normal = (sand + glass.backlight * glow * transmission) / 255.0;
  var panel = 1.0;
  for (var i = 0; i < 3; i++) { panel += pool(point.xy, glass.pools[i]); }
  panel = clamp(glass.level * panel, 0.6, 1.35);
  return vec4f(roll(normal, (sand + glass.backlight * glow * transmission * panel) / 255.0), 1.0);
}
`

export async function transmission(device: GPUDevice, positions: GPUBuffer, fieldData: Float32Array<ArrayBuffer>) {
  const columns = device.createBuffer({
    size: (width * height + (width * height) / 16) * 8,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  })
  const flow = device.createBuffer({
    size: fieldData.byteLength,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  })
  const settings = device.createBuffer({ size: 128, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST })
  const format = navigator.gpu.getPreferredCanvasFormat()
  const module = device.createShaderModule({ code: light, label: 'Backlit glass' })
  const [splat, illuminate] = await Promise.all([
    device.createComputePipelineAsync({
      layout: 'auto',
      compute: { module: device.createShaderModule({ code: project }), entryPoint: 'splat' },
    }),
    device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
    }),
  ])
  const grains = device.createBindGroup({
    layout: splat.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: positions } },
      { binding: 1, resource: { buffer: columns } },
      { binding: 2, resource: { buffer: flow } },
      { binding: 3, resource: { buffer: settings } },
    ],
  })
  const field = device.createBindGroup({
    layout: illuminate.getBindGroupLayout(0),
    entries: [
      { binding: 0, resource: { buffer: columns } },
      { binding: 1, resource: { buffer: settings } },
    ],
  })
  const glass = document.createElement('canvas')
  glass.width = width
  glass.height = height
  const context = glass.getContext('webgpu')
  if (!context) throw Error('WebGPU canvas unavailable')
  context.configure({ device, format, alphaMode: 'opaque' })
  const ctx = surface(width, height)
  function paint(visible: number | undefined, material: Material, backlight: Backlight, glow: GlowField = evenLight) {
    const landed = visible ?? supply(width, height)
    const { extinction, bed, facet, sparkle } = mineral[material]
    if (visible) device.queue.writeBuffer(flow, 0, fieldData, 0, 4 * Math.ceil(landed / parcelSize))
    device.queue.writeBuffer(
      settings,
      0,
      new Float32Array([
        ...extinction,
        landed,
        ...bed,
        sparkle,
        ...facet,
        Number(visible !== undefined),
        ...backlight,
        ...glowUniforms(glow),
      ]),
    )
    const encoder = device.createCommandEncoder()
    encoder.clearBuffer(columns)
    const pass = encoder.beginComputePass()
    pass.setPipeline(splat)
    pass.setBindGroup(0, grains)
    if (landed) pass.dispatchWorkgroups(Math.ceil(landed / 128))
    pass.end()
    const render = encoder.beginRenderPass({
      colorAttachments: [{ view: context!.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
    })
    render.setPipeline(illuminate)
    render.setBindGroup(0, field)
    render.draw(3)
    render.end()
    device.queue.submit([encoder.finish()])
    // The WebGPU texture is transient. Keep a GPU-backed 2D snapshot for
    // frames where only the hand or the tracing guide moves.
    ctx.drawImage(glass, 0, 0)
  }
  return { canvas: ctx.canvas, paint, dispose: () => context.unconfigure() }
}

import { hash } from '../engine/contacts.ts'
import { width, height, surface } from './sand.ts'

// Each cell accumulates two different quantities. Transmission depends
// on all the grains in the light path, even those underneath a pile.
// Only the highest surface catches light from the side.
const grid = /* wgsl */ `
const W = ${width}u;
const H = ${height}u;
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

@compute @workgroup_size(128)
fn splat(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= arrayLength(&pos)) { return; }
  let p = pos[k];
  let q = clamp((p.xy - 0.5) * 16.0, vec2f(0), vec2f(f32(W-1u), f32(H-1u)) * 16.0 - 1.0);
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
}
`

const light = /* wgsl */ `
${grid}
@group(0) @binding(0) var<storage, read> columns: array<vec2u>;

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
  let glint = smoothstep(0.955, 1.0, facet) * (16.0 + 38.0 * max(0.0,tilt));
  let reflected = min(1.0, d / 1.7) * (8.0 + 16.0 * tilt + 15.0 * fleck + 99.0 * sheen * sheen * sheen + glint);
  let size = vec2f(f32(W), f32(H));
  let edge = min(point.xy - 0.5, size - point.xy - 0.5);
  let gap = min(edge.x, edge.y);
  let uv = point.xy / size - vec2f(0.46,0.48);
  let lamp = 1.016 - 0.27 * dot(uv,uv) - 0.61 * exp(-gap / 6.0) - 0.1 * exp(-gap / 44.0);
  let glow = lamp * (1.0 - 0.13 * max(0.0, -tilt));
  let noise = f32(hashU(index(p))) / 4294967296.0 - 0.5;
  let sand = vec3f(24,12,7) + vec3f(1.0,0.69,0.39) * (reflected + noise * 6.0);
  let transmission = exp(-d * vec3f(0.67,1.09,1.69));
  return vec4f((sand + vec3f(244,229,198) * glow * transmission) / 255.0, 1.0);
}
`

export async function transmission(device: GPUDevice, positions: GPUBuffer) {
  const columns = device.createBuffer({
    size: width * height * 8,
    usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
  })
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
    ],
  })
  const field = device.createBindGroup({
    layout: illuminate.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: columns } }],
  })
  const glass = document.createElement('canvas')
  glass.width = width
  glass.height = height
  const context = glass.getContext('webgpu')
  if (!context) throw Error('WebGPU canvas unavailable')
  context.configure({ device, format, alphaMode: 'opaque' })
  const ctx = surface(width, height)
  function paint() {
    const encoder = device.createCommandEncoder()
    encoder.clearBuffer(columns)
    const pass = encoder.beginComputePass()
    pass.setPipeline(splat)
    pass.setBindGroup(0, grains)
    pass.dispatchWorkgroups(Math.ceil(positions.size / 16 / 128))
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

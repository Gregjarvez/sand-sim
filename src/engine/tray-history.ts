// At a stroke boundary all grains are at rest. Saving just XYZ for
// grains whose position changed is sufficient to resume the simulation.
// Each grain links to its own earlier changes. A cursor is the number of
// changes recorded up to that boundary, independent of GPU insert order.
export async function trayHistory(device: GPUDevice, pos: GPUBuffer, seed: GPUBuffer) {
  const count = pos.size / 16
  const prefix = Math.ceil((count + 1) / 4) * 16
  const capacity = count // one extra XYZ + link per grain, shared across the film
  const usage = GPUBufferUsage
  const log = device.createBuffer({
    label: 'Resting grain history',
    size: prefix + capacity * 16,
    usage: usage.STORAGE | usage.COPY_DST | usage.COPY_SRC,
  })
  const cursor = device.createBuffer({ size: 4, usage: usage.UNIFORM | usage.COPY_DST })
  const module = device.createShaderModule({
    label: 'Tray checkpoints',
    code: /* wgsl */ `
struct Change {
  xyz: vec3f,
  previous: u32,
}
struct Log {
  length: atomic<u32>,
  last: array<u32, ${count}>,
  changes: array<Change>,
}
@group(0) @binding(0) var<storage, read_write> pos: array<vec4f>;
@group(0) @binding(1) var<storage, read> seed: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> log: Log;
@group(0) @binding(3) var<uniform> cursor: u32;

fn earlier(k: u32, i: u32) -> vec3f {
  if (i == 0u) { return seed[k].xyz; }
  return log.changes[i-1u].xyz;
}

@compute @workgroup_size(128)
fn save(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= ${count}u) { return; }
  let last = log.last[k];
  let p = pos[k].xyz;
  if (all(earlier(k, last) == p)) { return; }
  let i = atomicAdd(&log.length, 1u);
  if (i < arrayLength(&log.changes)) {
    log.changes[i] = Change(p, last);
    log.last[k] = i+1u;
  }
}

@compute @workgroup_size(128)
fn load(@builtin(global_invocation_id) id: vec3u) {
  let k = id.x;
  if (k >= ${count}u) { return; }
  var i = log.last[k];
  while (i > cursor) { i = log.changes[i-1u].previous; }
  pos[k] = vec4f(earlier(k, i), seed[k].w);
}
`,
  })
  const pipeline = async (entryPoint: string, buffers: GPUBuffer[]) => {
    const method = await device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint } })
    const group = device.createBindGroup({
      layout: method.getBindGroupLayout(0),
      entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })),
    })
    return (encoder: GPUCommandEncoder) => {
      const pass = encoder.beginComputePass()
      pass.setPipeline(method)
      pass.setBindGroup(0, group)
      pass.dispatchWorkgroups(Math.ceil(count / 128))
      pass.end()
    }
  }
  const [save, load] = await Promise.all([
    pipeline('save', [pos, seed, log]),
    pipeline('load', [pos, seed, log, cursor]),
  ])
  let epoch = 0
  let through = 0
  const cursors = new Map<number, number>()
  function record(step: number) {
    if (step <= through) return
    through = step
    const current = epoch
    const marker = device.createBuffer({ size: 4, usage: usage.MAP_READ | usage.COPY_DST })
    const encoder = device.createCommandEncoder()
    save(encoder)
    encoder.copyBufferToBuffer(log, 0, marker, 0, 4)
    device.queue.submit([encoder.finish()])
    // Only read a four-byte counter, never the grains. A full log or a
    // pending readback simply means resuming at an earlier checkpoint.
    void marker
      .mapAsync(GPUMapMode.READ)
      .then(
        () => {
          if (current !== epoch) return
          const size = new Uint32Array(marker.getMappedRange())[0]
          if (size <= capacity) cursors.set(step, size)
          else through = Infinity
        },
        () => {},
      )
      .finally(() => marker.destroy())
  }
  function restore(target: number, after: number) {
    let best = after
    for (const step of cursors.keys()) if (step > best && step <= target) best = step
    if (best === after) return
    const encoder = device.createCommandEncoder()
    device.queue.writeBuffer(cursor, 0, new Uint32Array([cursors.get(best)!]))
    load(encoder)
    device.queue.submit([encoder.finish()])
    return best
  }
  function clear() {
    if (!through) return
    epoch++
    through = 0
    cursors.clear()
    const encoder = device.createCommandEncoder()
    encoder.clearBuffer(log, 0, prefix)
    device.queue.submit([encoder.finish()])
  }
  return { record, restore, clear }
}

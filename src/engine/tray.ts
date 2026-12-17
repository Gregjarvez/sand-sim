import { momentum } from './blade.ts'
import { trayHistory } from './tray-history.ts'
import {
  binCount,
  cellSize,
  tileCount,
  correctionLimit,
  iterations,
  travelLimit,
  trayShader,
  wakeSteps,
} from './tray-shader.ts'

type Pad = { x: number; y: number; r: number }
export type Sweep = {
  a: Pad
  b: Pad
  pressure: number
  angle: number
  gather?: boolean
  lip?: boolean
  velocity?: number
  tool: 'finger' | 'palm' | 'blend'
}
export { wakeSteps }
const kind = { finger: 1, palm: 2, blend: 3 }
const drift = travelLimit + iterations * correctionLimit
const batch = 64
const stride = 256 // bytes, aligned dynamic uniform offset

// After leaving the pad a grain can drift by one prediction and four
// contact corrections per tick. Add a ring of fixed neighbours.
// Free-fall steps keep the trailing part of a stroke awake after liftoff.
function region(steps: readonly (Sweep | null)[], index: number, width: number, height: number) {
  let x0 = width,
    y0 = height,
    x1 = 0,
    y1 = 0
  for (let i = Math.max(0, index - wakeSteps + 1); i <= index; i++) {
    const sweep = steps[i]
    if (!sweep) continue
    const { a, b } = sweep
    const r = Math.max(a.r, b.r)
    const margin = r + 10 + 6 * Math.sqrt(r) + (index - i) * drift
    x0 = Math.min(x0, Math.min(a.x, b.x) - margin)
    y0 = Math.min(y0, Math.min(a.y, b.y) - margin)
    x1 = Math.max(x1, Math.max(a.x, b.x) + margin)
    y1 = Math.max(y1, Math.max(a.y, b.y) + margin)
  }
  const left = Math.max(0, Math.floor(x0 / cellSize))
  const top = Math.max(0, Math.floor(y0 / cellSize))
  const right = Math.min(binCount(width), Math.ceil(x1 / cellSize) + 2)
  const bottom = Math.min(binCount(height), Math.ceil(y1 / cellSize) + 2)
  return [left, top, Math.max(0, right - left), Math.max(0, bottom - top)]
}

// packedXY contains x and y in sixteenths of a pixel (low and high words).
// No canvas, editor state or display clock is required to run the solver.
export async function createTray(
  device: GPUDevice,
  width: number,
  height: number,
  packedXY: Uint32Array<ArrayBuffer>,
  cache = false,
) {
  const count = packedXY.length
  const cells = binCount(width) * binCount(height)
  const storage = (size: number, label: string) =>
    device.createBuffer({
      label,
      size,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST,
    })
  const positions = storage(count * 16, 'Grain centres and radii')
  const next = storage(count * 16, 'Corrected grains')
  const old = storage(count * 16, 'Momentum and sleep')
  const seed = storage(count * 16, 'Resting pour')
  const heads = storage(cells * 4, 'Contact cells')
  const links = storage(count * 4, 'Contact links')
  const bins = storage(cells * 4, 'Tray cells')
  const chain = storage(count * 4, 'Tray links')
  const moving = storage((count + 1 + tileCount(width) * tileCount(height)) * 4, 'Moving grains')
  const uniforms = device.createBuffer({
    size: batch * stride,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const bindings = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } },
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: 'storage' as const },
      })),
    ],
  })
  const layout = device.createPipelineLayout({ bindGroupLayouts: [bindings] })
  const module = device.createShaderModule({ label: 'Kare tray', code: trayShader(width, height, count) })
  const [clear, lay, restore, predict, solve, settle] = await Promise.all(
    ['clear', 'lay', 'restore', 'predict', 'solve', 'settle'].map((entryPoint) =>
      device.createComputePipelineAsync({ label: entryPoint, layout, compute: { module, entryPoint } }),
    ),
  )
  const bind = (a: GPUBuffer, b: GPUBuffer) =>
    device.createBindGroup({
      layout: bindings,
      entries: [
        { binding: 0, resource: { buffer: uniforms, size: stride } },
        ...[a, b, old, heads, links, bins, chain, moving].map((buffer, i) => ({
          binding: i + 1,
          resource: { buffer },
        })),
      ],
    })
  const forward = bind(positions, next),
    reverse = bind(next, positions)
  const data = new Float32Array((batch * stride) / 4)
  const words = new Uint32Array(data.buffer)

  function index(source: 'pour' | 'seed' | 'history') {
    const encoder = device.createCommandEncoder()
    if (source === 'seed') encoder.copyBufferToBuffer(seed, 0, positions, 0, positions.size)
    const pass = encoder.beginComputePass()
    pass.setBindGroup(0, forward, [0])
    pass.setPipeline(clear)
    pass.dispatchWorkgroups(Math.ceil(cells / 128))
    pass.setPipeline(source === 'pour' ? lay : restore)
    pass.dispatchWorkgroups(Math.ceil(count / 128))
    pass.end()
    device.queue.submit([encoder.finish()])
  }

  function advance(steps: readonly (Sweep | null)[], start: number, end: number, initial = false) {
    for (let base = start; base < end; base += batch) {
      const encoder = device.createCommandEncoder()
      const pass = encoder.beginComputePass()
      const n = Math.min(batch, end - base)
      for (let i = 0; i < n; i++) {
        const sweep = steps[base + i]
        const rect = initial ? [0, 0, binCount(width), binCount(height)] : region(steps, base + i, width, height)
        const nx = Math.ceil(rect[2] / 8),
          ny = Math.ceil(rect[3] / 8)
        if (!nx || !ny) continue
        const offset = i * stride
        const at = offset / 4
        words.set(rect, at)
        if (sweep) {
          const { a, b, pressure, tool } = sweep
          data.set([a.x, a.y, b.x, b.y, a.r, b.r, pressure], at + 4)
          words[at + 11] = Math.imul(2654435761, base + i)
          words[at + 12] = kind[tool]
          data[at + 13] = sweep.angle
          data[at + 14] = sweep.velocity === undefined ? -1 : momentum(sweep.velocity)
          words[at + 15] = Number(!!sweep.gather) + 2 * Number(!!sweep.lip)
        } else words.fill(0, at + 4, at + 16)
        pass.setBindGroup(0, forward, [offset])
        pass.setPipeline(predict)
        pass.dispatchWorkgroups(nx, ny)
        const groups = Math.ceil((rect[2] * rect[3]) / 128)
        pass.setPipeline(solve)
        for (let pair = 0; pair < iterations / 2; pair++) {
          pass.dispatchWorkgroups(groups)
          pass.setBindGroup(0, reverse, [offset])
          pass.dispatchWorkgroups(groups)
          pass.setBindGroup(0, forward, [offset])
        }
        pass.setPipeline(settle)
        pass.dispatchWorkgroups(nx, ny)
      }
      pass.end()
      device.queue.writeBuffer(uniforms, 0, data, 0, (n * stride) / 4)
      if (initial) encoder.copyBufferToBuffer(positions, 0, seed, 0, positions.size)
      device.queue.submit([encoder.finish()])
    }
  }

  device.queue.writeBuffer(links, 0, packedXY)
  index('pour')
  advance([], 0, wakeSteps, true)
  await device.queue.onSubmittedWorkDone()
  const history = cache ? await trayHistory(device, positions, seed) : undefined
  return {
    positions,
    count,
    reset: () => index('seed'),
    advance: (steps: readonly (Sweep | null)[], from: number, to: number) => advance(steps, from, to),
    history: history && {
      clear: history.clear,
      record: history.record,
      restore(target: number, after: number) {
        const step = history.restore(target, after)
        if (step) index('history')
        return step
      },
    },
  }
}

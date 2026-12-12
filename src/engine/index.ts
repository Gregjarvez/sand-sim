import type { CreateEngine, Engine, Shot } from '../contract.ts'
import { pose } from '../motion.ts'
import { count, fieldSize, gridSize, radius, simulation, wakeTicks } from './grains.ts'
import { crystals, heightField } from './surface.ts'
import { studio } from './studio.ts'

const rate = 60
const lead = 0.75
const stride = 256 // aligned dynamic uniform offsets, one Frame per tick
const maxTicks = (30 + lead) * rate

function rgb(s: string) {
  return [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255)
}

function frameData(data: Float32Array, shot: Shot, seconds: number, width: number, height: number) {
  const a = pose(shot, seconds - 1 / rate)
  const b = pose(shot, seconds)
  const angle = (shot.light * Math.PI) / 180
  const scale = (Math.min(width, height) * 0.47 * shot.zoom) / radius
  // At macro magnification, pan only enough to keep the comb in the shot.
  const extent = b.radius + ((shot.teeth - 1) * b.pitch) / 2
  const follow = Math.min(1, Math.max(0, 1 - 1 / shot.zoom) / (1 - extent)) * radius
  data.set([
    width,
    height,
    b.x * follow,
    b.y * follow,
    Math.cos(angle),
    Math.sin(angle),
    scale,
    0,
    ...rgb(shot.sand),
    shot.mix,
    ...rgb(shot.accent),
    shot.depth,
    0,
    b.radius * radius,
    shot.coarseness,
  ])
  // Enclose all recent strokes, plus wake margin, drift during the remaining
  // awake ticks and a ring of sleeping neighbours for contact constraints.
  let left = b.x,
    right = b.x,
    top = b.y,
    bottom = b.y
  for (let i = 1; i <= wakeTicks; i++) {
    const p = pose(shot, Math.max(-lead, seconds - i / rate))
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
    top = Math.min(top, p.y)
    bottom = Math.max(bottom, p.y)
  }
  const pad = extent * radius + 24
  data.set([left * radius - pad, top * radius - pad, right * radius + pad, bottom * radius + pad], 48)
  const words = new Uint32Array(data.buffer, data.byteOffset, data.length)
  words[7] = shot.seed
  words[16] = shot.teeth
  for (let i = 0; i < shot.teeth; i++) {
    const index = i - (shot.teeth - 1) / 2
    data.set(
      [
        radius * (a.x + Math.cos(a.angle) * a.pitch * index),
        radius * (a.y + Math.sin(a.angle) * a.pitch * index),
        radius * (b.x + Math.cos(b.angle) * b.pitch * index),
        radius * (b.y + Math.sin(b.angle) * b.pitch * index),
      ],
      20 + 4 * i,
    )
  }
}

async function setup(canvas: HTMLCanvasElement, device: GPUDevice): Promise<Engine> {
  const { width, height } = canvas
  const format = navigator.gpu.getPreferredCanvasFormat()
  device.pushErrorScope('out-of-memory')
  device.pushErrorScope('validation')
  const storage = (size: number) =>
    device.createBuffer({ size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST })
  const uniforms = device.createBuffer({
    size: (maxTicks + 1) * stride,
    usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
  })
  const pos = storage(count * 16),
    next = storage(count * 16),
    old = storage(count * 16)
  const heads = storage(gridSize ** 2 * 4),
    links = storage(count * 4),
    tops = storage(fieldSize ** 2 * 4)
  const field = device
    .createTexture({
      size: [fieldSize, fieldSize],
      format: 'rgba16float',
      usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING,
    })
    .createView()
  // Supersample small crystals while keeping larger exports within the same
  // memory budget. Hardware bilinear filtering resolves the four samples.
  const canDouble = Math.max(width, height) * 2 <= device.limits.maxTextureDimension2D
  const samples = canDouble && width * height <= 2_100_000 ? 2 : 1
  const size = [width * samples, height * samples]
  const particles = device
    .createTexture({
      size,
      format: 'rgba8unorm',
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
    })
    .createView()
  const depth = device
    .createTexture({
      size,
      format: 'depth24plus',
      usage: GPUTextureUsage.RENDER_ATTACHMENT,
    })
    .createView()
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  const simLayout = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } },
      ...[1, 2, 3, 4, 5].map((binding) => ({
        binding,
        visibility: GPUShaderStage.COMPUTE,
        buffer: { type: 'storage' as const },
      })),
    ],
  })
  const layout = device.createPipelineLayout({ bindGroupLayouts: [simLayout] })
  const module = (code: string, label: string) => device.createShaderModule({ code, label })
  const sim = module(simulation, 'Grain contacts')
  const surface = module(heightField, 'Bed height')
  const compute = (entryPoint: string, shader = sim) =>
    device.createComputePipelineAsync({
      label: entryPoint,
      layout: shader === sim ? layout : 'auto',
      compute: { module: shader, entryPoint },
    })
  const draw = (module: GPUShaderModule, format: GPUTextureFormat, z = false) =>
    device.createRenderPipelineAsync({
      layout: 'auto',
      vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format }] },
      depthStencil: z ? { format: 'depth24plus', depthWriteEnabled: true, depthCompare: 'less' } : undefined,
    })
  const [lay, clear, predict, solve, splat, smooth, grainPass, finalPass] = await Promise.all([
    compute('lay'),
    compute('clear'),
    compute('predict'),
    compute('solve'),
    compute('splat', surface),
    compute('filterField', surface),
    draw(module(crystals, 'Quartz'), 'rgba8unorm', true),
    draw(module(studio, 'Studio'), format),
  ])
  const bind = (layout: GPUBindGroupLayout, ...resources: (GPUBindingResource | null)[]) =>
    device.createBindGroup({
      layout,
      entries: resources.flatMap((resource, binding) => (resource ? [{ binding, resource }] : [])),
    })
  const uniform = { buffer: uniforms, size: stride }
  const stepGroup = (a: GPUBuffer, b: GPUBuffer) =>
    bind(simLayout, uniform, ...[a, b, old, heads, links].map((buffer) => ({ buffer })))
  const forward = stepGroup(pos, next),
    reverse = stepGroup(next, pos)
  const splatGroup = bind(splat.getBindGroupLayout(0), null, { buffer: pos }, { buffer: tops })
  const smoothGroup = bind(smooth.getBindGroupLayout(0), null, null, { buffer: tops }, field)
  const grainGroup = bind(grainPass.getBindGroupLayout(0), uniform, { buffer: pos }, field)
  const studioGroup = bind(finalPass.getBindGroupLayout(0), uniform, particles, field, sampler)
  const validation = await device.popErrorScope()
  const allocation = await device.popErrorScope()
  const setupError = validation ?? allocation
  if (setupError) throw Error(setupError.message)

  // Leave the canvas free for a fallback renderer if GPU setup failed.
  const context = canvas.getContext('webgpu')
  if (!context) throw Error('WebGPU canvas is unavailable')
  device.pushErrorScope('validation')
  context.configure({ device, format, alphaMode: 'opaque' })
  const error = await device.popErrorScope()
  if (error) throw Error(error.message)
  let disposed = false
  let failure: Error | undefined
  device.onuncapturederror = (e) => {
    failure = Error(e.error.message)
  }
  void device.lost.then((info) => {
    failure = Error(info.message || 'GPU device lost')
  })

  let key = '',
    tick = 0,
    last = -Infinity
  const data = new Float32Array(((maxTicks + 1) * stride) / 4)
  const groups = Math.ceil(count / 128)

  return {
    name: 'WebGPU',
    grains: count,
    async render(shot, seconds) {
      if (failure) throw failure
      // Material, light and camera edits only affect presentation.
      const nextKey = [shot.seed, shot.motion, shot.teeth, shot.turns, shot.duration, shot.depth].join('/')
      const reset = nextKey !== key || seconds < last
      const target = Math.min(maxTicks, Math.max(0, Math.round((seconds + lead) * rate)))
      if (reset) tick = 0
      // Offset zero is the exact presentation pose. The rest follow a fixed
      // clock for identical physics at 30 and 60 fps and on random access.
      frameData(data, shot, seconds, width, height)
      for (let i = 1; i <= target - tick; i++) {
        frameData(
          data.subarray((i * stride) / 4, ((i + 1) * stride) / 4),
          shot,
          (tick + i) / rate - lead,
          width,
          height,
        )
      }
      device.queue.writeBuffer(uniforms, 0, data, 0, ((1 + target - tick) * stride) / 4)
      const encoder = device.createCommandEncoder()
      encoder.clearBuffer(tops)
      const pass = encoder.beginComputePass()
      if (reset) {
        pass.setPipeline(lay)
        pass.setBindGroup(0, forward, [0])
        pass.dispatchWorkgroups(groups)
      }
      for (let i = 1; i <= target - tick; i++) {
        const offset = [i * stride]
        pass.setBindGroup(0, forward, offset)
        pass.setPipeline(clear)
        pass.dispatchWorkgroups(Math.ceil(gridSize ** 2 / 128))
        pass.setPipeline(predict)
        pass.dispatchWorkgroups(groups)
        pass.setPipeline(solve)
        pass.dispatchWorkgroups(groups)
        pass.setBindGroup(0, reverse, offset)
        pass.dispatchWorkgroups(groups)
      }
      pass.setPipeline(splat)
      pass.setBindGroup(0, splatGroup)
      pass.dispatchWorkgroups(groups)
      pass.setPipeline(smooth)
      pass.setBindGroup(0, smoothGroup)
      pass.dispatchWorkgroups(Math.ceil(fieldSize / 8), Math.ceil(fieldSize / 8))
      pass.end()

      const bed = encoder.beginRenderPass({
        colorAttachments: [{ view: particles, loadOp: 'clear', storeOp: 'store' }],
        depthStencilAttachment: { view: depth, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'discard' },
      })
      bed.setPipeline(grainPass)
      bed.setBindGroup(0, grainGroup)
      bed.draw(3, count)
      bed.end()
      device.queue.submit([encoder.finish()])
      tick = target
      last = seconds
      key = nextKey
      await device.queue.onSubmittedWorkDone()
      if (failure) throw failure

      // Acquire and present in the same task as the caller's VideoFrame.
      // Yielding after getCurrentTexture can return the image to the compositor.
      const present = device.createCommandEncoder()
      const scene = present.beginRenderPass({
        colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store' }],
      })
      scene.setPipeline(finalPass)
      scene.setBindGroup(0, studioGroup)
      scene.draw(3)
      scene.end()
      device.queue.submit([present.finish()])
    },
    dispose() {
      if (disposed) return
      disposed = true
      failure = Error('Engine disposed')
      context.unconfigure()
      device.destroy()
    },
  }
}

export const createEngine: CreateEngine = async (canvas) => {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw Error('WebGPU adapter unavailable')
  const device = await adapter.requestDevice()
  try {
    return await setup(canvas, device)
  } catch (error) {
    device.destroy()
    throw error
  }
}

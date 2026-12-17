import { env, InferenceSession, Tensor } from 'onnxruntime-web/wasm'
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { aiCols, aiRows, type Guidance } from './guidance.ts'

// One worker per conversion. No cross-origin isolation, model service or
// access to the original file is needed. Release one network before the next.
env.wasm.wasmPaths = { wasm }
env.wasm.numThreads = 1

async function predict(name: string, input: Float32Array, w: number, h: number) {
  const path = import.meta.env.BASE_URL + 'lightbox/models/' + name + '.onnx'
  const session = await InferenceSession.create(path, { executionProviders: ['wasm'] })
  try {
    const tensor = new Tensor('float32', input, [1, 3, h, w])
    const output = session.outputNames[0]
    const result = await session.run({ [session.inputNames[0]]: tensor }, [output])
    const data = result[output].data
    if (!(data instanceof Float32Array) || data.length !== w * h || !data.every(Number.isFinite))
      throw Error('Invalid prediction from ' + name)
    return data
  } finally {
    await session.release()
  }
}

const clamp = (v: number) => Math.max(0, Math.min(1, v))

async function subject(pixels: Uint8ClampedArray<ArrayBuffer>) {
  const size = 320
  const source = new OffscreenCanvas(aiCols, aiRows)
  source.getContext('2d')!.putImageData(new ImageData(pixels, aiCols, aiRows), 0, 0)
  const ctx = new OffscreenCanvas(size, size).getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, size, size)
  const rgb = ctx.getImageData(0, 0, size, size).data
  const input = new Float32Array(3 * size * size)
  const mean = [0.485, 0.456, 0.406]
  const deviation = [0.229, 0.224, 0.225]
  for (let c = 0; c < 3; c++)
    for (let i = 0; i < size * size; i++)
      input[c * size * size + i] = (rgb[4 * i + c] / 255 - mean[c]) / deviation[c]
  const mask = await predict('u2netp', input, size, size)
  // Keep low confidence low on landscapes without a single clear subject.
  const focus = new Float32Array(aiCols * aiRows)
  for (let i = 0; i < focus.length; i++) {
    const x = Math.floor((((i % aiCols) + 0.5) * size) / aiCols)
    const y = Math.floor(((Math.floor(i / aiCols) + 0.5) * size) / aiRows)
    focus[i] = clamp(mask[y * size + x])
  }
  return focus
}

async function contours(pixels: Uint8ClampedArray) {
  // TEED uses BGR with a channel mean and dimensions divisible by eight.
  // Extend the last scanline instead of stretching the fitted photograph.
  const h = Math.ceil(aiRows / 8) * 8
  const plane = aiCols * h
  const input = new Float32Array(3 * plane)
  for (let i = 0; i < plane; i++) {
    const k = 4 * (Math.min(Math.floor(i / aiCols), aiRows - 1) * aiCols + (i % aiCols))
    input[i] = pixels[k + 2] - 104.007
    input[plane + i] = pixels[k + 1] - 116.669
    input[2 * plane + i] = pixels[k] - 122.679
  }
  const edges = await predict('teed', input, aiCols, h)
  // The fused sigmoid sits around 0.44 even on a uniform field.
  return edges.slice(0, aiCols * aiRows).map((v) => clamp((v - 0.47) / 0.49))
}

export async function analyse(pixels: Uint8ClampedArray<ArrayBuffer>): Promise<Guidance> {
  const focus = await subject(pixels)
  const contour = await contours(pixels)
  return { focus, contour }
}

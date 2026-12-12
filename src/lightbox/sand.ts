import { grains, type Contact } from './grains.ts'
export const width = 924,
  height = 1360
export type Point = [number, number, number?]
export type Stroke = {
  points: Point[]
  radius: number
  tool: Contact
  speed?: number
}
export function randomSource(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}
export function surface(w: number, h: number) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  return canvas.getContext('2d')!
}

// Backlighting depends entirely on the particles covering each pixel.
// Adjacent grains scatter light across the glass, softening sparse areas.
export function sand() {
  const ctx = surface(width, height)
  const image = ctx.createImageData(width, height)
  const rgb = new Uint32Array(image.data.buffer)
  const bed = grains(width, height)
  const ramp = Uint32Array.from({ length: 4096 }, (_, i) => {
    const d = i / 256
    const r = Math.round(18 + 237 * Math.exp(-0.52 * d))
    const g = Math.round(10 + 237 * Math.exp(-0.86 * d))
    const b = Math.round(7 + 207 * Math.exp(-1.29 * d))
    return (255 << 24) | (b << 16) | (g << 8) | r
  })
  function paint() {
    const { left, top, right, bottom } = bed.bounds()
    if (right <= left) return
    const mass = bed.coverage
    const x0 = Math.max(0, left - 1),
      y0 = Math.max(0, top - 1)
    const x1 = Math.min(width, right + 1),
      y1 = Math.min(height, bottom + 1)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = y * width + x
        const a = x ? i - 1 : i,
          b = x < width - 1 ? i + 1 : i
        const above = y ? -width : 0,
          below = y < height - 1 ? width : 0
        const d =
          0.24 * mass[i] +
          0.12 * (mass[a] + mass[b] + mass[i + above] + mass[i + below]) +
          0.07 * (mass[a + above] + mass[b + above] + mass[a + below] + mass[b + below])
        rgb[i] = ramp[Math.min(4095, Math.floor(d))]
      }
    ctx.putImageData(image, 0, 0, x0, y0, x1 - x0, y1 - y0)
  }
  return { canvas: ctx.canvas, grainCount: bed.count, reset: bed.reset, push: bed.push, paint }
}

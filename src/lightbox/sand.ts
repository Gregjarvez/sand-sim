import { grains, type Contact } from './grains.ts'
export const width = 924,
  height = 1360
export type Point = [number, number, number?]
export type Stroke = {
  points: Point[]
  radius: number
  tool: Contact
  speed?: number
  pressure?: number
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

export function bloom(canvas: HTMLCanvasElement) {
  const glow = surface(width / 4, height / 4)
  const halo = surface(width / 4, height / 4)
  glow.imageSmoothingQuality = 'high'
  halo.filter = 'blur(3px)'
  function scatter() {
    // Downsample before blurring. Reuse this pass on lifted frames.
    glow.drawImage(canvas, 0, 0, glow.canvas.width, glow.canvas.height)
    halo.clearRect(0, 0, halo.canvas.width, halo.canvas.height)
    halo.drawImage(glow.canvas, 0, 0)
  }
  return { halo: halo.canvas, scatter }
}

// Optical depth comes from the live grains. The narrow kernel resolves
// individual grains, the wider one scatters light into the sides of piles.
export function sand() {
  const ctx = surface(width, height)
  const image = ctx.createImageData(width, height)
  const rgb = image.data
  const bed = grains(width, height)
  const { halo, scatter } = bloom(ctx.canvas)
  const attenuation = Float32Array.from({ length: 8192 }, (_, i) => Math.exp(-i / 256))
  const noise = randomSource(20143)
  const grain = new Float32Array(width * height)
  const lamp = new Float32Array(width * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const edge = Math.min(x, width - 1 - x, y, height - 1 - y)
      const radius = ((x - width * 0.46) / width) ** 2 + ((y - height * 0.48) / height) ** 2
      lamp[i] = 1.016 - 0.27 * radius - 0.61 * Math.exp(-edge / 6) - 0.1 * Math.exp(-edge / 44)
      grain[i] = (noise() + noise() - 1) * 5
    }
  }
  function paint() {
    const { left, top, right, bottom } = bed.bounds()
    if (right <= left) return
    const mass = bed.coverage
    const x0 = Math.max(0, left - 3),
      y0 = Math.max(0, top - 3)
    const x1 = Math.min(width, right + 3),
      y1 = Math.min(height, bottom + 3)
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        const i = y * width + x
        const a = x ? i - 1 : i,
          b = x < width - 1 ? i + 1 : i
        const above = y ? -width : 0,
          below = y < height - 1 ? width : 0
        const near = mass[a] + mass[b] + mass[i + above] + mass[i + below]
        const corners = mass[a + above] + mass[b + above] + mass[a + below] + mass[b + below]
        const dx = x >= 3 && x < width - 3 ? 3 : 0
        const dy = y >= 3 && y < height - 3 ? 3 * width : 0
        const lo = mass[i - dx] + mass[i - dy],
          hi = mass[i + dx] + mass[i + dy]
        const d = mass[i] * 0.246 + near * 0.086 + corners * 0.059 + (lo + hi) * 0.0435
        // Warm light grazes the upper left faces. Keep reflectance and the
        // shadow on the far side even when the ridge becomes fully opaque.
        const slope = (hi - lo) / (540 + hi + lo)
        const fleck = (mass[i] - near * 0.25) / (330 + mass[i])
        const diffuse = Math.min(1, d / 440)
        const highlight = Math.max(0, slope * 0.48 + fleck * 0.9)
        const reflected = diffuse * (8 + 13 * slope + 12 * fleck + 99 * highlight ** 3)
        const light = lamp[i] * (1 - 0.13 * Math.max(0, -slope))
        const z = grain[i] + reflected
        const j = i * 4
        rgb[j] = 24 + z + 244 * light * attenuation[Math.min(8191, (d * 0.67) | 0)]
        rgb[j + 1] = 12 + z * 0.69 + 229 * light * attenuation[Math.min(8191, (d * 1.09) | 0)]
        rgb[j + 2] = 7 + z * 0.39 + 198 * light * attenuation[Math.min(8191, (d * 1.69) | 0)]
        rgb[j + 3] = 255
      }
    ctx.putImageData(image, 0, 0, x0, y0, x1 - x0, y1 - y0)
    scatter()
  }
  return { canvas: ctx.canvas, halo, grainCount: bed.count, reset: bed.reset, push: bed.push, paint }
}

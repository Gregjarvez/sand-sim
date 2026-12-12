export const width = 924,
  height = 1360
export type Point = [number, number, number?]
export type Stroke = {
  points: Point[]
  radius: number
  tool: 'scatter' | 'sweep' | 'dust' | 'polish'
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

// Packing density is independent of screen size. Retracing a clear stroke
// pushes the remaining loose material to its shoulders, leaving two ridges.
export function sand() {
  const ctx = surface(width, height)
  const image = ctx.createImageData(width, height)
  const density = new Float32Array(width * height)
  const flecks = new Float32Array(width * height)
  const rgb = new Uint32Array(image.data.buffer)
  const ramp = Uint32Array.from({ length: 1024 }, (_, i) => {
    const d = i / 221
    const light = (base: number, attenuation: number) =>
      Math.round(base + (255 - base) * Math.exp(-attenuation * d))
    return (
      (255 << 24) |
      (Math.round(10 + 217 * Math.exp(-1.75 * d)) << 16) |
      (Math.round(9 + 239 * Math.exp(-0.99 * d)) << 8) |
      light(19, 0.63)
    )
  })
  const noise = randomSource(91222)
  const cloudy = Float32Array.from({ length: 256 * 256 }, () => noise() - 0.5)
  function field(x: number, y: number, f: number) {
    const u = x / f,
      v = y / f,
      i = Math.floor(u),
      j = Math.floor(v)
    const index = (i & 255) + ((j & 255) << 8)
    const a = cloudy[index],
      b = cloudy[(index + 1) & 65535],
      c = cloudy[(index + 256) & 65535],
      d = cloudy[(index + 257) & 65535]
    return (a + (b - a) * (u - i)) * (1 - v + j) + (c + (d - c) * (u - i)) * (v - j)
  }
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const u = x / width - 0.5,
        v = y / height - 0.5
      const grain = noise()
      const edge = Math.min(x, y, width - x, height - y) + 19 * field(x, y, 47) + 5 * field(x, y, 9)
      const clouds = field(x, y, 124) * 0.09 + field(x, y, 27) * 0.045
      density[i] = Math.max(
        0.004,
        0.052 +
          0.45 * (u * u + v * v) +
          clouds +
          0.31 * Math.max(0, 0.47 - y / height) +
          1.62 * Math.exp(-Math.max(0, edge) / 11) +
          0.32 * Math.exp(-Math.max(0, edge) / 53),
      )
      flecks[i] = 0.38 + 1.26 * grain + 0.72 * field(x, y, 2.15) + 3.6 * grain ** 22
    }
  const initial = density.slice()
  let left = 0,
    top = 0,
    right = width,
    bottom = height
  function reset() {
    density.set(initial)
    left = top = 0
    right = width
    bottom = height
  }
  function paint() {
    if (right <= left) return
    for (let y = top; y < bottom; y++)
      for (let x = left; x < right; x++) {
        const i = y * width + x
        const d = density[i]
        const mix = d * (0.51 + 0.49 * flecks[i]) + 0.22 * Math.sqrt(d) * (flecks[i] - 1)
        rgb[i] = ramp[Math.min(1023, Math.max(0, Math.floor(mix * 221)))]
      }
    ctx.putImageData(image, 0, 0, left, top, right - left, bottom - top)
    left = width
    right = bottom = 0
    top = height
  }
  function stamp(x: number, y: number, r: number, tool: Stroke['tool']) {
    const extent = r * 1.62 + 2
    const x0 = Math.max(0, Math.floor(x - extent)),
      x1 = Math.min(width, Math.ceil(x + extent))
    const y0 = Math.max(0, Math.floor(y - extent)),
      y1 = Math.min(height, Math.ceil(y + extent))
    left = Math.min(x0, left)
    right = Math.max(x1, right)
    top = Math.min(y0, top)
    bottom = Math.max(y1, bottom)
    const clear = tool === 'sweep' || tool === 'polish'
    const strength = tool === 'dust' ? 0.093 : 0.81
    for (let yy = y0; yy < y1; yy++) {
      for (let xx = x0; xx < x1; xx++) {
        const i = yy * width + xx
        const dx = xx - x,
          dy = yy - y
        const q = Math.sqrt(dx * dx + dy * dy) / r
        if (q > 1.62) continue
        const d = q - 0.09 * (flecks[i] - 0.96)
        if (clear) {
          const push = Math.min(1, Math.max(0, (1 - d) * 4))
          density[i] *= 1 - push * 0.91
          if (tool === 'sweep') density[i] += Math.max(0, 1 - 5 * Math.abs(d - 1.06)) * 0.105
        } else {
          const amount = Math.max(0, 1 - d * 0.88)
          density[i] = Math.min(6, density[i] + amount * amount * strength)
        }
      }
    }
  }
  return { canvas: ctx.canvas, reset, stamp, paint }
}

// Continue only the unused part of the pane. Work in edge coordinates so
// a portrait and a wide photograph use the same contour estimator.
export function extendEdges(data: Uint8ClampedArray, width: number, height: number, w: number, h: number) {
  const vertical = w === width
  const length = vertical ? width : height
  const depth = vertical ? h : w
  const span = vertical ? height : width
  const margin = Math.floor((span - depth) / 2)
  const stride = vertical ? width : 1
  const across = vertical ? 1 : width
  const clamp = (x: number) => Math.min(length - 1, Math.max(0, x))
  for (const side of [-1, 1]) {
    const edge = side < 0 ? margin : margin + depth - 1
    const room = side < 0 ? edge : span - edge - 1
    if (!room) continue
    const index = (x: number, d: number) => 4 * ((edge + side * d) * stride + clamp(x) * across)
    const light = (x: number, d: number) => {
      const i = index(x, d)
      return (data[i] + 2 * data[i + 1] + data[i + 2]) / 4
    }
    // Least-squares direction along which brightness stays constant.
    // Average across a neighbourhood to avoid extending individual specks.
    const slope = new Float32Array(length)
    for (let x = 0; x < length; x++) {
      let xy = 0, xx = 256
      for (let u = x - 9; u <= x + 9; u++) {
        for (let d = 1; d < Math.min(depth - 1, 9); d++) {
          const dx = light(u + 1, -d) - light(u - 1, -d)
          const dy = light(u, 1 - d) - light(u, -1 - d)
          xy += dx * dy
          xx += dx * dx
        }
      }
      slope[x] = Math.max(-1.4, Math.min(1.4, -xy / xx))
    }
    const direction = slope.map((_, x) => {
      let sum = 0
      for (let i = -14; i <= 14; i++) sum += slope[clamp(x + i)] * (15 - Math.abs(i))
      return sum / 225
    })
    // Advect one row at a time. Gradually diffuse detail into broader
    // tones, with a bounded continuation of the local light gradient.
    for (let d = 1; d <= room; d++) {
      const blur = Math.min(0.3, 0.035 + d * 0.009)
      for (let x = 0; x < length; x++) {
        const shift = direction[x] * Math.exp(-d / 32)
        const from = clamp(x - shift)
        const u = Math.floor(from)
        const out = index(x, d)
        const a = index(u, d - 1), b = index(u + 1, d - 1)
        const left = index(u - 1, d - 1), right = index(u + 2, d - 1)
        const back = Math.min(5, depth - 1)
        const inner = index(Math.round(x - shift * (d + back)), -back)
        const rim = index(Math.round(x - shift * d), 0)
        for (let k = 0; k < 3; k++) {
          const p = data[a + k], q = data[b + k]
          const l = p + blur * (data[left + k] + q - 2 * p)
          const r = q + blur * (p + data[right + k] - 2 * q)
          const trend = Math.max(-4, Math.min(4, (data[rim + k] - data[inner + k]) / (back || 1)))
          data[out + k] = l + (r - l) * (from - u) + trend * Math.exp(-d / 8)
        }
        data[out + 3] = 255
      }
    }
  }
}

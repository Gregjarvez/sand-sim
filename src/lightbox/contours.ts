import type { Guidance } from './photo.ts'
import { width, type Point, type Stroke } from './sand.ts'

// Keep saved paths compact while retaining subpixel placement.
const snap = (value: number) => Math.round(value * 16) / 16

// Trace the ridges in the learned edge field in both directions. A line
// remains continuous even where local grain density calls for alternating
// corrections. One sample here corresponds to two pixels on the glass.
// Up to `limit` contours at full detail, strongest first.
export function traceContours(maps: Guidance, luma: Float32Array, detail: number, texture: number, limit = 360) {
  const { contour, focus } = maps
  const cols = width / 2
  const rows = contour.length / cols
  const visited = new Uint8Array(contour.length)
  const starts: number[] = []
  for (let i = 0; i < contour.length; i++) {
    const x = i % cols,
      y = Math.floor(i / cols)
    if (x < 3 || y < 3 || x >= cols - 3 || y >= rows - 3) visited[i] = 1
    else if (contour[i] > 0.48) starts.push(i)
  }
  starts.sort((a, b) => contour[b] - contour[a])
  function walk(start: number) {
    const points: number[] = []
    let at = start,
      dx = 0,
      dy = 0
    while (points.length < 240) {
      let best = 0.19,
        next = -1
      for (let b = -1; b <= 1; b++) {
        for (let a = -1; a <= 1; a++) {
          const k = at + a + b * cols
          if (visited[k] || contour[k] < 0.2) continue
          const alignment = (a * dx + b * dy) / Math.hypot(a, b)
          const score = contour[k] + 0.34 * alignment
          if (score > best) {
            best = score
            next = k
          }
        }
      }
      if (next < 0) break
      const u = (next % cols) - (at % cols)
      const v = Math.floor(next / cols) - Math.floor(at / cols)
      const length = Math.hypot(u, v)
      dx = u / length
      dy = v / length
      // Suppress parallel tracks through the thickness of one contour.
      for (const j of [-1, 1]) visited[at + j * (u * cols - v)] = 1
      visited[next] = 1
      points.push(next)
      at = next
    }
    return points
  }
  const lines = []
  for (const start of starts) {
    if (visited[start]) continue
    visited[start] = 1
    const line = [...walk(start).reverse(), start, ...walk(start)]
    if (line.length < 5) continue
    const rank = line.reduce((score, i) => score + contour[i] * (1 + 1.6 * focus[i]), 0)
    lines.push({ line, rank })
  }
  const dark: Stroke[] = [],
    light: Stroke[] = []
  const budget = Math.round(detail * limit)
  for (const { line } of lines.sort((a, b) => b.rank - a.rank).slice(0, budget)) {
    const shadow: Point[] = [],
      highlight: Point[] = []
    let contrast = 0,
      density = 0
    for (const [j, i] of line.entries()) {
      const a = line[Math.max(0, j - 2)],
        b = line[Math.min(line.length - 1, j + 2)]
      const dx = (b % cols) - (a % cols),
        dy = Math.floor(b / cols) - Math.floor(a / cols)
      const length = Math.max(1, Math.hypot(dx, dy))
      const nx = -dy / length,
        ny = dx / length
      const offset = Math.round(2 * ny) * cols + Math.round(2 * nx)
      const diff = luma[i + offset] - luma[i - offset]
      const sign = Math.sign(diff)
      const x = 2 * (i % cols) + 1,
        y = 2 * Math.floor(i / cols) + 1
      // Deposit just inside the dark side and open a fine slit on the
      // bright side. Taper both ends so short marks don't land as blobs.
      const taper = j === 0 || j === line.length - 1 ? 0.55 : 1
      const inset = sign * Math.min(2, Math.abs(diff) * 6)
      shadow.push([snap(x - nx * inset), snap(y - ny * inset), taper])
      highlight.push([snap(x + nx * sign * 2.7), snap(y + ny * sign * 2.7), taper])
      contrast += Math.abs(diff)
      density += 1 - Math.min(luma[i], luma[i - offset], luma[i + offset])
    }
    contrast /= line.length
    density /= line.length
    if (density < 0.055) continue
    const pressure = (0.14 + 0.53 * texture) * density
    dark.push({ tool: 'finger', action: 'pour', radius: 2.65, pressure, points: shadow })
    if (contrast > 0.21)
      light.push({ tool: 'finger', action: 'lift', radius: 1.85, pressure: contrast * 0.58, points: highlight })
  }
  return { dark, light }
}

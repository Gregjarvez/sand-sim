import { toolFor } from './changer.ts'
import { gestures } from './gesture.ts'
import { grains, bareSeed } from './grains.ts'
import { mineral } from './mineral.ts'
import { height, width, randomSource, type Stroke, type Point } from './sand.ts'
import type { Material } from './film.ts'

export const cols = width / 4,
  rows = height / 4
export type PhotoOptions = {
  detail: number
  contrast: number
  texture: number
  relief: number
  passes: number
  material: Material
}
const clamp = (v: number) => Math.max(0, Math.min(1, v))

// The analysis grid averages 4x4 glass pixels, enough to suppress single
// grains while retaining narrow highlights. Match optical depth, not RGB.
export function interpret(pixels: Uint8ClampedArray, options: PhotoOptions) {
  if (pixels.length !== cols * rows * 4) throw Error('Invalid image size')
  const luma = Float32Array.from(
    { length: cols * rows },
    (_, i) => (0.2126 * pixels[i * 4] + 0.7152 * pixels[i * 4 + 1] + 0.0722 * pixels[i * 4 + 2]) / 255,
  )
  const extinction = mineral[options.material].extinction[1]
  const edges = new Float32Array(luma.length)
  const target = luma.map((v, i) => {
    const x = i % cols,
      y = Math.floor(i / cols)
    const neighbours =
      (luma[x ? i - 1 : i] +
        luma[x < cols - 1 ? i + 1 : i] +
        luma[y ? i - cols : i] +
        luma[y < rows - 1 ? i + cols : i]) /
      4
    edges[i] = Math.abs(v - neighbours)
    // Preserve white margins when a portrait fits inside the wider pane.
    if (v === 1) return 0
    const light = clamp(0.5 + (v - 0.5) * options.contrast + (v - neighbours) * options.texture) ** 1.35
    return -Math.log(0.025 + 0.975 * light) / extinction
  })
  const bed = grains(width, height, bareSeed())
  const strokes: Stroke[] = []
  const measured = new Float32Array(target.length)
  const errors: number[] = []
  function measure() {
    measured.fill(0)
    for (let y = 0; y < height; y++) {
      const row = (y >> 2) * cols
      for (let x = 0; x < width; x++) measured[row + (x >> 2)] += bed.coverage[y * width + x] / 4096
    }
    let error = 0
    for (let i = 0; i < target.length; i++)
      error += Math.abs(Math.exp(-extinction * measured[i]) - Math.exp(-extinction * target[i]))
    errors.push(error / target.length)
  }
  function apply(batch: Stroke[]) {
    let lastX = 0,
      lastY = 0
    for (const s of gestures(batch).samples) {
      if (s.action === 'lift') bed.push(s.x, s.y, s.r, 0, 0, 'finger', s.touch, true)
      else bed.sprinkle(s.x, s.y, s.r, s.start ? 0 : Math.hypot(s.x - lastX, s.y - lastY), s.touch, s.attachment)
      lastX = s.x
      lastY = s.y
    }
    strokes.push(...batch)
    measure()
  }
  // Walk neighbouring patches of similar required flow. Keep following
  // the same heading until a contour turns or the correction changes sign.
  function layer(step: number, pass: number) {
    const w = Math.ceil(cols / step),
      h = Math.ceil(rows / step)
    const need = new Float32Array(w * h),
      priority = new Float32Array(w * h)
    const size = step * 4
    for (let i = 0; i < need.length; i++) {
      const x = (i % w) * step,
        y = Math.floor(i / w) * step
      let want = 0,
        have = 0,
        n = 0,
        edge = 0
      for (let v = y; v < Math.min(y + step, rows); v++)
        for (let u = x; u < Math.min(x + step, cols); u++) {
          const k = v * cols + u
          want += target[k]
          have += measured[k]
          edge += edges[k]
          n++
        }
      want /= n
      have /= n
      const diff = want - have
      const change = Math.abs(Math.exp(-extinction * want) - Math.exp(-extinction * have))
      if (change < (pass === 0 ? 0.02 : 0.045 + (0.1 - options.detail * 0.09) / step) || Math.abs(diff) < 0.045)
        continue
      priority[i] = change * (1 + (8 * edge) / n) * (want < 0.1 ? 1.7 : 1)
      need[i] = diff > 0 ? diff : diff / have
    }
    const random = randomSource(5172 + step)
    const paths: { stroke: Stroke; rank: number }[] = []
    for (let i = 0; i < need.length; i++) {
      if (!need[i]) continue
      const points: Point[] = []
      const lift = need[i] < 0
      let at = i,
        dx = pass % 2 ? 0 : 1,
        dy = 1 - dx,
        total = 0,
        rank = 0
      while (at >= 0) {
        const x = at % w,
          y = Math.floor(at / w)
        points.push([
          Math.min(width - 2, x * size + size * (0.42 + 0.16 * random())),
          Math.min(height - 2, y * size + size * (0.42 + 0.16 * random())),
        ])
        const value = need[at]
        total += Math.abs(value)
        rank += priority[at]
        need[at] = 0
        let best = Infinity,
          next = -1
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            if (x + a < 0 || x + a >= w || y + b < 0 || y + b >= h) continue
            const k = at + a + b * w
            const ratio = need[k] / value
            if (!(ratio > 0.52 && ratio < 1.9)) continue
            const cost = Math.abs(1 - ratio) + 0.27 * ((dx - a) ** 2 + (dy - b) ** 2) + 0.18 * Math.abs(a * b)
            if (cost < best) {
              best = cost
              next = k
            }
          }
        dx = (next % w) - x
        dy = Math.floor(next / w) - y
        at = next
      }
      const tap = points.length === 1
      const radius = size * (lift ? 0.72 : pass === 0 ? 1.23 : 1.04)
      const mean = total / points.length
      const pressure = lift ? (tap ? mean : 1 - (1 - mean) ** 0.12) : (mean * size) / (4.2 * radius)
      const stroke: Stroke = {
        action: lift ? 'lift' : 'pour',
        tool: 'finger',
        radius,
        pressure: clamp(pressure),
        points,
      }
      paths.push({ stroke, rank: rank / Math.sqrt(points.length) })
    }
    // A finite detail budget keeps busy photographs playable. Strong,
    // connected edges take precedence over isolated low-contrast noise.
    const limit = Math.round(120 + options.detail * (pass === 3 ? 880 : 400))
    const selected = paths
      .sort((a, b) => b.rank - a.rank)
      .slice(0, limit)
      .map((p) => p.stroke)
    // Finish a tool's work across the layer before visiting the rack.
    const batches = new Map<string, Stroke[]>()
    for (const stroke of selected) {
      const tool = toolFor(stroke)
      if (!batches.has(tool)) batches.set(tool, [])
      batches.get(tool)!.push(stroke)
    }
    const batch: Stroke[] = []
    for (const group of batches.values()) batch.push(...route(group, batch.at(-1) ?? strokes.at(-1)))
    apply(batch)
  }
  for (let pass = 0; pass <= options.passes; pass++) layer(Math.max(1, 8 >> pass), pass)
  // Reserve relief for small bright flecks against dark textured material.
  // Space the deposits so a continuous light edge cannot turn into a wall.
  const accents: Stroke[] = []
  if (options.relief > 0) {
    const candidates = []
    // Bias relief toward foreground details. The upper part of a photo
    // tends to contain distant silhouettes where clumps obscure fine lines.
    for (let i = Math.floor(rows * 0.53) * cols; i < target.length - cols * 5; i++) {
      const x = i % cols
      if (x < 5 || x >= cols - 5 || measured[i] < 0.48 || edges[i] < 0.032) continue
      const prominence = luma[i] - (luma[i - 2] + luma[i + 2] + luma[i - 2 * cols] + luma[i + 2 * cols]) / 4
      // A broad light patch beside a solid bank is a better place for
      // relief than a thin alternating pattern (hair, needles or lettering).
      if (prominence < 0.05 || luma[i] > 0.79) continue
      let bright = 0,
        dark = 0
      for (let v = -5; v <= 5; v++)
        for (let u = -5; u <= 5; u++) {
          const value = luma[i + v * cols + u]
          if (value > 0.85) bright++
          if (value < 0.35) dark++
        }
      if (dark >= 45 && bright >= 16)
        candidates.push({ i, prominence, score: prominence * (i / target.length) ** 3 })
    }
    for (const { i, prominence } of candidates.sort((a, b) => b.score - a.score)) {
      const x = (i % cols) * 4 + 2,
        y = Math.floor(i / cols) * 4 + 2
      if (accents.some(({ points: [[u, v]] }) => Math.hypot(x - u, y - v) < 14)) continue
      accents.push({
        action: 'pour',
        tool: 'finger',
        clump: true,
        radius: 5 + Math.sqrt(options.relief) * Math.min(16, prominence * 56),
        pressure: 0.68,
        points: [[x, y]],
      })
      if (accents.length >= Math.ceil(options.relief * 115)) break
    }
  }
  return { strokes: strokes.concat(route(accents, strokes.at(-1))), errors }
}

// Route each pass before simulating it so the preview and replay use the
// same stream of random grains. Prefer a nearby stroke with the same tool.
function route(remaining: Stroke[], previous?: Stroke) {
  const ordered: Stroke[] = []
  while (remaining.length) {
    const [x, y] = previous?.points.at(-1) ?? [0, 0]
    let best = Infinity,
      index = 0,
      reverse = false
    for (let j = 0; j < remaining.length; j++) {
      const { points, action } = remaining[j]
      for (let side = 0; side < 2; side++) {
        const [u, v] = points[side ? points.length - 1 : 0]
        const cost = (x - u) ** 2 + (y - v) ** 2 + (action === previous?.action ? 0 : 120 ** 2)
        if (cost < best) {
          best = cost
          index = j
          reverse = !!side
        }
      }
    }
    previous = remaining.splice(index, 1)[0]
    if (reverse) previous.points.reverse()
    ordered.push(previous)
  }
  return ordered
}

import type { CreateEngine, Shot } from './contract.ts'
import { pose } from './motion.ts'

function rgb(c: string) {
  return [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))
}

/** A lightweight relief renderer for thumbnails and machines without WebGPU.
 * Stamp swept grooves into a height field, then light its noisy surface. */
export const createSurface: CreateEngine = async (canvas) => {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error('Canvas is unavailable')
  const { width: w, height: h } = canvas
  const frame = ctx.createImageData(w, h)
  const color = new Uint8ClampedArray(frame.data.length)
  const height = new Float32Array(w * h)
  let key = '',
    step = 0,
    R = 0,
    lx = 0,
    ly = 0
  let start = 0,
    end = 0

  function prepare(s: Shot) {
    R = 0.47 * s.zoom * Math.min(w, h)
    lx = Math.cos((s.light * Math.PI) / 180)
    ly = Math.sin((s.light * Math.PI) / 180)
    step = 0
    height.fill(0)
    let state = s.seed
    const rand = () => ((state = (Math.imul(state, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
    const a = rgb(s.sand),
      b = rgb(s.accent)
    start = Math.max(0, Math.floor(h / 2 - R)) * w
    end = Math.min(h, Math.ceil(h / 2 + R)) * w
    for (let i = 0; i < w * h; i++) {
      const x = ((i % w) - w / 2) / R,
        y = (Math.floor(i / w) - h / 2) / R
      const r = Math.sqrt(x * x + y * y)
      const j = i * 4
      color[j + 3] = 255
      if (r > 1) {
        let v = 23 - 8 * r + 5 * rand()
        if (r < 1.045) {
          const t = (r - 1) / 0.045
          v =
            (38 + 145 * Math.pow(Math.abs(x * lx + y * ly) / r, 8)) *
            (0.52 + 0.25 * rand() + (t < 0.14 || t > 0.89 ? 0.6 : 0))
        } else if (r < 1.12) v *= (r - 1.045) / 0.075
        color[j] = v * 1.08
        color[j + 1] = v * 1.03
        color[j + 2] = v
        continue
      }
      const mix = x + (rand() - 0.5) * 0.02 > 0 ? s.mix : 0
      const sparkle = rand()
      const value =
        (0.99 +
          (0.23 + s.coarseness * 0.34) * (rand() - rand()) +
          (sparkle > 0.988 ? 0.5 : sparkle < 0.045 ? -0.29 : 0)) *
        (1 + 0.085 * (x * lx + y * ly) - 0.125 * r * r - 0.45 * Math.exp((r - 1) * 58))
      for (let c = 0; c < 3; c++) color[j + c] = (a[c] + (b[c] - a[c]) * mix) * value
    }
  }

  // Write a trough and raise a low lip on either side.
  function press(x: number, y: number, radius: number, depth: number) {
    const span = 1.65 * radius
    const minX = Math.max(0, Math.floor(x - span)),
      maxX = Math.min(w - 1, x + span)
    for (let v = Math.max(0, Math.floor(y - span)); v <= Math.min(h - 1, y + span); v++) {
      for (let u = minX; u <= maxX; u++) {
        const d = Math.sqrt((u - x) ** 2 + (v - y) ** 2) / radius
        if (d >= 1.65) continue
        const i = u + v * w
        if (d < 1) height[i] = Math.min(height[i], (d * d - 1) * depth)
        else if (height[i] >= 0) height[i] = Math.max(height[i], (1 - Math.abs(d - 1.24) / 0.41) * depth * 0.29)
      }
    }
  }

  function draw(s: Shot, seconds: number, tool: boolean) {
    const p = pose(s, seconds)
    const r = Math.max(0.85, R * p.radius)
    for (let tooth = 0; tooth < s.teeth; tooth++) {
      const d = (tooth - (s.teeth - 1) / 2) * p.pitch
      const x = w / 2 + R * (p.x + Math.cos(p.angle) * d)
      const y = h / 2 + R * (p.y + Math.sin(p.angle) * d)
      if (!tool) {
        if (s.depth) press(x, y, r, r * s.depth * 0.93)
        continue
      }
      ctx!.save()
      ctx!.translate(x, y)
      ctx!.rotate(Math.atan2(ly, lx) + Math.PI / 2)
      ctx!.shadowBlur = r * 0.68
      ctx!.shadowColor = '#1d0c00dc'
      ctx!.shadowOffsetX = -r * 0.64 * lx
      ctx!.shadowOffsetY = -r * 0.64 * ly
      const metal = ctx!.createRadialGradient(-r * 0.25, -r * 0.6, 0, 0, 0, r)
      const stops = [
        '#fff',
        '#effbff',
        '#a7a8a5',
        '#404046',
        '#111115',
        '#776550',
        '#e3cfac',
        '#504535',
        '#181516',
        '#f8f1e3',
      ]
      stops.forEach((c, i) => metal.addColorStop(i / (stops.length - 1), c))
      ctx!.fillStyle = metal
      ctx!.beginPath()
      ctx!.arc(0, 0, r, 0, Math.PI * 2)
      ctx!.fill()
      ctx!.restore()
    }
  }

  return {
    name: 'Relief',
    grains: 0,
    async render(s, seconds) {
      const id = JSON.stringify(s)
      // Use the same sampling lattice for random access and playback.
      const rate = Math.max(120, Math.ceil((720 * s.turns) / s.duration))
      const target = Math.floor((seconds + 0.75) * rate)
      if (id !== key || step > target + 1) {
        prepare(s)
        key = id
      }
      while (step <= target) draw(s, step++ / rate - 0.75, false)
      const out = frame.data
      out.set(color)
      for (let i = Math.max(w, start); i < Math.min(end, w * (h - 1)); i++) {
        if (!height[i]) continue
        const dx = (height[i + 1] - height[i - 1]) * 0.5
        const dy = (height[i + w] - height[i - w]) * 0.5
        const light = (0.98 - 0.85 * (dx * lx + dy * ly)) / Math.sqrt(1 + 0.54 * (dx * dx + dy * dy))
        const gain = Math.max(0.27, light) * (1 + Math.min(0, height[i] / R) * 6)
        const j = i * 4
        out[j] *= gain
        out[j + 1] *= gain
        out[j + 2] *= gain
      }
      ctx.putImageData(frame, 0, 0)
      draw(s, seconds, true)
    },
    dispose() {
      key = ''
    },
  }
}

// Keep the same camera track as the granular renderer, including the portions
// of the bed that scroll off screen and return later in the shot.
export const createRelief: CreateEngine = async (canvas) => {
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw Error('Canvas is unavailable')
  const { width, height } = canvas
  const side = Math.min(width, height)
  const bed = document.createElement('canvas')
  bed.width = bed.height = Math.min(1440, Math.ceil(side * 1.6))
  const surface = await createSurface(bed)
  return {
    name: surface.name,
    grains: 0,
    async render(s, seconds) {
      await surface.render({ ...s, zoom: 1 }, seconds)
      const { x, y, radius, pitch } = pose(s, seconds)
      const span = s.zoom * side
      const follow = Math.min(span, Math.max(0, span - side) / (1 - radius - ((s.teeth - 1) * pitch) / 2)) * 0.47
      ctx.fillStyle = '#10100e'
      ctx.fillRect(0, 0, width, height)
      ctx.drawImage(bed, (width - span) / 2 - x * follow, (height - span) / 2 - y * follow, span, span)
    },
    dispose() {
      surface.dispose()
      bed.width = bed.height = 0
    },
  }
}

import { warmLight, type Backlight } from './backlight.ts'
import type { Tip } from './tips.ts'
import { grains, type Contact } from './grains.ts'
import { cell, type initialSand } from './pour.ts'
import type { Material } from './material.ts'
import { layerOrder, mineral } from './mineral.ts'
import { planarLight } from './planarLight.ts'
import { evenLight, panelAt, poolAt, rollOff, type GlowField } from './localLight.ts'

const warmth = [133, 101, 64]
// The glass, wider than it is deep, seen from its long near side.
export const width = 1360,
  height = 924
export type Grip = 'stream' | 'throw'
export type Point = [number, number, number?]
export type Stroke = {
  action?: 'pour' | 'lift'
  material?: Material
  clump?: boolean
  // How the sand leaves the hand. A stream falls from a closed fist and
  // piles to a firm edge. A throw lands in streaks along its path. Without
  // one the sand is sifted evenly through the nozzle.
  grip?: Grip
  points: Point[]
  radius: number
  tool: Contact
  tip?: Tip
  speed?: number
  pressure?: number
  hold?: number
  // Keyframes at equal intervals of arc length. The blade's long axis is measured in radians from +X.
  expression?: {
    pressure?: number[]
    angle?: number[]
    skew?: number
    // Keep sand rolling in front of the blade instead of spilling past its ends.
    gather?: boolean
    // Scrape with the thin lip. Without it the blade wears its rounded felt edge.
    lip?: boolean
    // Spacing between successive releases, in radii.
    pitch?: number
    // Multipliers of the local width and cruise speed respectively.
    aperture?: number[]
    pace?: number[]
  }
}
// Move a drawing composed for another tray onto this one. Contacts keep
// their proportions, down to the narrowest a fingertip can draw.
export function place(strokes: Stroke[], scale: number, dx: number, dy: number): Stroke[] {
  return strokes.map((stroke) => ({
    ...stroke,
    radius: Math.max(3.4, stroke.radius * scale),
    points: stroke.points.map(([x, y, w]) =>
      w === undefined ? [x * scale + dx, y * scale + dy] : [x * scale + dx, y * scale + dy, w],
    ),
  }))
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

type Surface = Pick<ReturnType<typeof grains>, 'coverage' | 'loads' | 'layers' | 'bounds'>

// Optical depth comes from the live grains. The narrow kernel resolves
// individual grains, the wider one scatters light into the sides of piles.
function illuminate(bed: Surface) {
  const ctx = surface(width, height)
  const image = ctx.createImageData(width, height)
  const rgb = image.data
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
  const cols = width / cell
  const rows = height / cell
  const relief = new Float32Array(cols * rows)
  let lighting: ReturnType<typeof planarLight>
  try {
    lighting = planarLight(ctx, bed.coverage, relief, grain, lamp)
  } catch {
    // A Canvas-only browser can still render the entire bed.
  }
  // A whole scanline shares two rows of the coarser height field.
  // Interpolate vertically once per tile and reuse the horizontal weights.
  const scan = new Float64Array(cols)
  const column = new Uint16Array(width)
  const fraction = new Float32Array(width)
  for (let x = 0; x < width; x++) {
    const u = Math.min(cols - 1, Math.max(0, (x + 0.5) / cell - 0.5))
    column[x] = Math.min(cols - 2, Math.floor(u))
    fraction[x] = u - column[x]
  }
  function banks(x0: number, y0: number, x1: number, y1: number) {
    const load = bed.loads
    const startX = Math.max(0, Math.floor(x0 / cell) - 1)
    const endX = Math.min(cols, Math.ceil(x1 / cell) + 1)
    const endY = Math.min(rows, Math.ceil(y1 / cell) + 1)
    for (let y = Math.max(0, Math.floor(y0 / cell) - 1); y < endY; y++) {
      for (let x = startX; x < endX; x++) {
        const i = y * cols + x
        const a = x > 0 && y > 0 ? load[i - cols - 1] : load[i]
        const b = x + 1 < cols && y + 1 < rows ? load[i + cols + 1] : load[i]
        const back = x >= 2 && y >= 1 ? load[i - cols - 2] : a
        const slope = (b - a) / (56 + a + b)
        const shadow = Math.max(0, a - load[i] - 15, back - load[i] - 36)
        relief[i] = 43 * slope - (25 * shadow) / (shadow + 52)
      }
    }
  }
  let previous: Material | undefined
  let previousLight: Backlight | undefined
  let previousGlow: GlowField | undefined
  function paint(material: Material = 'river', backlight = warmLight, glow = evenLight) {
    const area = bed.bounds()
    // Local light changes every frame, and everywhere at once.
    const { left, top, right, bottom } =
      previous === material && previousLight === backlight && previousGlow === glow && glow === evenLight
        ? area : { left: 0, top: 0, right: width, bottom: height }
    previous = material
    previousLight = backlight
    previousGlow = glow
    if (right <= left) return
    const fallback = mineral[material]
    const mass = bed.coverage
    // Pad for the two-cell shadow lookup plus interpolation.
    let x0 = Math.max(0, left - 4 * cell),
      y0 = Math.max(0, top - 4 * cell)
    let x1 = Math.min(width, right + 4 * cell),
      y1 = Math.min(height, bottom + 4 * cell)
    banks(x0, y0, x1, y1)
    if (lighting) {
      try {
        if (lighting.draw(material, backlight, bed.layers, glow)) {
          scatter()
          return
        }
      } catch {
        // A shader or device failure must not discard the live drawing.
      }
      lighting.dispose()
      lighting = undefined
      x0 = y0 = 0
      x1 = width
      y1 = height
    }
    const mixed = { extinction: [0, 0, 0], bed: [0, 0, 0], facet: [0, 0, 0], sparkle: 0 }
    const looks = layerOrder.map(kind => mineral[kind])
    const first = column[x0]
    const last = column[x1 - 1] + 1
    for (let y = y0; y < y1; y++) {
      const v = Math.min(rows - 1, Math.max(0, (y + 0.5) / cell - 0.5))
      const row = Math.min(rows - 2, Math.floor(v))
      const g = v - row
      for (let k = first; k <= last; k++) {
        const j = row * cols + k
        scan[k] = (1 - g) * relief[j] + g * relief[j + cols]
      }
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
        const k = column[x]
        const f = fraction[x]
        const bank = (1 - f) * scan[k] + f * scan[k + 1]
        // Apply the same scattering footprint to each mineral. The residual
        // belongs to unpinned strokes that still follow the film setting.
        if (bed.layers.length && d > 0) {
          mixed.extinction.fill(0)
          mixed.bed.fill(0)
          mixed.facet.fill(0)
          mixed.sparkle = 0
          let remaining = 1
          for (let n = 0; n <= bed.layers.length; n++) {
            const m = bed.layers[n]
            if (!m && n < bed.layers.length) continue
            const weight = m ? (m[i] * 0.246 +
              (m[a] + m[b] + m[i + above] + m[i + below]) * 0.086 +
              (m[a + above] + m[b + above] + m[a + below] + m[b + below]) * 0.059 +
              (m[i - dx] + m[i - dy] + m[i + dx] + m[i + dy]) * 0.0435) / d : remaining
            remaining -= weight
            const look = m ? looks[n] : fallback
            for (let c = 0; c < 3; c++) {
              mixed.extinction[c] += weight * look.extinction[c]
              mixed.bed[c] += weight * look.bed[c]
              mixed.facet[c] += weight * look.facet[c]
            }
            mixed.sparkle += weight * look.sparkle
          }
        }
        const { extinction, facet, bed: base, sparkle } = bed.layers.length && d > 0 ? mixed : fallback
        const glint = sparkle * 113 * highlight * highlight * highlight
        const reflected = diffuse * (12 + bank + 17 * slope + 15 * fleck + glint)
        const light = lamp[i] * (1 - 0.13 * Math.max(0, -slope) + Math.min(0, bank) * 0.004)
        const z = grain[i] + reflected
        const j = i * 4
        rgb[j] =
          24 +
          (base[0] - 24) * diffuse +
          z * facet[0] +
          backlight[0] * light * attenuation[Math.min(8191, (d * extinction[0]) | 0)]
        rgb[j + 1] =
          12 +
          (base[1] - 12) * diffuse +
          z * facet[1] +
          backlight[1] * light * attenuation[Math.min(8191, (d * extinction[1]) | 0)]
        rgb[j + 2] =
          7 +
          (base[2] - 7) * diffuse +
          z * facet[2] +
          backlight[2] * light * attenuation[Math.min(8191, (d * extinction[2]) | 0)]
        if (glow !== evenLight) {
          // The lamp warms the sand's surface; the panel scales what the
          // glass passes, rolling off before white.
          const work = poolAt(glow.lamp, x, y) * diffuse
          const panel = panelAt(glow, x + 0.5, y + 0.5)
          for (let c = 0; c < 3; c++) {
            const through = backlight[c] * light * attenuation[Math.min(8191, (d * extinction[c]) | 0)]
            const surface = rgb[j + c] - through + warmth[c] * work
            rgb[j + c] = 255 * rollOff((surface + through) / 255, (surface + through * panel) / 255)
          }
        }
        rgb[j + 3] = 255
      }
    }
    ctx.putImageData(image, 0, 0, x0, y0, x1 - x0, y1 - y0)
    scatter()
  }
  return { canvas: ctx.canvas, halo, paint, dispose: () => lighting?.dispose() }
}

// A storyboard uses river sand throughout. Transfer the two measured
// fields for each reveal while the worker keeps the actual grains and
// random state for the next picture.
export type RiverSurface = Pick<Surface, 'coverage' | 'loads'>
export function riverProof() {
  const coverage = new Int32Array(width * height), loads = new Uint32Array(width * height / (cell * cell))
  const { canvas, paint, dispose } = illuminate({
    coverage, loads, layers: [], bounds: () => ({ left: 0, top: 0, right: width, bottom: height }),
  })
  return {
    dispose,
    render(field: RiverSurface) {
      coverage.set(field.coverage)
      loads.set(field.loads)
      paint()
      return canvas
    },
  }
}

export function sand(seed?: ReturnType<typeof initialSand>) {
  const bed = grains(width, height, seed)
  const { paint, ...light } = illuminate(bed)
  return {
    ...light,
    get composition() { return bed.composition },
    get grainCount() { return bed.count },
    get lifted() { return bed.lifted },
    sprinkle: bed.sprinkle,
    reset: bed.reset,
    push: bed.push,
    deposit: bed.deposit,
    paint: (material: Material, light: Backlight, time: number, glow?: GlowField) =>
      bed.expose(time, () => paint(material, light, glow)),
  }
}

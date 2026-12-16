import type { Region } from '../ai/contract.ts'
import type { Material } from '../tools/film.ts'
import { pigment } from '../sand/mineral.ts'

// Project away the grey axis. The angle between the remaining vectors
// compares hue independently of how light or dark a sample is.
function chroma(r: number, g: number, b: number) {
  const x = r - (g + b) / 2
  const y = Math.sqrt(3) * (g - b) / 2
  return { x, y, strength: Math.hypot(x, y) }
}

// One small feature can earn a second sand. Its hue should be consistent
// across the subject and uncommon in the area immediately surrounding it.
export function chooseAccent(pixels: Uint8ClampedArray, cols: number, regions: Region[], base: Material) {
  const rows = pixels.length / (4 * cols)
  let best = 0.4
  let accent: { material: Material; region: Region; contains: (i: number) => boolean } | undefined
  for (const region of regions) {
    const { material, radius } = region
    // A radius of 15% covers about a tenth of the glass. Skip larger
    // subjects entirely to avoid drawing a coloured disc through them.
    if (!material || material === base || radius > 15) continue
    const sand = chroma(...pigment[material])
    if (sand.strength < 0.25 * Math.max(...pigment[material])) continue
    const cx = region.x * cols / 100, cy = region.y * rows / 100, r = radius * cols / 100
    const distance = (u: number, v: number) => (u + 0.5 - cx) ** 2 + (v + 0.5 - cy) ** 2
    const matches = (i: number, minimum: number) => {
      const p = chroma(pixels[4 * i], pixels[4 * i + 1], pixels[4 * i + 2])
      return p.strength >= minimum && sand.x * p.x + sand.y * p.y > 0.85 * sand.strength * p.strength
    }
    const outer = 1.5 * r
    let inside = 0, outside = 0, feature = 0, surround = 0
    for (let v = Math.max(0, Math.floor(cy - outer)); v < Math.min(rows, cy + outer); v++) {
      for (let u = Math.max(0, Math.floor(cx - outer)); u < Math.min(cols, cx + outer); u++) {
        const d = distance(u, v)
        // Require vivid colour in the core. Count even a shaded version
        // of the same hue in the ring so a simple shadow cannot qualify.
        if (d < (0.8 * r) ** 2) {
          inside++
          if (matches(v * cols + u, 40)) feature++
        } else if (d > r * r && d <= outer * outer) {
          outside++
          if (matches(v * cols + u, 12)) surround++
        }
      }
    }
    const score = feature / inside - surround / outside
    if (feature <= inside / 2 || score <= best) continue
    best = score
    accent = {
      material,
      region,
      contains: i => distance(i % cols, Math.floor(i / cols)) <= r * r && matches(i, 40),
    }
  }
  return accent
}

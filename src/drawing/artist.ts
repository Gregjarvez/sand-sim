import type { Point, Stroke } from '../sand/sand.ts'

// Pressure follows distance along the mark. A new drawing can use the same
// gesture on a hand-authored curve or a densely sampled outline.
type Technique = Pick<Stroke, 'tool' | 'action' | 'tip' | 'grip'> & { speed: number; pressure: number[] }
const techniques = {
  dust: { tool: 'finger', action: 'pour', speed: 1.15, pressure: [0.025, 0.12, 0.08, 0.02] },
  sprinkle: { tool: 'finger', action: 'pour', speed: 0.85, pressure: [0.16, 0.4, 0.12, 0.34, 0.1] },
  pour: { tool: 'finger', action: 'pour', speed: 0.52, pressure: [0.48, 0.78, 0.8, 0.4] },
  whip: {
    tool: 'finger', action: 'pour', grip: 'stream', speed: 1.6,
    pressure: [0, 0.58, 0.78, 0.88, 0.82, 0.74, 0.66, 0.49, 0],
  },
  cast: {
    tool: 'finger', action: 'pour', grip: 'throw', speed: 1.85,
    pressure: [0.04, 0.48, 0.44, 0.32, 0.19, 0.08, 0],
  },
  beads: {
    tool: 'finger', action: 'pour', grip: 'stream', speed: 0.12,
    pressure: [0.82, 1, 0.84, 0.9, 0.62],
  },
  gather: { tool: 'palm', speed: 1.4, pressure: [0.12, 0.9, 1, 1, 1, 0.76] },
  curl: { tool: 'palm', speed: 1.1, pressure: [0.55, 1, 1, 1, 0.55] },
  pluck: { tool: 'finger', speed: 1.8, pressure: [0.8, 1, 1, 0.96, 0.82, 0.06] },
  dab: { tool: 'finger', action: 'pour', speed: 0.3, pressure: [0.76, 0.16] },
  sweep: { tool: 'palm', speed: 1.45, pressure: [0.86, 1, 1, 0.92] },
  bank: { tool: 'palm', speed: 0.35, pressure: [0.54, 0.94, 1, 1] },
  carve: { tool: 'finger', speed: 0.42, pressure: [0.78, 1, 1, 0.68] },
  feather: { tool: 'blend', speed: 0.38, pressure: [0.52, 0.32, 0.12, 0.02] },
  smudge: { tool: 'blend', speed: 0.58, pressure: [0.48, 0.76, 0.47] },
  comb: { tool: 'finger', tip: 'rake', speed: 0.65, pressure: [0.58, 1, 0.94, 0.36] },
  flick: { tool: 'finger', speed: 1.9, pressure: [1, 0.9, 0.5, 0.08] },
} satisfies Record<string, Technique>

export type TechniqueName = keyof typeof techniques
export const techniqueWidths: Record<TechniqueName, number> = {
  dust: 170, sprinkle: 66, pour: 36, whip: 88, cast: 200, beads: 22, dab: 24, sweep: 150, bank: 94,
  gather: 172, curl: 76, pluck: 26, carve: 14, feather: 80, smudge: 110, comb: 44, flick: 20,
}
export type ArtistOptions = Pick<Stroke, 'speed' | 'hold' | 'material'> & {
  pressure?: number | number[]
  // Roll the blade away from the path normal. Change sign to bank the opposite edge.
  skew?: number
  // Scrape with the thin lip of a blade, or fold its felt edge over for soft
  // work. Left out, only a straight pass of even width uses the lip.
  lip?: boolean
  // Opening measured along a tapered silhouette, as a fraction of its peak width.
  aperture?: number[]
  // Absolute direction of the blade or rake bar, radians from the glass X axis.
  angle?: number | number[]
}

// A thin lip leaves a clean square cut on a straight pass. Through a turn
// or a taper it would scratch, so the rounded felt edge takes those.
function level(points: Point[]) {
  if (points.length < 2) return false
  const [x, y, width = 1] = points[0], [a, b] = points.at(-1)!
  const length = Math.hypot(a - x, b - y)
  return points.every(([u, v, w = 1]) => w === width && Math.abs((u - x) * (b - y) - (v - y) * (a - x)) < 2 * length)
}

export function artist(kind: TechniqueName, points: Point[], radius: number, options: ArtistOptions = {}): Stroke {
  const preset: Technique = techniques[kind]
  const { pressure = preset.pressure, angle, aperture, skew, lip = level(points), speed = preset.speed, ...rest } = options
  const profile = typeof pressure === 'number' ? [pressure] : pressure.slice()
  return {
    ...preset,
    ...rest,
    points,
    radius,
    speed,
    pressure: profile[0] ?? 1,
    expression: {
      pressure: profile,
      // Gather the sand early, then accelerate out of the turn. The gate
      // closes while the wrist still has room to follow through.
      ...(kind === 'whip' && {
        aperture: aperture?.slice() ?? [0, 0.08, 0.23, 0.41, 0.6, 0.77, 0.91, 0.99, 1, 0.95, 0.84, 0.69, 0.51, 0.32, 0.14, 0, 0],
        pace: [0.24, 0.36, 0.49, 0.73, 0.98, 1],
      }),
      // Scatter a handful in lanes, thinning the tail as the reach opens.
      ...(kind === 'cast' && {
        aperture: [0.32, 0.62, 0.89, 1, 1, 0.92, 0.84],
        pace: [0.32, 0.52, 0.86, 1, 1],
      }),
      // Pitch in radii. Keep the gate shut between successive pinches.
      ...(kind === 'beads' && { pitch: 5 }),
      ...(kind === 'carve' && aperture && { aperture: aperture.slice() }),
      ...(preset.tool === 'palm' && { lip: lip && kind !== 'curl' }),
      ...(kind === 'gather' && { gather: true, skew: skew ?? 0 }),
      ...(kind === 'curl' && { skew: skew ?? 0.65, aperture: [0.24, 0.68, 0.93, 1, 0.93, 0.68, 0.24] }),
      ...(kind === 'pluck' && {
        aperture: [0.62, 1, 0.91, 0.7, 0.39, 0.16, 0.05],
        pace: [0.18, 0.35, 0.85, 1, 1],
      }),
      angle: typeof angle === 'number' ? [angle] : angle?.slice(),
    },
  }
}

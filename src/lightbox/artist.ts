import type { Point, Stroke } from './sand.ts'

// Pressure follows distance along the mark. A new drawing can use the same
// gesture on a hand-authored curve or a densely sampled outline.
type Technique = Pick<Stroke, 'tool' | 'action' | 'tip'> & { speed: number; pressure: number[] }
const techniques = {
  dust: { tool: 'finger', action: 'pour', speed: 1.15, pressure: [0.025, 0.12, 0.08, 0.02] },
  sprinkle: { tool: 'finger', action: 'pour', speed: 0.85, pressure: [0.16, 0.4, 0.12, 0.34, 0.1] },
  pour: { tool: 'finger', action: 'pour', speed: 0.52, pressure: [0.48, 0.78, 0.8, 0.4] },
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
  dust: 170, sprinkle: 66, pour: 36, dab: 24, sweep: 150, bank: 94,
  carve: 14, feather: 80, smudge: 110, comb: 44, flick: 20,
}
export type ArtistOptions = Pick<Stroke, 'speed' | 'hold' | 'material'> & {
  pressure?: number | number[]
  // Absolute direction of the blade or rake bar, radians from the glass X axis.
  angle?: number | number[]
}

export function artist(kind: TechniqueName, points: Point[], radius: number, options: ArtistOptions = {}): Stroke {
  const preset: Technique = techniques[kind]
  const { pressure = preset.pressure, angle, speed = preset.speed, ...rest } = options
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
      angle: typeof angle === 'number' ? [angle] : angle?.slice(),
    },
  }
}

import { paris } from './examples/paris.ts'
import { river } from './examples/river.ts'
import { width, height, type Stroke, type Point } from '../sand/sand.ts'
import { tineRadius, tineSpacing, tips, tipWidth, type Tip } from '../sand/tips.ts'

export type Pattern = 'bloom' | 'river' | 'paris'
export type Recipe = { pattern: Pattern; tip: Tip; width: number; pressure: number }

// Two coprime frequencies draw the thirteen petals in one continuous pass.
export function bloom(): Stroke[] {
  const points: Point[] = []
  for (let i = 0; i <= 1800; i++) {
    const a = (Math.PI * i) / 900
    const x = 251 * Math.cos(2 * a) - 139 * Math.cos(11 * a)
    const y = 251 * Math.sin(2 * a) + 139 * Math.sin(11 * a)
    points.push([width / 2 + y, height / 2 - x])
  }
  return [{ tool: 'finger', radius: 7.2, points }]
}

const patterns = { bloom, river, paris }
export const firstDrawing: Recipe = { pattern: 'bloom', tip: 'stylus', width: tipWidth.stylus, pressure: 1 }

// A preset is saved with its actual points so old versions and other
// readers can still use the drawing. Only use valid editing metadata.
export function parseRecipe(value: unknown): Recipe | undefined {
  if (!value || typeof value !== 'object') return
  const { pattern, tip, width, pressure } = value as Recipe
  if (!Object.hasOwn(patterns, pattern) || !Object.hasOwn(tips, tip)) return
  if (
    !Number.isFinite(width) ||
    width < 4 ||
    width > 52 ||
    !Number.isFinite(pressure) ||
    pressure < 0.05 ||
    pressure > 1
  )
    return
  return { pattern, tip, width, pressure }
}
export function pattern(recipe: Recipe): Stroke[] {
  const strokes = patterns[recipe.pattern]()
  return strokes.map((s) => {
    const radius = Math.min(86, Math.max(2, (s.radius * recipe.width) / 14))
    const margin = recipe.tip === 'rake' ? Math.max(22, tineSpacing(radius) + tineRadius(radius)) : 22
    return {
      ...s,
      tip: recipe.tip,
      tool: recipe.tip === 'stylus' ? s.tool : 'finger',
      radius,
      pressure: (s.pressure ?? 1) * recipe.pressure,
      // The older landscape studies include sweeps beyond the edge.
      // Keep the spindle and the contact on the same side of the rim.
      points: s.points.map(([x, y, r = 1]): Point => [
        Math.max(margin, Math.min(width - margin, x)),
        Math.max(margin, Math.min(height - margin, y)),
        r,
      ]),
    }
  })
}

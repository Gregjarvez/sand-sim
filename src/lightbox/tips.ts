// One heading and one set of dimensions for the rake model, the planar
// contacts and the three-dimensional sweeps. Positions use glass pixels.
export const tips = { stylus: 'Stylus', ball: 'Ball', rake: 'Rake' } as const
export type Tip = keyof typeof tips
export const tipWidth: Record<Tip, number> = { stylus: 14, ball: 28, rake: 22 }
export const teeth = [-1, 0, 1] as const

export function tineSpacing(radius: number) {
  return Math.max(5, radius * 0.82)
}

export function tineRadius(radius: number) {
  return Math.min(16, Math.max(2.1, radius * 0.23))
}

export function tine(p: { x: number; y: number; r: number; heading: number }, index: number) {
  const d = index * tineSpacing(p.r)
  return { x: p.x - d * Math.sin(p.heading), y: p.y + d * Math.cos(p.heading), r: tineRadius(p.r) }
}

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

// How far each pouring tip spreads a loose fall, as a part of the radius of
// the mark, and how wide its mouth opens for that. The mouth is a little
// narrower than the sand that lands: grains fan out on the way down.
export const sprays = { micro: 0.32, precision: 0.395, gravel: 0.36, diffuser: 0.44 }
export type Nozzle = keyof typeof sprays | 'suction'
const mouths: Record<Nozzle, [share: number, least: number, most: number]> = {
  micro: [0.5, 1.2, 3],
  precision: [0.36, 3, 9],
  // A lump has to fit through the chute in one piece.
  gravel: [1, 7, 24],
  diffuser: [0.3, 12, 42],
  // Air drags in grains from a little outside the rim.
  suction: [0.86, 2.6, 46],
}
export function mouthRadius(tool: Nozzle, radius: number) {
  const [share, least, most] = mouths[tool]
  return Math.min(most, Math.max(least, radius * share))
}

// The sweep blade has three ways to touch the glass: its thin lip, a felt
// edge with round ends folded over it, and a round felt pad for plain marks.
export type Edge = 'lip' | 'felt' | 'pad'
export function bladeFace(s: { tool: string; angle?: number; lip?: boolean }): Edge | undefined {
  if (s.tool !== 'palm') return
  return s.angle === undefined ? 'pad' : s.lip ? 'lip' : 'felt'
}

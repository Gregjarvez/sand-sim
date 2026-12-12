import type { gestures } from './gesture.ts'

// The camera frames a 1080 × 1920 table. Pen and hand positions are local
// to the inset glass, while the bowl is fixed to the table.
export const bowl = { x: 172, y: 68, radius: 150 } as const
// One scale for the arm bones and the gravitational drop, in pixels per mm.
export const scale = 2.36

export const materials = {
  quartz: 'Fine quartz',
  river: 'River sand',
  basalt: 'Crushed basalt',
} as const
export type Material = keyof typeof materials

// The grip controls are continuous in [0, 1]. In a fully cupped pose,
// the hand's target is the opening between the thumb and fingers.
export interface Scoop {
  blend: number
  curl: number
  tip: number
  // Pronate the forearm to rake the fingers through the supply bowl.
  gather?: number
  bowl?: number
  // During a throw the opening is placed at the release height in mm.
  height?: number
}

// Times are in seconds on the natural timeline. A fixed length film maps
// the complete timeline, including the pour and the final hold, to fit.
export interface FilmScore {
  material: Material
  duration: number
  firstContact: number
  samples: ReturnType<typeof gestures>['samples']
  // Position is the horizontal centre of the audible stream in the frame.
  prelude(t: number): { scoop: number; flow: number; impact: number; roll?: number; position?: number }
}

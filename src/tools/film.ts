import type { gestures } from './gesture.ts'
import { height, width } from '../sand/sand.ts'

// The flat picture is a 9:16 plate of the table, in table pixels. The glass
// is inset from its left and top. Pen and hand positions are local to the
// glass, while the bowl and the other objects are fixed to the table.
export const left = 76,
  top = 620,
  frameWidth = width + 2 * left,
  frameHeight = (frameWidth * 16) / 9
// The part of the plate a flat picture shows. A vertical film shows all of
// it. A landscape film shows its full width, centred on the glass, which
// trims a few millimetres off the far and near rails.
export function plateWindow(landscape = false) {
  if (!landscape) return { x: 0, y: 0, width: frameWidth, height: frameHeight }
  const h = (frameWidth * 9) / 16
  return { x: 0, y: top + height / 2 - h / 2, width: frameWidth, height: h }
}
// Objects were first placed on a 1080 pixel plate with the glass 280 from
// the top. They keep their places at the far corners of the tray.
export const shiftRight = frameWidth - 1080,
  shiftDown = top - 280
export const bowl = { x: 172, y: 68 + shiftDown, radius: 150 } as const
// Where the drawing tool waits off the tray, in glass pixels: beyond the
// long near side, to the right of the middle. Every reach starts and ends
// towards it.
export const home = { x: width - 275, y: height + 420 } as const
// One scale for lengths and the gravitational drop, in pixels per mm.
export const scale = 2.36

export const materials = {
  quartz: 'Fine quartz',
  river: 'River sand',
  basalt: 'Volcanic basalt',
  ivory: 'Ivory',
  marble: 'Marble',
  desert: 'Desert',
  coral: 'Coral',
  garnet: 'Garnet',
  gravel: 'Gravel',
  starry: 'Starry',
} as const
export type Material = keyof typeof materials

export const settings = {
  morning: 'Morning sun',
  rain: 'Rainy window',
  studio: 'Lamplight',
} as const
export type Setting = keyof typeof settings

export const trays = {
  walnut: 'Walnut',
  oak: 'White oak',
  brass: 'Brushed brass',
  ceramic: 'Ivory ceramic',
} as const
export type Tray = keyof typeof trays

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

// All cues use seconds on the natural timeline, including tool exchanges.
export interface FilmScore {
  refills?: import('./reservoir.ts').Refill[]
  clicks?: number[]
  scoutFinish?: number
  glances?: import('../robot/scout.ts').Glance[]
  metered?: boolean
  // The initial bed is independent of whether the opening pour is shown.
  bare?: boolean
  axes?: (t: number) => number[]
  material: Material
  duration: number
  firstContact: number
  samples: ReturnType<typeof gestures>['samples']
  // Position is the horizontal centre of the audible stream in the frame.
  prelude(t: number): { scoop: number; flow: number; impact: number; roll?: number; position?: number }
}

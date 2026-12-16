import type { Material } from '../sand/material.ts'
import { height, width } from '../sand/sand.ts'

// Which sands a photo is drawn with.
export const palettes = ['mono', 'auto', 'duo', 'natural', 'full'] as const
export type PhotoPalette = typeof palettes[number]

// A part of the photo to draw early or late, in percentages of the glass.
// It may pin one sand for a mixed palette. Older plans leave it out.
export type Region = {
  label: string
  x: number
  y: number
  radius: number
  order: 'early' | 'late' | 'natural'
  material?: Material | null
}

export function emphasis(x: number, y: number, region: Region) {
  const distance = Math.hypot(x - (width * region.x) / 100, y - (height * region.y) / 100)
  return Math.max(0, 1 - distance / ((region.radius * width) / 100))
}

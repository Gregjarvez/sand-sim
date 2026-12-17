import { materials, type Material } from '../../sand/material.ts'
import { pigment } from '../../sand/mineral.ts'

// Each sand in its own colour.
export const sandSwatches = Object.fromEntries(
  (Object.keys(materials) as Material[]).map((name) => [name, `rgb(${pigment[name].join(' ')})`]),
)

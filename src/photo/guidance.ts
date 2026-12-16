import { height, width } from '../sand/sand.ts'

// What the local AI sees in a fitted photo: where the subject is and its
// edges, registered at two glass pixels per sample.
export const aiCols = width / 2,
  aiRows = height / 2
export type Guidance = { focus: Float32Array; contour: Float32Array }

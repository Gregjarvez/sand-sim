import type { Material } from './film.ts'

// Relative extinction through a layer, diffuse reflectance of an opaque
// pile, and the colour of light reflected from individual facets. The
// underlying glass has the same colour for all three materials.
export const mineral = {
  quartz: {
    extinction: [0.57, 0.79, 1.04],
    bed: [38, 28, 20],
    facet: [1, 0.84, 0.64],
    sparkle: 0.74,
    pitch: 1.02,
  },
  river: {
    extinction: [0.68, 1.09, 1.69],
    bed: [24, 12, 7],
    facet: [1, 0.69, 0.39],
    sparkle: 1,
    pitch: 1.36,
  },
  basalt: {
    extinction: [1.38, 1.37, 1.36],
    bed: [13, 12, 15],
    facet: [0.81, 0.79, 0.85],
    sparkle: 1.36,
    pitch: 1.65,
  },
} as const satisfies Record<Material, object>

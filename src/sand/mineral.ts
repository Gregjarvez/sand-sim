import type { Material } from '../tools/film.ts'

// A fist lets go of more sand than the sifting nozzle at the same width.
export const streamFlow = 2.2

// Relative extinction through a layer, diffuse reflectance of an opaque
// pile, and the colour of light reflected from individual facets. The
// underlying glass has the same colour for every material.
export const layerOrder = ['quartz', 'river', 'basalt', 'ivory', 'marble', 'desert', 'coral', 'garnet', 'gravel', 'starry'] as const
export const banks = Math.ceil((1 + layerOrder.length) / 4)
export const mineral = {
  quartz: {
    extinction: [0.57, 0.79, 1.04],
    bed: [38, 28, 20],
    facet: [1, 0.84, 0.64],
    sparkle: 0.74,
    pitch: 1.02,
    runout: 1.12,
  },
  river: {
    extinction: [0.68, 1.09, 1.69],
    bed: [24, 12, 7],
    facet: [1, 0.69, 0.39],
    sparkle: 1,
    pitch: 1.36,
    runout: 1,
  },
  basalt: {
    extinction: [1.38, 1.37, 1.36],
    bed: [13, 12, 15],
    facet: [0.81, 0.79, 0.85],
    sparkle: 1.36,
    pitch: 1.65,
    runout: 0.86,
  },
  ivory: {
    extinction: [0.42, 0.55, 0.8], bed: [57, 45, 31], facet: [1, 0.91, 0.74],
    sparkle: 0.64, pitch: 1.08, runout: 1.1,
  },
  marble: {
    extinction: [0.43, 0.44, 0.47], bed: [67, 66, 65], facet: [1, 1, 0.99],
    sparkle: 1.52, pitch: 1.52, runout: 0.91,
  },
  desert: {
    extinction: [0.54, 1.15, 1.75], bed: [51, 22, 9], facet: [1, 0.56, 0.27],
    sparkle: 0.78, pitch: 1.06, runout: 1.14,
  },
  coral: {
    extinction: [0.47, 0.91, 1.02], bed: [58, 27, 24], facet: [1, 0.62, 0.57],
    sparkle: 0.86, pitch: 1.32, runout: 1.02,
  },
  garnet: {
    extinction: [0.87, 1.95, 1.99], bed: [37, 7, 8], facet: [1, 0.33, 0.31],
    sparkle: 1.65, pitch: 1.45, runout: 0.93,
  },
  gravel: {
    extinction: [1.01, 1.13, 1.22], bed: [30, 24, 21], facet: [0.88, 0.8, 0.74],
    sparkle: 1.1, pitch: 2.1, runout: 0.78,
  },
  starry: {
    extinction: [1.94, 1.89, 1.51], bed: [7, 8, 18], facet: [0.62, 0.69, 1],
    sparkle: 2.6, pitch: 1.23, runout: 0.96,
  },
} as const satisfies Record<Material, object>

// Unlit sRGB grain colours for the supply, stream and clumps.
export const pigment: Record<Material, [number, number, number]> = {
  quartz: [187, 161, 128], river: [124, 79, 37], basalt: [52, 51, 59],
  ivory: [222, 197, 149], marble: [228, 227, 222], desert: [194, 106, 51],
  coral: [221, 135, 119], garnet: [133, 42, 40], gravel: [127, 109, 99], starry: [34, 36, 60],
}

// How each sand reads on film, for choosing sands by appearance.
const character: Record<Material, string> = {
  quartz: 'pale gold, translucent, soft glow',
  river: 'warm mid brown, the classic sand look',
  basalt: 'near black, opaque, crisp outlines',
  ivory: 'cream, bright and gentle',
  marble: 'clean white with sparkle',
  desert: 'burnt orange',
  coral: 'salmon pink, warm glow when thin',
  garnet: 'deep red, glittering',
  gravel: 'grey brown clumps for texture only',
  starry: 'deep navy with strong sparkle',
}
const hex = (rgb: readonly number[]) => '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('')
export const sandGuide = Object.fromEntries(
  layerOrder.map(kind => [kind, hex(pigment[kind]) + ' · ' + character[kind]]),
) as Record<Material, string>

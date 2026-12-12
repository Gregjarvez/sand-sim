import { films, type Film, type Shot, type Motion } from './contract.ts'

export interface Take {
  name: string
  shot: Shot
}
export const motions: Record<Motion, string> = {
  spiral: 'Spiral',
  orbit: 'Orbit',
  bloom: 'Bloom',
  wave: 'Wave',
}

export const materials = {
  Dune: '#e5ae68',
  Porcelain: '#eae3d5',
  Basalt: '#5b5655',
  Clay: '#cf6947',
  Lagoon: '#3a989e',
  Lilac: '#ad94d2',
}
const { Dune, Porcelain, Basalt, Clay, Lagoon, Lilac } = materials
export const rake: Shot = {
  motion: 'spiral',
  seed: 137,
  duration: 12,
  sand: Dune,
  accent: Clay,
  mix: 0,
  coarseness: 0.33,
  teeth: 3,
  depth: 0.86,
  turns: 4,
  zoom: 1.72,
  light: 315,
}
const iris: Shot = {
  ...rake,
  scene: 'iris',
  sand: '#047888',
  accent: '#8fe3c9',
  mix: 0.92,
  coarseness: 0.46,
  zoom: 1,
  teeth: 5,
  depth: 0.84,
  turns: 6,
  duration: 10,
}
const fall: Shot = {
  ...rake,
  scene: 'sandfall',
  sand: '#067c82',
  accent: '#ffcd80',
  mix: 1,
  coarseness: 0.44,
  depth: 0.74,
  zoom: 1.07,
  teeth: 6,
  turns: 5,
  duration: 10,
  light: 296,
}
// Keep old links and saved takes working without mixing the ceramic studies into sand presets.
export const studies: Take[] = [
  { name: 'Iris Drop', shot: iris },
  {
    name: 'Coral Chime',
    shot: {
      ...iris,
      sand: '#b22748',
      accent: '#ffc686',
      seed: 73,
      turns: 5,
      teeth: 3,
      zoom: 1.14,
      duration: 8,
      light: 286,
    },
  },
]
export const features: Record<Film, Take> = {
  sandfall: { name: 'Sandfall', shot: fall },
  vortex: {
    name: 'Whirlpool',
    shot: {
      ...fall,
      scene: 'vortex',
      sand: '#331a52',
      accent: '#f09868',
      zoom: 1,
      teeth: 4,
      turns: 3,
      depth: 0.78,
      coarseness: 0.45,
      light: 300,
      seed: 42,
      duration: 8,
    },
  },
  loom: {
    name: 'Sand Loom',
    shot: {
      ...fall,
      scene: 'loom',
      sand: '#009d91',
      accent: '#ffa462',
      zoom: 1,
      teeth: 3,
      turns: 3,
      depth: 0.65,
      coarseness: 0.5,
      light: 300,
      seed: 95,
      duration: 8,
    },
  },
  blossom: {
    name: 'Resonance',
    shot: {
      ...fall,
      scene: 'blossom',
      sand: '#af2842',
      accent: '#ffcb84',
      zoom: 1,
      teeth: 6,
      turns: 4,
      depth: 0.86,
      coarseness: 0.42,
      light: 310,
      seed: 37,
      duration: 10,
    },
  },
}
export const presets: Take[] = [
  ...films.map((key) => features[key]),
  {
    name: 'Painted Desert',
    shot: {
      ...fall,
      sand: '#b14323',
      accent: '#ffdfad',
      coarseness: 0.56,
      teeth: 3,
      depth: 0.38,
      turns: 5,
      duration: 8,
      seed: 917,
      zoom: 1.24,
      light: 310,
    },
  },
  { name: 'Golden spiral', shot: rake },
  {
    name: 'Porcelain bloom',
    shot: {
      ...rake,
      motion: 'bloom',
      sand: Porcelain,
      coarseness: 0.12,
      accent: Lilac,
      teeth: 1,
      turns: 9,
      zoom: 1.08,
      duration: 16,
    },
  },
  {
    name: 'Tidal lines',
    shot: {
      ...rake,
      motion: 'wave',
      sand: Lagoon,
      accent: Porcelain,
      mix: 0.8,
      teeth: 5,
      turns: 3,
      zoom: 1.44,
      duration: 10,
    },
  },
  {
    name: 'Ember rings',
    shot: {
      ...rake,
      motion: 'orbit',
      sand: Basalt,
      coarseness: 0.54,
      accent: Clay,
      mix: 1,
      teeth: 7,
      turns: 2,
      zoom: 1.14,
      duration: 8,
    },
  },
  {
    name: 'Amethyst',
    shot: {
      ...rake,
      motion: 'bloom',
      sand: Lilac,
      accent: Porcelain,
      teeth: 3,
      turns: 6,
      zoom: 1.32,
      duration: 14,
    },
  },
  {
    name: 'Red dunes',
    shot: { ...rake, motion: 'wave', sand: Clay, accent: Dune, teeth: 7, turns: 2, zoom: 1.91, duration: 8 },
  },
  {
    name: 'Quartz close-up',
    shot: {
      ...rake,
      sand: '#d8b485',
      coarseness: 0.26,
      zoom: 2.95,
      light: 298,
      duration: 10,
      turns: 2,
      teeth: 4,
      depth: 0.94,
    },
  },
  {
    name: 'Black glass',
    shot: {
      ...rake,
      motion: 'wave',
      sand: '#423f40',
      accent: Dune,
      coarseness: 0.68,
      zoom: 3.4,
      light: 218,
      duration: 12,
      turns: 2,
      teeth: 1,
      depth: 0.98,
    },
  },
]
export const ranges = {
  seed: [1, 99999, 1],
  duration: [4, 30, 1],
  mix: [0, 1, 0.01],
  coarseness: [0, 1, 0.01],
  teeth: [1, 7, 1],
  depth: [0, 1, 0.01],
  turns: [1, 12, 1],
  zoom: [0.8, 4, 0.01],
  light: [0, 360, 1],
} as const

export function parseTake(data: unknown): Take {
  const { name, shot } = data as Take
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 64 ||
    !shot ||
    (shot.scene !== undefined && shot.scene !== 'iris' && !films.includes(shot.scene)) ||
    typeof shot.motion !== 'string' ||
    !Object.hasOwn(motions, shot.motion) ||
    ![shot.sand, shot.accent].every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
  )
    throw Error('Invalid scene')
  const clean: Shot = { ...rake, motion: shot.motion, sand: shot.sand, accent: shot.accent }
  if (shot.scene) clean.scene = shot.scene
  for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
    const [min, max, step] = ranges[key]
    // Saved scenes made before individual crystal shading have no coarseness.
    if (key === 'coarseness' && shot[key] === undefined) continue
    const value = shot[key]
    if (!Number.isFinite(value) || value < min || value > max || (step === 1 && !Number.isInteger(value)))
      throw Error('Invalid ' + key)
    clean[key] = value
  }
  return { name: name.trim(), shot: clean }
}

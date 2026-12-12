import type { Shot, Motion } from './contract.ts'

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
const base: Shot = {
  motion: 'spiral',
  seed: 137,
  duration: 12,
  sand: Dune,
  accent: Clay,
  mix: 0,
  teeth: 3,
  depth: 0.86,
  turns: 4,
  zoom: 1.72,
  light: 315,
}
export const presets: Take[] = [
  { name: 'Golden spiral', shot: base },
  {
    name: 'Porcelain bloom',
    shot: {
      ...base,
      motion: 'bloom',
      sand: Porcelain,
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
      ...base,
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
      ...base,
      motion: 'orbit',
      sand: Basalt,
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
      ...base,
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
    shot: { ...base, motion: 'wave', sand: Clay, accent: Dune, teeth: 7, turns: 2, zoom: 1.91, duration: 8 },
  },
]
export const ranges = {
  seed: [1, 99999, 1],
  duration: [4, 30, 1],
  mix: [0, 1, 0.01],
  teeth: [1, 7, 1],
  depth: [0, 1, 0.01],
  turns: [1, 12, 1],
  zoom: [0.8, 2.4, 0.01],
  light: [0, 360, 1],
} as const

export function parseTake(data: unknown): Take {
  const { name, shot } = data as Take
  if (
    typeof name !== 'string' ||
    !name.trim() ||
    name.length > 64 ||
    !shot ||
    typeof shot.motion !== 'string' ||
    !Object.hasOwn(motions, shot.motion) ||
    ![shot.sand, shot.accent].every((c) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c))
  )
    throw Error('Invalid scene')
  const clean = { ...base, motion: shot.motion, sand: shot.sand, accent: shot.accent }
  for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
    const [min, max, step] = ranges[key]
    const value = shot[key]
    if (!Number.isFinite(value) || value < min || value > max || (step === 1 && !Number.isInteger(value)))
      throw Error('Invalid ' + key)
    clean[key] = value
  }
  return { name: name.trim(), shot: clean }
}

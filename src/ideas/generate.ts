import { films, type Film, type Shot } from '../contract.ts'
import { features, type Take } from '../shots.ts'

// Each pair has a deep body colour and a contrasting mineral highlight.
const palettes = [
  ['Lagoon', '#006473', '#ffc37a'],
  ['Orchid', '#4b226e', '#ff9cbe'],
  ['Glacier', '#144290', '#b7ffff'],
  ['Saffron', '#b54612', '#ffdb77'],
  ['Pearl', '#433c47', '#fff2d4'],
  ['Rose', '#962045', '#ffcc93'],
  ['Jade', '#00594e', '#8fffc2'],
  ['Flame', '#581431', '#ff8340'],
  ['Poolside', '#036181', '#ff9775'],
  ['Iris', '#282769', '#d4abff'],
  ['Matcha', '#335331', '#ffeaad'],
  ['Midnight', '#1e2047', '#82d4f9'],
] as const

export type Recipe = { scene?: Film; colours?: Shot; parent?: Take }
export function ideas(seed: number, recipe: Recipe = {}): Take[] {
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const pick = (n: number) => Math.floor(random() * n)
  const round = (n: number) => Math.round(n * 100) / 100
  const pairs = [...palettes]
  const offset = pick(films.length)
  const parent = recipe.parent?.shot
  return films.map((_, i) => {
    const scene = recipe.scene ?? films[(i + offset) % films.length]
    const basis = parent ?? features[scene].shot
    const [title, sand, accent] = pairs.splice(pick(pairs.length), 1)[0]
    // Spread the four candidates over different rhythms and silhouettes.
    const teeth = 1 + ((i * 2 + offset + 1) % 7)
    const duration = parent ? parent.duration : [8, 10, 12][pick(3)]
    const pace = scene === 'sandfall' ? 0.49 : scene === 'blossom' ? 0.41 : 0.33
    const turns = Math.min(12, Math.max(1, Math.round(duration * pace * (0.72 + 0.17 * i))))
    const colours = recipe.colours
    const shot: Shot = {
      ...basis,
      scene,
      seed: 1 + pick(99999),
      sand: colours?.sand ?? sand,
      accent: colours?.accent ?? accent,
      mix: colours?.mix ?? round(0.86 + 0.14 * random()),
      teeth: parent && i === 0 ? parent.teeth : teeth,
      depth: round(0.36 + random() * 0.63),
      coarseness: round(0.26 + 0.42 * random()),
      duration,
      turns: parent && i < 2 ? parent.turns : turns,
      light: (basis.light + pick(86) + 317) % 360,
      zoom: round(Math.min(4, Math.max(0.8, basis.zoom * (0.9 + 0.26 * random())))),
    }
    const prefix = colours ? ['Drift', 'Tide', 'Surge', 'Crest'][i] : title
    return { name: prefix + ' ' + features[scene].name, shot }
  })
}

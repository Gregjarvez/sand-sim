// Pixabay and Unsplash need a free key in .env.local. NASA needs none and
// serves only the Space search.
export type ImageBank = 'all' | 'pixabay' | 'unsplash' | 'nasa'

export type StockBank = 'pixabay' | 'unsplash'
export const stockBanks: StockBank[] = ['pixabay', 'unsplash']
export type BankStatus = Record<StockBank, boolean>

export type SourceItem = {
  id: string
  title: string
  author: string
  license: string
  bank: Exclude<ImageBank, 'all'>
  bankLabel: string
  sourceUrl: string
  // Unsplash asks apps to report each download to this endpoint.
  downloadPing?: string
  thumbUrl: string
  imageUrl: string
  width: number
  height: number
}

export type SourceSearchResponse = {
  items: SourceItem[]
  warnings: string[]
}

export type SearchPreset = {
  id: string
  label: string
  bank: ImageBank
  // Short, because Pixabay matches every word against its tags.
  query: string
  note: string
  // Creative direction for AI Director when a photo is opened from this search.
  brief: string
}

// Subjects that read at phone size and earn shares and saves on TikTok, Reels
// and Shorts. The glass fills only a third of a 9:16 frame, so each favours one
// bold subject, and each brief holds back a payoff for the reveal.
export const sourcePresets: SearchPreset[] = [
  {
    id: 'pets',
    label: 'Pets',
    bank: 'all',
    query: 'dog portrait',
    note: 'Dog and cat faces, the broadest audience on short video',
    brief:
      'Calm, relaxing pace. Build the head and ear silhouette first, then the fur. Leave the eyes for the final pass with a slow close-up reveal.',
  },
  {
    id: 'cute',
    label: 'Cute animals',
    bank: 'all',
    query: 'bunny portrait',
    note: 'Bunnies, kittens and owls. Cute characters earn the most saves and shares',
    brief:
      'Sweet, relaxing pace. Build the round body and ears first so the shape is cute at a glance. Save the eyes and nose for a slow close-up reveal.',
  },
  {
    id: 'love',
    label: 'Love & family',
    bank: 'all',
    query: 'couple silhouette',
    note: 'Couples, parents and children. Saved and sent to someone',
    brief:
      'Gentle and emotional. Build each figure separately and save the place where they touch, hands, lips or foreheads, for the last pass with a close-up.',
  },
  {
    id: 'eyes',
    label: 'Eyes',
    bank: 'all',
    query: 'eye macro',
    note: 'A close-up eye that keeps viewers guessing until the end',
    brief:
      'Start broad and abstract so the viewer cannot tell what it is. Shape the brow and lids, then carve the iris highlight last with a slow close-up.',
  },
  {
    id: 'space',
    label: 'Space',
    bank: 'nasa',
    query: 'moon silhouette',
    note: 'Public-domain NASA moons, Earthrise and astronauts that glow on the glass',
    brief:
      'Pour the dark sky broadly first. Carve the bright moon, planet or astronaut glow last so the light reveal ends the film.',
  },
  {
    id: 'wildlife',
    label: 'Wildlife',
    bank: 'all',
    query: 'wildlife portrait',
    note: 'Bold animal profiles that read at phone size',
    brief:
      'Bold silhouette first so the animal reads on a phone, then texture. Hold the eye or the turn of the head for the final reveal.',
  },
  {
    id: 'silhouettes',
    label: 'Silhouettes',
    bank: 'all',
    query: 'silhouette sunset',
    note: 'Glowing glass behind bold dark outlines',
    brief:
      'Relaxing pace. Lay the dark outline early so it reads at once, then open the glowing sky around it for the reveal.',
  },
  {
    id: 'nature',
    label: 'Calm nature',
    bank: 'all',
    query: 'lone tree',
    note: 'Lighthouses, lone trees and mountain lakes for calm, satisfying films',
    brief:
      'Slow, meditative pacing for a calm watch. Lay the horizon and reflections first and finish on the focal tree, lighthouse or peak.',
  },
  {
    id: 'landmarks',
    label: 'Landmarks',
    bank: 'all',
    query: 'city skyline dusk',
    note: 'Skylines and landmarks that people tag and share by place',
    brief:
      'Build the skyline outline early so the place is recognisable, then carve the glowing sky and lit windows for the reveal.',
  },
  {
    id: 'portraits',
    label: 'Portraits',
    bank: 'all',
    query: 'low key portrait',
    note: 'Side-lit faces with crisp shadow separation. Use public-domain or licensed faces',
    brief:
      'Shape the head and shoulders, then the shadow side of the face. Leave the eyes and the catch light for last.',
  },
]

type Season = Omit<SearchPreset, 'id' | 'bank'> & { months: number[] }

// Calendar moments, northern hemisphere. Post one to two weeks ahead.
const seasons: Season[] = [
  {
    months: [11],
    label: 'Winter nights',
    query: 'snowy cabin night',
    note: 'Snowy cabins, sleighs and moonlit pines for the holidays',
    brief: 'Cosy winter pacing. Pour the night sky and snow first, then carve the warm lit window or moon last.',
  },
  {
    months: [0],
    label: 'Winter',
    query: 'snow tree',
    note: 'Quiet snow scenes for a calm new year',
    brief: 'Quiet, slow pacing. Lay the snow and horizon first and finish on the lone tree or figure.',
  },
  {
    months: [1],
    label: 'Valentine’s',
    query: 'couple heart',
    note: 'Couples and hearts for Valentine’s Day',
    brief: 'Tender pacing. Build both figures and save the kiss or the heart for the final close-up.',
  },
  {
    months: [2, 3],
    label: 'Spring',
    query: 'cherry blossom',
    note: 'Blossom branches and spring light',
    brief: 'Light, airy pacing. Draw the branch first and carve the blossoms as the final highlights.',
  },
  {
    months: [4],
    label: 'Mother’s Day',
    query: 'mother child',
    note: 'Mothers and children for Mother’s Day',
    brief: 'Gentle and emotional. Build the mother first and save the child’s face or joined hands for the last close-up.',
  },
  {
    months: [5],
    label: 'Father’s Day',
    query: 'father son silhouette',
    note: 'Fathers and children for Father’s Day',
    brief: 'Warm pacing. Build the father first and save the child’s hand in his for the last close-up.',
  },
  {
    months: [6, 7],
    label: 'Summer',
    query: 'palm tree sunset',
    note: 'Palms, waves and sunsets for summer',
    brief: 'Relaxed pacing. Lay the sea and horizon first and finish on the palm or surfer against the sun.',
  },
  {
    months: [8, 10],
    label: 'Autumn',
    query: 'autumn fog tree',
    note: 'Misty trees and harvest moons',
    brief: 'Slow, moody pacing. Lay the fog first and finish on the tree and the low moon.',
  },
  {
    months: [9],
    label: 'Halloween',
    query: 'full moon bat',
    note: 'Moons, bats and bare trees for Halloween',
    brief: 'Build suspense. Keep the subject hidden in the dark and carve the full moon behind it last.',
  },
]

// The calendar preset for a date, looking two weeks ahead.
export function seasonalPreset(date = new Date()): SearchPreset {
  const ahead = new Date(date.getTime() + 14 * 864e5)
  const { label, query, note, brief } = seasons.find((s) => s.months.includes(ahead.getMonth()))!
  return { id: 'season', bank: 'all', label, query, note, brief }
}

// Suggested searches, with the season first.
export function presetsFor(date = new Date()): SearchPreset[] {
  return [seasonalPreset(date), ...sourcePresets]
}

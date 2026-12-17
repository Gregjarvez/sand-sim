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

// Photos, or drawings: line art, colouring pages, silhouettes and cartoons.
// Drawings come from Pixabay, the only bank with an illustration filter.
export type ImageStyle = 'photo' | 'art'

export type SearchPreset = {
  id: string
  label: string
  bank: ImageBank
  style?: ImageStyle
  // Short, because Pixabay matches every word against its tags.
  query: string
  note: string
  // Creative direction for AI Director when a photo is opened from this search.
  brief: string
}

// Include both dark subjects on bare glass and light cut through sand.
// A clear subject and a large enough highlight matter at phone size.
export const sourcePresets: SearchPreset[] = [
  {
    id: 'pets',
    label: 'Pets',
    bank: 'all',
    query: 'dog portrait white background',
    note: 'Dog faces on a light ground, the broadest audience on short video',
    brief:
      'Calm, relaxing pace. Build the head and ear silhouette first, then the fur. Leave the eyes for the final pass with a slow close-up reveal.',
  },
  {
    id: 'moonlight',
    label: 'Moonlight',
    bank: 'all',
    query: 'full moon silhouette',
    note: 'Look for a large moon behind a tree or a roofline',
    brief:
      'Spread a dark sky first. Turn the palm to open the moon around the silhouette, keeping the displaced sand along its rim. Finish with the smallest branch or window.',
  },
  {
    id: 'cave',
    label: 'Cave mouth',
    bank: 'all',
    query: 'cave entrance',
    note: 'A bright opening framed by deep rock shadows',
    brief:
      'Begin in shadow. Push a pool of light open, leaving an uneven lip of rock and saving a distant figure or reflection for the final cut.',
  },
  {
    id: 'cute',
    label: 'Cute animals',
    bank: 'all',
    query: 'kitten white background',
    note: 'Kittens on a light ground. Cute characters earn the most saves and shares',
    brief:
      'Sweet, relaxing pace. Build the round body and ears first so the shape is cute at a glance. Save the eyes and nose for a slow close-up reveal.',
  },
  {
    id: 'love',
    label: 'Love & family',
    bank: 'all',
    query: 'couple silhouette backlit',
    note: 'Couples against a bright sky. Saved and sent to someone',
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
    query: 'astronaut portrait spacesuit',
    note: 'Public-domain NASA astronauts in bright suits. A small moon on black draws as one dot',
    brief:
      'Build the helmet and suit outline first, then the folds and patches. Leave the visor reflection for the final pass with a slow close-up.',
  },
  {
    id: 'wildlife',
    label: 'Wildlife',
    bank: 'all',
    query: 'animal head close-up',
    note: 'Close-cropped, high-contrast animal faces that read at phone size',
    brief:
      'Bold silhouette first so the animal reads on a phone, then texture. Hold the eye or the turn of the head for the final reveal.',
  },
  {
    id: 'silhouettes',
    label: 'Silhouettes',
    bank: 'all',
    query: 'silhouette backlit',
    note: 'Bold dark figures against a big bright sky',
    brief:
      'Relaxing pace. Lay the dark outline early so it reads at once, then open the glowing sky around it for the reveal.',
  },
  {
    id: 'nature',
    label: 'Calm nature',
    bank: 'all',
    query: 'lone tree fog',
    note: 'A lone tree in fog: a dark shape on a soft light ground for calm, satisfying films',
    brief:
      'Slow, meditative pacing for a calm watch. Lay the ground and the fog first and finish on the branches of the tree.',
  },
  {
    id: 'landmarks',
    label: 'Landmarks',
    bank: 'all',
    query: 'landmark silhouette',
    note: 'Landmarks against the sky that people tag and share by place',
    brief:
      'Build the landmark outline early so the place is recognisable, then carve the glowing sky around it for the reveal.',
  },
  {
    id: 'portraits',
    label: 'Portraits',
    bank: 'all',
    query: 'high key portrait',
    note: 'Faces with clear shadows and catchlights. Use public-domain or licensed faces',
    brief:
      'Shape the hair and the outline of the face, then the shadows. Leave the eyes and the catch light for last.',
  },
]

// Pixabay illustrations and vectors.
export const drawingPresets: SearchPreset[] = [
  {
    id: 'colouring',
    label: 'Colouring pages',
    bank: 'pixabay',
    style: 'art',
    query: 'coloring page animal',
    note: 'Clean black outlines to draw on bare glass',
    brief:
      'Relaxing pace. Trace the outline in one flowing pass so the animal reads early, then the inner lines. Save the eyes for a slow close-up.',
  },
  {
    id: 'night',
    label: 'Night scenes',
    bank: 'pixabay',
    style: 'art',
    query: 'moon landscape',
    note: 'Moonlit hills and reflections to carve through a dark sky',
    brief:
      'Gather the night sky into the hills. Carve the moon and its broken reflection, then cut the brightest stars with separate tapered strokes.',
  },
  {
    id: 'paper-cut',
    label: 'Paper cuts',
    bank: 'pixabay',
    style: 'art',
    query: 'paper cut landscape',
    note: 'Layered silhouettes with clean spaces between them',
    brief:
      'Start with the near silhouette and open the lighter spaces around it. Roll the displaced grains into the next ridge. Save a fine cut for the farthest layer.',
  },
  {
    id: 'line-art',
    label: 'Line drawings',
    bank: 'pixabay',
    style: 'art',
    query: 'line drawing animal',
    note: 'Pen and pencil animals on white',
    brief:
      'Satisfying, steady pace. Draw the contour first, then build the hatching and fur. Leave the eye for the final close-up.',
  },
  {
    id: 'art-silhouettes',
    label: 'Silhouettes',
    bank: 'pixabay',
    style: 'art',
    query: 'animal silhouette',
    note: 'Solid dark shapes on white that read instantly at phone size',
    brief:
      'Keep the viewer guessing. Pour the shape in broad strokes from one edge so it is unclear until the last part lands, then sharpen the outline.',
  },
  {
    id: 'cartoons',
    label: 'Cartoons',
    bank: 'pixabay',
    style: 'art',
    query: 'cute cartoon animal',
    note: 'Cute characters with strong outlines. Characters earn saves and shares',
    brief:
      'Playful pace. Build the round body and outline first so the character is cute at a glance. Save the face for a slow close-up reveal.',
  },
  {
    id: 'ink',
    label: 'Ink & pencil',
    bank: 'pixabay',
    style: 'art',
    query: 'ink drawing',
    note: 'Sketches and ink studies, already in light and shade',
    brief:
      'Slow, satisfying pace. Lay the darkest shading first, then the mid-tones and lines. Finish on the sharpest detail with a close-up.',
  },
]

type Season = Omit<SearchPreset, 'id' | 'bank'> & { months: number[] }

// Calendar moments, northern hemisphere. Post one to two weeks ahead.
const seasons: Season[] = [
  {
    months: [11],
    label: 'Snowy cabins',
    query: 'snowy cabin',
    note: 'Snowy cabins and pines with glowing windows',
    brief: 'Cosy winter pacing. Lay the snow and the trees first, then the cabin, and finish on its window and chimney.',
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
    query: 'father daughter',
    note: 'Fathers and children for Father’s Day',
    brief: 'Warm pacing. Build the father first and save the child’s face or hand in his for the last close-up.',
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
    query: 'autumn leaf white background',
    note: 'Autumn leaves on white',
    brief: 'Slow, calm pacing. Draw each leaf outline first, then the veins, and finish on the stem of the last leaf.',
  },
  {
    months: [9],
    label: 'Halloween',
    style: 'art',
    query: 'halloween silhouette',
    note: 'Bats, witches and spiders drawn on white for Halloween',
    brief: 'Build suspense. Pour the shapes in pieces so the viewer cannot tell what they are until the last one lands.',
  },
]

// The calendar preset for a date, looking two weeks ahead.
export function seasonalPreset(date = new Date()): SearchPreset {
  const ahead = new Date(date.getTime() + 14 * 864e5)
  const { label, query, note, brief, style = 'photo' } = seasons.find((s) => s.months.includes(ahead.getMonth()))!
  return { id: 'season', bank: style === 'art' ? 'pixabay' : 'all', style, label, query, note, brief }
}

// Suggested searches for photos or drawings, with the season first.
export function presetsFor(date = new Date(), style: ImageStyle = 'photo'): SearchPreset[] {
  return [seasonalPreset(date), ...(style === 'art' ? drawingPresets : sourcePresets)]
}

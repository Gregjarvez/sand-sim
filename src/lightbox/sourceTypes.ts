export type ImageBank = 'all' | 'openverse' | 'wikimedia' | 'cleveland'

export type SourceItem = {
  id: string
  title: string
  author: string
  license: string
  bank: Exclude<ImageBank, 'all'>
  bankLabel: string
  sourceUrl: string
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
  query: string
  note: string
}

export const sourcePresets: SearchPreset[] = [
  {
    id: 'silhouettes',
    label: 'Silhouettes',
    bank: 'openverse',
    query: 'silhouette sunset backlight',
    note: 'Glowing glass behind bold dark outlines',
  },
  {
    id: 'portraits',
    label: 'Portraits',
    bank: 'openverse',
    query: 'dramatic portrait monochrome shadow',
    note: 'Side-lit faces with crisp shadow separation',
  },
  {
    id: 'woodblock',
    label: 'Ink & woodblock',
    bank: 'cleveland',
    query: 'woodblock etching ink landscape',
    note: 'Public-domain museum prints with sharp contours',
  },
  {
    id: 'landscapes',
    label: 'Moody landscapes',
    bank: 'openverse',
    query: 'mountain lake reflection mist',
    note: 'Reflections and foreground banks for Relief',
  },
  {
    id: 'wildlife',
    label: 'Wildlife',
    bank: 'wikimedia',
    query: 'wildlife silhouette dramatic light',
    note: 'Bold animal profiles and strong backlit contrast',
  },
  {
    id: 'architecture',
    label: 'Architecture',
    bank: 'wikimedia',
    query: 'cathedral archway shadow monochrome',
    note: 'Clean perspective lines and glowing openings',
  },
]

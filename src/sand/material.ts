// Every sand the tray can be drawn with.
export const materials = {
  quartz: 'Fine quartz',
  river: 'River sand',
  basalt: 'Volcanic basalt',
  ivory: 'Ivory',
  marble: 'Marble',
  desert: 'Desert',
  coral: 'Coral',
  garnet: 'Garnet',
  gravel: 'Gravel',
  starry: 'Starry',
} as const
export type Material = keyof typeof materials

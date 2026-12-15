// The models that can make a board's pictures, all through fal.ai. Every
// picture after the first edits the one before it, so each model here does both.
// Prices are fal.ai's for one 3:2 edit in December 2026, rounded to a cent.
export const pictureModels = {
  'nano-banana-3': { name: 'Nano Banana 3', cents: 5 },
  'flux-klein': { name: 'FLUX.3 Klein', cents: 1 },
  'gpt-image-sunburst': { name: 'GPT Image 2.6 Sunburst', cents: 4 },
  'gpt-image-flare': { name: 'GPT Image 2.6 Flare', cents: 4 },
  'seedream-5.5': { name: 'Seedream 5.5', cents: 4 },
} as const
export type PictureModel = keyof typeof pictureModels
export const pictureModelIds = Object.keys(pictureModels) as PictureModel[]

// Boards saved before fal.ai name the provider they used.
export const pictureModel = (saved?: string): PictureModel =>
  pictureModelIds.find(id => id === saved) ?? (saved === 'openai' ? 'gpt-image-sunburst' : 'nano-banana-3')

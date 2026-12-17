import { z } from 'zod'
import { providerDrawing } from './contract.ts'
import { sequencePlan } from './sequence.ts'

// Rehearsal can replace only the controls the hand actually uses. In
// particular there is no way to change the source, cut, motif or holds.
const artist = providerDrawing.shape.artist.shape
const mark = providerDrawing.shape.marks.element
const accent = mark.omit({ material: true }).extend({
  tool: z.enum(['stylus', 'brush', 'micro', 'precision']),
  width: mark.shape.width.max(44),
  points: mark.shape.points.max(16),
}).strict()
export const storyboardRevision = z.strictObject({
  contrast: artist.contrast,
  regions: z.array(artist.regions.element.pick({ x: true, y: true, radius: true }).strict()).max(6),
  marks: z.array(accent).max(4),
})
export const compositionRevision = sequencePlan.shape.scenes.element.pick({ marks: true }).strict()
const message = z.string().trim().min(1).max(300)
export const repairs = {
  storyboard: z.strictObject({ message, revision: storyboardRevision.nullable() }),
  composition: z.strictObject({ message, revision: compositionRevision.nullable() }),
}

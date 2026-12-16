import { z } from 'zod'
import { chirps, fins, gazes, gestures } from '../lightbox/acting.ts'
import { reactions, type Reaction } from '../lightbox/scout.ts'
import { controls } from './controls.ts'
import { photoControls } from './generation.ts'
import { pictureModelIds } from './pictureModels.ts'
import { tools } from '../lightbox/changer.ts'

const percent = z.number().min(0).max(100)
const sand = z.enum(['quartz', 'river', 'basalt', 'ivory', 'marble', 'desert', 'coral', 'garnet', 'gravel', 'starry'])
// A region may pin one sand for a mixed palette. Older plans leave it out.
const region = z.object({
  label: z.string(),
  x: percent,
  y: percent,
  radius: z.number().min(3).max(50),
  order: z.enum(['early', 'late', 'natural']),
  material: sand.nullable().optional(),
})
const palette = z.enum(['mono', 'auto', 'duo', 'natural', 'full'])
export type PhotoPalette = z.infer<typeof palette>
const artist = z.object({
  palette: palette.optional(),
  detail: percent,
  contrast: z.number().min(50).max(160),
  texture: percent,
  relief: percent,
  passes: z.number().int().min(0).max(3),
  regions: z.array(region).max(12),
})
const pip = z.enum(Object.keys(reactions) as Reaction[]).nullable()
const acting = z.array(z.object({
  at: z.number().min(0).max(99),
  seconds: z.number().min(0.3).max(4),
  pause: z.number().min(0).max(2),
  reaction: z.enum(Object.keys(reactions) as Reaction[]),
  gaze: z.enum(Object.keys(gazes) as (keyof typeof gazes)[]),
  gesture: z.enum(Object.keys(gestures) as (keyof typeof gestures)[]),
  ears: z.enum(Object.keys(fins) as (keyof typeof fins)[]),
  chirp: z.enum(Object.keys(chirps) as (keyof typeof chirps)[]),
})).max(4).nullable()
// Where a shot lands: a percentage within the opening, drawing or reveal.
// Plans saved before phases existed place every shot in the drawing.
const phase = z.enum(['opening', 'drawing', 'reveal']).nullable()
const shot = z.object({
  phase: phase.optional(),
  acting: acting.optional(),
  pip: pip.optional(),
  at: percent,
  seconds: z.number().min(1).max(20),
  angle: z.enum(['Artwork', 'Wide', 'Above', 'Detail', 'Side', 'Arm', 'Low', 'Keep']),
  motion: z.enum(['still', 'push', 'arc', 'handheld']),
  zoom: z.number().min(60).max(180),
  light: z.enum(['keep', 'amber', 'blue', 'violet', 'rose']),
  speed: z.enum(['natural', 'slow', 'fast', '0.75', '1.5']),
  brightness: z.number().min(40).max(110).nullable(),
  volume: percent.nullable(),
  orbit: z.number().min(-60).max(60).nullable(),
  stop: z.enum(['auto', '2.8', '5.6', '8', '16']).nullable(),
  blend: z.enum(['0', '0.4', '0.8', '1.5']).nullable(),
})
const markMaterial = sand.nullable()
const mark = z.object({
  material: markMaterial.optional(),
  tool: z.enum(Object.keys(tools) as (keyof typeof tools)[]),
  width: z.number().min(4).max(220),
  pressure: z.number().min(5).max(100),
  points: z.array(z.object({ x: percent, y: percent })).min(1).max(48),
})
const change = z.object({ control: z.enum(controls), value: z.string().max(40) })
export const answer = z.object({
  message: z.string(),
  changes: z.array(change).max(controls.length),
  marks: z.array(mark).max(12),
  artist: artist.nullable(),
  shots: z.array(shot).max(40),
})
// Strict provider schemas require every key. Previously saved plans may omit palette.
export const providerAnswer = answer.extend({
  shots: z.array(shot.extend({ phase, pip, acting })).max(40),
  artist: artist.extend({ palette, regions: z.array(region.extend({ material: sand.nullable() })).max(12) }).nullable(),
  marks: z.array(mark.extend({ material: markMaterial })).max(12),
})
// Generate must deliver a drawing.
const photoChanges = z.array(change.extend({ control: z.enum(photoControls) })).max(photoControls.length)
export const drawing = answer.extend({ artist, changes: photoChanges })
export const providerDrawing = providerAnswer.extend({ artist: providerAnswer.shape.artist.unwrap(), changes: photoChanges })
// A review of rendered rushes keeps the drawing. It may revise the story,
// Mica's acting and scene settings with the same vocabulary as any edit.
const verdict = {
  verdict: z.enum(['keep', 'revise']),
  notes: z.array(z.object({ frame: z.number().int().min(1).max(24).nullable(), note: z.string().max(300) })).max(6),
}
export const review = answer.extend(verdict)
export const providerReview = providerAnswer.extend(verdict)
export type Answer = z.infer<typeof answer>
export type Review = z.infer<typeof review>
export type Region = z.infer<typeof region>

// A model the CLI is asked to run. Left out, each CLI uses its own default.
export type ModelChoice = { id: string; label: string }
export const modelId = z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/)
// Claude Code resolves these aliases to the latest model of each family.
export const claudeModels: ModelChoice[] = [
  { id: 'fable', label: 'Fable (latest)' },
  { id: 'opus', label: 'Opus (latest)' },
  { id: 'sonnet', label: 'Sonnet (latest)' },
  { id: 'claude-haiku-5-5', label: 'Haiku 5.5' },
]

export const brief = z
  .object({
    provider: z.enum(['codex', 'claude']),
    model: modelId.optional(),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(3000) })).max(10),
    question: z.string().trim().min(1).max(2000),
    // A full board of 24 written scenes with notes is the longest.
    scene: z.string().max(80000),
    pictureModel: z.enum(pictureModelIds).optional(),
    intent: z.enum(['generate', 'compose', 'board', 'illustrate', 'direct']).optional(),
    attachment: z.enum(['none', 'photo', 'review']),
    frameOnly: z.literal(true).optional(),
    image: z
      .string()
      .max(900000)
      .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/)
      .optional(),
  })
  .strict()
  // Only a review of rendered rushes has no other intent.
  .refine((v) => Boolean(v.intent) !== (v.attachment === 'review'))
  .refine((v) => !v.frameOnly || (v.attachment === 'review' && !v.history.length))
  .refine((v) => v.intent !== 'direct' || (v.attachment === 'photo' && !v.history.length))
  .refine((v) => v.intent !== 'generate' || v.attachment === 'photo')
  .refine((v) => !['compose', 'board', 'illustrate'].includes(v.intent ?? '') || v.attachment === 'photo' || v.attachment === 'none')
  .refine((v) => !['compose', 'illustrate'].includes(v.intent ?? '') || !v.history.length)
  .refine((v) => Boolean(v.image) === (v.attachment !== 'none'))
export type Brief = z.infer<typeof brief>

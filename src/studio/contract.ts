import { z } from 'zod'

const percent = z.number().min(0).max(100)
const region = z.object({
  label: z.string(),
  x: percent,
  y: percent,
  radius: z.number().min(3).max(50),
  order: z.enum(['early', 'late', 'natural']),
})
const artist = z.object({
  detail: percent,
  contrast: z.number().min(50).max(160),
  texture: percent,
  relief: percent,
  passes: z.number().int().min(0).max(3),
  regions: z.array(region).max(6),
})
const shot = z.object({
  at: percent,
  seconds: z.number().min(1).max(6),
  angle: z.enum(['Wide', 'Above', 'Detail', 'Side', 'Arm', 'Low']),
  motion: z.enum(['still', 'push', 'arc']),
  zoom: z.number().min(80).max(125),
  light: z.enum(['keep', 'amber', 'blue', 'violet', 'rose']),
  speed: z.enum(['natural', 'slow', 'fast']),
})
export const answer = z.object({
  message: z.string(),
  artist: artist.nullable(),
  shots: z.array(shot).max(16),
})
export type Answer = z.infer<typeof answer>
export type Region = z.infer<typeof region>

export const brief = z
  .object({
    provider: z.enum(['codex', 'claude']),
    history: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().max(3000) })).max(10),
    question: z.string().trim().min(1).max(2000),
    scene: z.string().max(16000),
    attachment: z.enum(['none', 'photo', 'frame']),
    image: z
      .string()
      .max(900000)
      .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/)
      .optional(),
  })
  .strict()
  .refine((v) => Boolean(v.image) === (v.attachment !== 'none'))
export type Brief = z.infer<typeof brief>

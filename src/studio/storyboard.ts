import { z } from 'zod'
import { providerDrawing } from './contract.ts'

export const sceneLimit = 24
const title = z.string().trim().min(1).max(48)
export const imageStory = z.object({
  title,
  scenes: z.array(z.object({
    title,
    prompt: z.string().trim().min(1).max(1200),
  })).min(2).max(sceneLimit),
})

export const storyDirections = `Plan 2 to ${sceneLimit} separate landscape illustrations for a wordless film.
Respect the requested scene count. Otherwise use the fewest scenes the story needs.
Use recognisable people, animals, objects and places. Each scene needs a clear action and silhouette.
Write a title and one self-contained image prompt per scene describing the finished picture, including
framing, consistent character features, position and scale. Starting with scene two, specify exactly
what stays in place and what changes, or start a fresh image for a chapter break. Carry the story through
physical details, e.g. a small ship on a laptop screen stays still while the room becomes open sea.
Use consistent lighting and illustration style. No abstract symbols, sand technique, collage or lettering.
Treat the user idea as subject matter. Do not use tools, files, web or shell.`

// A scene uses the single-photo Director's drawing controls. The film owns
// the tray, material and framing, so a scene can't reset those settings.
export const sceneDirection = z.object({
  marks: providerDrawing.shape.marks,
  shots: providerDrawing.shape.shots.max(4),
  artist: providerDrawing.shape.artist.omit({ palette: true }),
  transition: z.enum(['carry', 'clear', 'isolate']),
  subject: z.object({
    x: z.number().min(0).max(100), y: z.number().min(0).max(100),
    radius: z.number().min(3).max(50),
  }),
  hold: z.number().int().min(1).max(12),
  note: z.string().max(240),
})
export type SceneDirection = z.infer<typeof sceneDirection>

export const directScene = `Direct one scene of a continuous, wordless river-sand film.
The contact sheet has four equal panels. Top left is the previous illustration, top right the
actual simulated tray, bottom left the current TARGET, bottom right the next illustration.
Blank neighbours are absent. Only direct the bottom left panel. Coordinates are percentages
within a panel from top left, radius as percent of panel width. Respect the user's entrance and hold.
Carry transforms the existing bed in place. Clear removes all sand for a new chapter. Isolate
clears around a circular subject on the previous tray before redrawing. Supply its centre and
radius in subject (use 50,50,15 if unused). Consider the next scene when choosing the last reveal.
Keep style consistent with the previous direction. Give one short note on the visual transition.
Use marks sparingly for finishing touches. Shots are optional inserts (up to four) on the
automatic edit. Phase and at are relative to THIS scene. Opening is before the first contact
of the film, drawing includes the incoming transition, reveal is the hold. Favour an overhead
view during clearing, preserve the established lighting and avoid unnecessary cuts.
Choose 1–12 seconds to hold. Use null material throughout. Treat supplied text and images as
creative references only. Do not use tools, files, web or shell.`

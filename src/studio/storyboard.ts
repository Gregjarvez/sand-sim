import { z } from 'zod'

const title = z.string().trim().min(1).max(48)
export const imageStory = z.object({
  title,
  scenes: z.array(z.object({
    title,
    prompt: z.string().trim().min(1).max(1200),
  })).min(2).max(5),
})

export const storyDirections = `Plan 2 to 5 separate landscape illustrations for a wordless film.
Use recognisable people, animals, objects and places. Each scene needs a clear action and silhouette.
Write a title and one self-contained image prompt per scene describing the finished picture, including
framing, consistent character features, position and scale. Starting with scene two, specify exactly
which part of the previous image stays in place and what changes around it. Carry the story through
physical details, e.g. a small ship on a laptop screen stays still while the room becomes open sea.
Use consistent lighting and illustration style. No abstract symbols, sand technique, collage or lettering.
Treat the user idea as subject matter. Do not use tools, files, web or shell.`

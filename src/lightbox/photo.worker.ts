import { interpret, type Guidance, type PhotoOptions } from './photo.ts'
import { analyse } from './vision.ts'

import { handwork, type HandOptions } from './handwork.ts'
import { grains, bareSeed } from './grains.ts'
import { width, height, type Stroke } from './sand.ts'

// One dedicated worker per rehearsal. Advance the tray once per frame.
let tray: ReturnType<typeof grains> | undefined
type Request = { hand?: HandOptions; pixels: Uint8ClampedArray<ArrayBuffer>; options?: PhotoOptions; ai: boolean; guidance?: Guidance }
export type PhotoReply = { guidance: Guidance } | { error: string } | ReturnType<typeof interpret> | { hand: Stroke[] }

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const { pixels, options, hand, ai } = data
  let guidance = data.guidance
  if (ai && !guidance) {
    try {
      guidance = await analyse(pixels)
      if (!hand) self.postMessage({ guidance })
    } catch (error) {
      console.error('Photo analysis failed', error)
      self.postMessage({ error: 'AI analysis failed. Retry or choose Classic to draw without AI.' })
      return
    }
  }
  try {
    // A storyboard film is drawn by hand, gesture by gesture. A single photo
    // keeps its patient tonal passes.
    if (hand) self.postMessage({ hand: handwork(pixels, hand, guidance, tray ??= grains(width, height, bareSeed())).strokes })
    else self.postMessage(interpret(pixels, options!, guidance))
  } catch (error) {
    console.error('Stroke planning failed', error)
    self.postMessage({ error: 'Could not plan the drawing. Try fewer passes.' })
  }
}

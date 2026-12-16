import { interpret, type Guidance, type PhotoOptions } from './photo.ts'
import { analyse } from './vision.ts'

import { handwork, type HandOptions } from './handwork.ts'
import { grains, bareSeed } from './grains.ts'
import { width, height, type RiverSurface, type Stroke } from './sand.ts'

// One dedicated worker per rehearsal. Advance the tray once per frame.
let tray: ReturnType<typeof grains> | undefined
let before: Uint8ClampedArray | undefined
type Request = { pixels: Uint8ClampedArray<ArrayBuffer>; ai: boolean; guidance?: Guidance } & (
  | { hand: HandOptions; single?: boolean; options?: never }
  | { options: PhotoOptions; hand?: never }
)
export type Rehearsed = { hand: Stroke[]; surface: RiverSurface }
export type PhotoReply = { guidance: Guidance } | { error: string } | ReturnType<typeof interpret> | Rehearsed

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
    // A performance uses the same planner for one picture and a whole
    // storyboard. Only the board needs a live tray and a preview surface.
    if (hand) {
      if (data.single) {
        const { strokes } = handwork(pixels, hand, guidance, grains(width, height, bareSeed()))
        self.postMessage({ strokes, errors: [], subject: undefined, accentRegion: undefined } satisfies PhotoReply)
        return
      }
      const source = hand.previous?.length ? undefined : before
      const { strokes } = handwork(pixels, { ...hand, before: source }, guidance, tray ??= grains(width, height, bareSeed()))
      before = pixels
      const { coverage, loads } = tray
      self.postMessage({ hand: strokes, surface: { coverage, loads } } satisfies Rehearsed)
    } else self.postMessage(interpret(pixels, options!, guidance))
  } catch (error) {
    console.error('Stroke planning failed', error)
    self.postMessage({ error: 'Could not plan the drawing. Try fewer passes.' })
  }
}

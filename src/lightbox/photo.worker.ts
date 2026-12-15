import { interpret, type Guidance, type PhotoOptions } from './photo.ts'
import { analyse } from './vision.ts'

import { grains, bareSeed } from './grains.ts'
import { width, height } from './sand.ts'

// One dedicated worker per rehearsal. Advance the tray once per frame.
let tray: ReturnType<typeof grains> | undefined
type Request = { film?: boolean; pixels: Uint8ClampedArray<ArrayBuffer>; options: PhotoOptions; ai: boolean; guidance?: Guidance }
export type PhotoReply = { guidance: Guidance } | { error: string } | ReturnType<typeof interpret>

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const { pixels, options, ai } = data
  let guidance = data.guidance
  if (ai && !guidance) {
    try {
      guidance = await analyse(pixels)
      if (!data.film) self.postMessage({ guidance })
    } catch (error) {
      console.error('Photo analysis failed', error)
      self.postMessage({ error: 'AI analysis failed. Retry or choose Classic to draw without AI.' })
      return
    }
  }
  try {
    if (data.film) tray ??= grains(width, height, bareSeed())
    self.postMessage(interpret(pixels, options, guidance, data.film ? tray : undefined))
  } catch (error) {
    console.error('Stroke planning failed', error)
    self.postMessage({ error: 'Could not plan the drawing. Try fewer passes.' })
  }
}

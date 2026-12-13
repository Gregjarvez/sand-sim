import { interpret, type Guidance, type PhotoOptions } from './photo.ts'
import { analyse } from './vision.ts'

type Request = { pixels: Uint8ClampedArray<ArrayBuffer>; options: PhotoOptions; ai: boolean; guidance?: Guidance }
export type PhotoReply = { guidance: Guidance } | { error: string } | ReturnType<typeof interpret>

self.onmessage = async ({ data }: MessageEvent<Request>) => {
  const { pixels, options, ai } = data
  let guidance = data.guidance
  if (ai && !guidance) {
    try {
      guidance = await analyse(pixels)
      self.postMessage({ guidance })
    } catch (error) {
      console.error('Photo analysis failed', error)
      self.postMessage({ error: 'AI analysis failed. Retry or choose Classic to draw without AI.' })
      return
    }
  }
  try {
    self.postMessage(interpret(pixels, options, guidance))
  } catch (error) {
    console.error('Stroke planning failed', error)
    self.postMessage({ error: 'Could not plan the drawing. Try fewer passes.' })
  }
}

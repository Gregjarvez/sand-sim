import type { Guidance } from './guidance.ts'
import { interpret, type PhotoOptions } from './photo.ts'
import { analyse } from './vision.ts'
import { handwork, type HandOptions } from './handwork.ts'
import { storyboardTray, type RevisedHand, type SceneHand } from './entrance.ts'
import { grains, bareSeed } from '../sand/grains.ts'
import { width, height } from '../sand/sand.ts'

// A dedicated worker receives one scene at a time, in performance order.
type Tray = ReturnType<typeof storyboardTray>
let tray: Tray | undefined
type Photo = { pixels: Uint8ClampedArray<ArrayBuffer>; ai: boolean; guidance?: Guidance }
export type SceneRequest =
  | Photo & { hand: SceneHand; single?: false; options?: never; review: boolean }
  | { redraw: RevisedHand }
type Request = Photo & (
  | { hand: HandOptions; single: true; options?: never }
  | { options: PhotoOptions; hand?: never }
)
export type Rehearsed = ReturnType<Tray['advance']>
export type PhotoReply = { guidance: Guidance } | { error: string } | ReturnType<typeof interpret> | Rehearsed

self.onmessage = async ({ data }: MessageEvent<Request | SceneRequest | { redrawn: boolean }>) => {
  if ('redrawn' in data) {
    tray?.select(data.redrawn)
    return
  }
  if ('redraw' in data) {
    try {
      if (!tray) throw Error('No storyboard in progress.')
      self.postMessage(tray.redraw(data.redraw))
    } catch {
      self.postMessage({ error: 'Could not rehearse the revision.' })
    }
    return
  }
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
      tray ??= storyboardTray()
      self.postMessage(tray.advance(pixels, data.hand, guidance, data.review))
    } else self.postMessage(interpret(pixels, options!, guidance))
  } catch (error) {
    console.error('Stroke planning failed', error)
    self.postMessage({ error: 'Could not plan the drawing. Try fewer passes.' })
  }
}

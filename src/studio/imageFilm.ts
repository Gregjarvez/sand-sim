import { extendEdges } from '../lightbox/edges.ts'
import { aiCols, aiRows, cols, rows, type PhotoOptions } from '../lightbox/photo.ts'
import type { PhotoReply } from '../lightbox/photo.worker.ts'
import type { Stroke } from '../lightbox/sand.ts'
import { finishScene } from '../lightbox/composition.ts'

export type Frame = {
  title: string
  prompt: string
  image?: HTMLImageElement
  x: number
  y: number
  zoom: number
}

// The same fit drives the alignment preview, the reference for the next
// illustration and the worker's target. Never bake the overlay into a frame.
export function fitFrame(frame: Frame, w = aiCols, h = aiRows) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  const image = frame.image!
  const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight)
  const width = Math.max(1, Math.round(image.naturalWidth * scale))
  const height = Math.max(1, Math.round(image.naturalHeight * scale))
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, w, h)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, Math.floor((w - width) / 2), Math.floor((h - height) / 2), width, height)
  const pixels = ctx.getImageData(0, 0, w, h)
  extendEdges(pixels.data, w, h, width, height)
  ctx.putImageData(pixels, 0, 0)
  const trim = 1 - 100 / frame.zoom
  if (trim) ctx.drawImage(canvas, w * trim * frame.x / 100, h * trim * frame.y / 100,
    w * (1 - trim), h * (1 - trim), 0, 0, w, h)
  return canvas
}

export async function planFilm(title: string, frames: Frame[], ai: boolean, signal: AbortSignal,
  progress: (index: number) => void) {
  const worker = new Worker(new URL('../lightbox/photo.worker.ts', import.meta.url), { type: 'module' })
  let strokes: Stroke[] = []
  try {
    for (const [index, frame] of frames.entries()) {
      signal.throwIfAborted()
      progress(index)
      const source = ai ? fitFrame(frame) : fitFrame(frame, cols, rows)
      const pixels = source.getContext('2d')!.getImageData(0, 0, source.width, source.height).data
      const options: PhotoOptions = {
        previous: index ? strokes : undefined, material: 'river', palette: 'mono',
        contrast: 1.1, detail: 0.85, texture: 0.6, relief: 0.35, passes: 3,
      }
      const marks = await new Promise<Stroke[]>((resolve, reject) => {
        signal.onabort = () => reject(signal.reason)
        worker.onerror = () => reject(Error('Photo planner failed. Try Classic.'))
        worker.onmessage = ({ data }: MessageEvent<PhotoReply>) => {
          if ('guidance' in data) return
          if ('error' in data) reject(Error(data.error))
          else resolve(data.strokes)
        }
        worker.postMessage({ pixels, ai, options }, [pixels.buffer])
      })
      if (!marks.length) throw Error('No new marks for scene ' + (index + 1) + '. Try a different image or crop.')
      strokes = finishScene(strokes.concat(marks), frame.title, 3, strokes.length + marks.length - 1, title)
    }
    return strokes
  } finally {
    signal.onabort = null
    worker.terminate()
  }
}

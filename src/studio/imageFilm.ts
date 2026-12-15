import { extendEdges } from '../lightbox/edges.ts'
import { aiCols, aiRows, cols, rows, type PhotoOptions } from '../lightbox/photo.ts'
import type { PhotoReply } from '../lightbox/photo.worker.ts'
import { sand, type Stroke } from '../lightbox/sand.ts'
import { finishScene } from '../lightbox/composition.ts'
import { applyContact, bareSeed } from '../lightbox/grains.ts'
import { gestures } from '../lightbox/gesture.ts'
import { warmLight } from '../lightbox/backlight.ts'
import { requestStudio, thumbnail } from './client.ts'
import { drawMarks } from './direction.ts'
import { validBeats } from '../lightbox/acting.ts'
import { chosenModel } from './models.ts'
import { sceneDirection, type SceneDirection } from './storyboard.ts'
import { clearTray, type Entrance, type Subject } from './continuity.ts'

export type Frame = {
  entrance?: Entrance
  subject?: Subject
  direction?: string
  hold?: number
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

export type Rehearsal = {
  method: 'classic' | 'local' | 'director'
  brief: string
  directions: Map<number, { key: string; plan: SceneDirection; marks: Stroke[] }>
  progress: (index: number) => void
  reveal: (index: number, stills: HTMLCanvasElement[], note: string) => void
}

function contactSheet(frames: Frame[], i: number, tray?: HTMLCanvasElement) {
  const sheet = document.createElement('canvas')
  sheet.width = 768
  sheet.height = 522
  const ctx = sheet.getContext('2d')!
  ctx.fillRect(0, 0, sheet.width, sheet.height)
  const panels = [i ? fitFrame(frames[i - 1]) : undefined, tray, fitFrame(frames[i]),
    frames[i + 1] ? fitFrame(frames[i + 1]) : undefined]
  panels.forEach((image, n) => {
    if (image) ctx.drawImage(image, n % 2 * 384, Math.floor(n / 2) * 261, 384, 261)
  })
  return thumbnail(sheet)
}

async function rehearse(bed: ReturnType<typeof sand>, marks: Stroke[], clearing: number, signal: AbortSignal) {
  const samples = gestures(marks).samples
  const stills: HTMLCanvasElement[] = []
  const checkpoints = new Set([0.25, 0.5, 0.75, 1].map(t => Math.floor((samples.length - 1) * t)))
  let stroke = -1
  let last = performance.now()
  for (const [i, sample] of samples.entries()) {
    if (sample.start) stroke++
    applyContact(bed, sample, samples[i - 1] ?? sample)
    if (performance.now() - last > 18) {
      await new Promise(resolve => setTimeout(resolve, 0))
      signal.throwIfAborted()
      last = performance.now()
    }
    const cleared = clearing && stroke === clearing - 1 && samples[i + 1]?.start
    if (cleared || checkpoints.has(i)) {
      bed.paint('river', warmLight, 0)
      const canvas = document.createElement('canvas')
      canvas.width = 680
      canvas.height = 462
      canvas.getContext('2d')!.drawImage(bed.canvas, 0, 0, 680, 462)
      stills.push(canvas)
    }
  }
  return stills
}

export async function planFilm(title: string, frames: Frame[], job: Rehearsal, signal: AbortSignal) {
  const worker = new Worker(new URL('../lightbox/photo.worker.ts', import.meta.url), { type: 'module' })
  const bed = sand(bareSeed())
  const ai = job.method !== 'classic'
  let strokes: Stroke[] = []
  const shots: SceneDirection['shots'][] = []
  let tray: HTMLCanvasElement | undefined
  let previous: Pick<SceneDirection, 'hold' | 'transition' | 'note' | 'shots'> | undefined
  try {
    for (const [index, frame] of frames.entries()) {
      signal.throwIfAborted()
      job.progress(index)
      const source = ai ? fitFrame(frame) : fitFrame(frame, cols, rows)
      let plan: SceneDirection | undefined
      if (job.method === 'director') {
        const { entrance, hold, direction, prompt, subject } = frame
        const context = {
          ...chosenModel(), image: contactSheet(frames, index, tray),
          question: job.brief.trim() || 'Direct this film.',
          scene: JSON.stringify({
            title, sequence: frames.map(f => f.title), scene: index + 1,
            entrance: index ? entrance : 'opening', subject, hold, direction, prompt, previous,
          }),
        }
        // A retry after an interrupted request must keep the earlier performances.
        // Include the actual tray, neighbours and model so an edit invalidates stale plans.
        const key = JSON.stringify(context)
        const cached = job.directions.get(index)
        if (cached?.key === key) plan = cached.plan
        else {
          const answer = await requestStudio({ ...context, intent: 'direct', history: [], attachment: 'photo' }, signal)
          signal.throwIfAborted()
          plan = sceneDirection.safeParse(answer).data
          if (!plan) throw Error('Invalid direction for scene ' + (index + 1) + '. Revise its notes and retry.')
          job.directions.delete(index)
          const marks = drawMarks(plan.marks, true)
          job.directions.set(index, { key, plan, marks })
        }
      }
      const requested = frame.entrance ?? 'auto'
      const entrance = !index ? 'carry' : requested === 'auto' ? plan?.transition ?? 'carry' : requested
      const subject = requested === 'auto' ? plan?.subject : frame.subject
      const clearing = entrance === 'carry' ? [] : clearTray(entrance === 'isolate'
        ? subject ?? { x: 50, y: 50, radius: 15 } : undefined)
      shots.push(plan?.shots.map(shot => ({
        ...shot, acting: shot.acting && validBeats(shot.acting) ? shot.acting : null,
      })) ?? [])
      const artist = plan?.artist
      const pixels = source.getContext('2d')!.getImageData(0, 0, source.width, source.height).data
      const options: PhotoOptions = {
        marks: plan ? job.directions.get(index)?.marks : undefined,
        previous: clearing, material: 'river', palette: 'mono', regions: artist?.regions,
        contrast: (artist?.contrast ?? 110) / 100, detail: (artist?.detail ?? 85) / 100,
        texture: (artist?.texture ?? 60) / 100, relief: (artist?.relief ?? 35) / 100, passes: artist?.passes ?? 3,
      }
      const marks = await new Promise<Stroke[]>((resolve, reject) => {
        signal.onabort = () => reject(signal.reason)
        worker.onerror = () => reject(Error('Photo planner failed. Try Classic.'))
        worker.onmessage = ({ data }: MessageEvent<PhotoReply>) => {
          if ('guidance' in data) return
          if ('error' in data) reject(Error(data.error))
          else resolve(data.strokes)
        }
        worker.postMessage({ pixels, ai, options, film: true }, [pixels.buffer])
      })
      signal.onabort = null
      const batch = clearing.concat(marks)
      if (!batch.length) throw Error('No new marks for scene ' + (index + 1) + '. Try a different image or crop.')
      const hold = frame.hold ?? plan?.hold ?? 3
      strokes = finishScene(strokes.concat(batch), frame.title || 'Scene ' + (index + 1), hold, strokes.length + batch.length - 1, title)
      const stills = await rehearse(bed, batch, clearing.length, signal)
      signal.throwIfAborted()
      const priorTray = tray
      tray = stills.at(-1)
      previous = plan && { transition: entrance, hold, note: plan.note, shots: plan.shots }
      const camera = plan?.shots.map(s => s.angle + ' · ' + s.motion).join(', ')
      const note = [index ? entrance : 'Opening', hold + 's hold', plan?.note, camera].filter(Boolean).join(' · ')
      job.reveal(index, priorTray ? [priorTray, ...stills] : stills, note)
    }
    return { strokes, shots }
  } finally {
    signal.onabort = null
    worker.terminate()
    bed.dispose()
  }
}

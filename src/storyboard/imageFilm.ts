import { rehearsalChecks } from '../ai/autoReview.ts'
import { extendEdges } from '../photo/edges.ts'
import { aiCols, aiRows } from '../photo/guidance.ts'
import type { PhotoReply, Rehearsed, SceneRequest } from '../photo/photo.worker.ts'
import type { SceneHand } from '../photo/entrance.ts'
import { riverProof, type Stroke } from '../sand/sand.ts'
import { finishScene } from '../story/composition.ts'
import { requestStudio, thumbnail } from '../ai/client.ts'
import { drawMarks, performanceNotes } from '../ai/direction.ts'
import { validBeats } from '../robot/acting.ts'
import { chosenModel } from '../ui/modelMenus.ts'
import { storyboardRevision } from '../ai/repair.ts'
import { sceneDirection, type SceneDirection } from '../ai/storyboard.ts'
import type { Entrance, Subject } from '../photo/continuity.ts'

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
  method: 'classic' | 'fidelity' | 'orbit' | 'local' | 'director'
  brief: string
  // An explicit recheck must never replace a saved film with a partial review.
  recheck?: boolean
  // Seconds the arm may spend on each scene.
  length: number
  directions: Map<number, { key: string; plan: SceneDirection; marks: Stroke[] }>
  progress: (index: number, stage?: string) => void
  // The finished sand of each scene, once its strokes are planned.
  reveal: (index: number, sand: HTMLCanvasElement, note: string) => void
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

// Keep a small copy of the reveal. The next frame reuses the same lamp.
function reveal(canvas: HTMLCanvasElement) {
  const still = document.createElement('canvas')
  still.width = 680
  still.height = 462
  still.getContext('2d')!.drawImage(canvas, 0, 0, 680, 462)
  return still
}

export async function planFilm(title: string, frames: Frame[], job: Rehearsal, signal: AbortSignal) {
  const worker = new Worker(new URL('../photo/photo.worker.ts', import.meta.url), { type: 'module' })
  const proof = riverProof()
  const ai = job.method === 'local' || job.method === 'director'
  const model = chosenModel()
  async function rehearse(request: SceneRequest) {
    signal.throwIfAborted()
    try {
      const { entrance, hand, surface } = await new Promise<Rehearsed>((resolve, reject) => {
        signal.onabort = () => reject(signal.reason)
        worker.onerror = () => reject(Error('Photo planner failed. Try Classic.'))
        worker.onmessage = ({ data }: MessageEvent<PhotoReply>) => {
          if ('error' in data) reject(Error(data.error))
          else if ('hand' in data) resolve(data)
        }
        worker.postMessage(request, 'pixels' in request ? [request.pixels.buffer] : [])
      })
      signal.throwIfAborted()
      return { entrance, hand, tray: reveal(proof.render(surface)) }
    } finally {
      signal.onabort = null
    }
  }
  let strokes: Stroke[] = []
  const shots: SceneDirection['shots'][] = []
  // The pause each scene gets when its card leaves the hold on Auto.
  const holds: number[] = []
  let tray: HTMLCanvasElement | undefined
  let previous: Pick<SceneDirection, 'hold' | 'transition' | 'note' | 'shots'> | undefined
  try {
    const check = await rehearsalChecks(model, signal, job.progress)
    signal.throwIfAborted()
    if (job.recheck && !check) throw Error('Jev is unavailable. Your saved film is unchanged.')
    for (const [index, frame] of frames.entries()) {
      signal.throwIfAborted()
      job.progress(index)
      const source = fitFrame(frame)
      let plan: SceneDirection | undefined
      if (job.method === 'director') {
        const { entrance, hold, direction, prompt, subject } = frame
        const context = {
          ...model, image: contactSheet(frames, index, tray),
          question: job.brief.trim() || 'Direct this film.',
          scene: JSON.stringify({
            title, sequence: frames.map(f => f.title), scene: index + 1,
            entrance: index ? entrance : 'opening', subject, hold, direction, prompt, previous, sceneSeconds: job.length,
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
          plan.shots = performanceNotes(plan.shots)
          job.directions.delete(index)
          const marks = drawMarks(plan.marks, true)
          job.directions.set(index, { key, plan, marks })
        }
      }
      shots.push(plan?.shots.map(shot => ({
        ...shot, acting: shot.acting && validBeats(shot.acting) ? shot.acting : null,
      })) ?? [])
      const artist = plan?.artist
      const pixels = source.getContext('2d')!.getImageData(0, 0, source.width, source.height).data
      const hand: SceneHand = {
        fidelity: job.method === 'fidelity',
        orbit: job.method === 'orbit',
        entrance: index ? frame.entrance ?? 'auto' : 'carry', subject: frame.subject,
        marks: plan ? job.directions.get(index)?.marks : undefined,
        regions: artist?.regions, contrast: (artist?.contrast ?? 110) / 100, seconds: job.length,
      }
      const first = await rehearse({ pixels, ai, hand, review: !!check })
      if (!first.hand.length) throw Error('No new marks for scene ' + (index + 1) + '. Try a different image or crop.')
      const review = await check?.(index, first, frame.prompt.trim() || frame.title, {
        kind: 'storyboard', target: plan ? source : undefined,
        drawing: {
          contrast: artist?.contrast ?? 110,
          regions: artist?.regions.map(({ x, y, radius }) => ({ x, y, radius })) ?? [],
          marks: plan?.marks.map(({ tool, width, pressure, points }) => ({ tool, width, pressure, points })) ?? [],
          ...(plan && { direction: frame.direction, entrance: first.entrance, note: plan.note }),
        },
        async redraw(revision) {
          const { contrast, regions, marks } = storyboardRevision.parse(revision)
          const result = await rehearse({ redraw: {
            contrast: contrast / 100, marks: drawMarks(marks, true),
            regions: regions.map(region => ({ ...region, label: 'Focus', order: 'natural' })),
          } })
          if (!result.hand.length) throw Error('No marks in the redraw.')
          return result
        },
      })
      signal.throwIfAborted()
      if (job.recheck && review?.incomplete)
        throw Error('Could not finish checking scene ' + (index + 1) + '. Your saved film is unchanged.')
      const chosen = review?.winner ?? first
      if (check) worker.postMessage({ redrawn: chosen !== first })
      const { entrance, hand: batch } = chosen
      holds.push(plan?.hold ?? 3)
      const hold = frame.hold ?? holds[index]
      strokes = finishScene(strokes.concat(batch), frame.title || 'Scene ' + (index + 1), hold, strokes.length + batch.length - 1, title,
        frame.prompt.trim() ? { required: frame.prompt.trim() } : undefined)
      tray = chosen.tray
      previous = plan && { transition: entrance, hold, note: plan.note, shots: plan.shots }
      const note = [index ? entrance : 'Opening', hold + 's hold', plan?.note, review?.note].filter(Boolean).join(' · ')
      job.reveal(index, tray, note)
    }
    return { strokes, shots, holds }
  } finally {
    signal.onabort = null
    worker.terminate()
    proof.dispose()
  }
}

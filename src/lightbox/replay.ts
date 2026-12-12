import { type Stroke, width, height } from './sand.ts'
import { flatBed, physicalBed, type Bed, type Edit } from './bed.ts'
import { createStage, left, top, type Artifact } from './stage.ts'
import type { TableModel } from './model.ts'
import { hand } from './hand.ts'
import { gestures } from './gesture.ts'
import type { Material } from './film.ts'
import { bowlProgress, scooped, timeline } from './prelude.ts'
import { supplyForFilm } from './deposition.ts'
import { fallingSand } from './stream.ts'
import { flameAt } from './stage/candle.ts'

export type FilmSettings = { material: Material; pour: boolean; artifact: Artifact | TableModel; seconds?: number }

export async function replay(
  canvas: HTMLCanvasElement,
  filmFrames = 0,
  mode: Bed['backend'] | 'auto' = 'auto',
  fallback?: (error: Error) => void,
) {
  const c = canvas.getContext('2d', { alpha: false })!
  const supply = supplyForFilm()
  let falling: ReturnType<typeof fallingSand> | undefined
  let settings: FilmSettings = { material: 'river', pour: true, artifact: 'candle' }
  let motion = gestures([])
  let film = timeline(motion, settings.pour)
  let bed: Bed
  // Preview can recover the current drawing from saved contacts after a
  // device loss. An export must finish with the solver the artist saw.
  function recover(error: Error) {
    if (mode !== 'auto') return
    bed?.dispose()
    bed = flatBed()
    bed.load(motion.samples, 'replace')
    fallback?.(error)
  }
  if (mode === '2d') bed = flatBed()
  else {
    try {
      bed = await physicalBed(recover, !filmFrames)
    } catch (error) {
      if (mode === '3d') throw error
      recover(error instanceof Error ? error : Error('Unable to start WebGPU'))
    }
  }
  const stage = createStage()
  function reset(strokes: Stroke[], edit: Edit = 'replace') {
    motion = gestures(strokes)
    film = timeline(motion, settings.pour)
    bed.load(motion.samples, edit)
  }
  function configure(next: FilmSettings) {
    if (next.pour !== settings.pour) film = timeline(motion, next.pour)
    settings = { ...next }
  }
  function draw(progress: number, withHand: boolean, guide?: HTMLImageElement, opacity = 0, settling?: number) {
    const { duration, firstContact, lead } = film
    const time = progress * duration
    const range = time < lead ? supply.at(time) : undefined
    const contactTime = settling === undefined ? time - firstContact : (motion.samples.at(-1)?.t ?? 0) + settling
    bed.seek(contactTime, range, settings.material)
    c.save()
    c.scale(canvas.width / 1080, canvas.height / 1920)
    // The hand and the pour can be retimed. Ambient motion (steam, flame)
    // keeps real seconds even when a drawing is cut down to a short clip.
    const screenTime = progress * (settings.seconds || Math.ceil(duration))
    stage.draw(c, screenTime, settings.artifact, lead ? bowlProgress(time) : 1, settings.material)
    if (filmFrames && typeof settings.artifact !== 'string' && !stage.canImport) {
      c.restore()
      throw Error('WebGL could not render the imported object. Select a built-in object or retry.')
    }
    c.save()
    c.translate(left, top)
    c.beginPath()
    c.rect(0, 0, width, height)
    c.clip()
    c.drawImage(bed.canvas, 0, 0)
    // Light from exposed glass blooms into neighbouring grains.
    c.save()
    c.globalAlpha = 0.17
    c.globalCompositeOperation = 'screen'
    c.imageSmoothingQuality = 'high'
    c.drawImage(bed.halo, 0, 0, width, height)
    c.restore()
    if (range) {
      falling ??= fallingSand()
      if (range.bouncing < range.last) falling.draw(c, range, bed.field, settings.material)
    }
    if (guide) {
      const scale = Math.min(width / guide.naturalWidth, height / guide.naturalHeight)
      const w = guide.naturalWidth * scale,
        h = guide.naturalHeight * scale
      c.globalAlpha = opacity
      c.globalCompositeOperation = 'multiply'
      c.drawImage(guide, (width - w) / 2, (height - h) / 2, w, h)
    }
    c.restore()
    const pose = withHand && film.pose(time)
    if (pose) {
      const shutter = []
      if (filmFrames) {
        const span = (duration * 0.5) / filmFrames
        const displacement = Math.hypot(pose.vx, pose.vy) * span * 1000
        const steps = Math.min(6, Math.ceil(displacement / 2.5))
        if (steps > 1)
          for (let i = 0; i < steps; i++) {
            shutter.push(film.pose(time + span * ((i + 0.5) / steps - 0.5)) ?? pose)
          }
      }
      const amount = range ? scooped(time) * (1 - supply.counts[range.last] / bed.grainCount) : 0
      const flame = settings.artifact === 'candle' ? flameAt(screenTime).strength : 0
      hand(c, pose, shutter, bed.halo, amount, settings.material, flame)
    }
    c.restore()
  }
  return {
    reset,
    draw,
    configure,
    dispose() {
      stage.dispose()
      falling?.dispose()
      bed.dispose()
    },
    get backend() {
      return bed.backend
    },
    get canImport() {
      return stage.canImport
    },
    get grainCount() {
      return bed.grainCount
    },
    get score() {
      return film.score(settings.material, supply.prelude)
    },
    get lead() {
      return film.lead
    },
    get duration() {
      return film.duration
    },
  }
}

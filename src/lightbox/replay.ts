import { type Stroke, width, height } from './sand.ts'
import { flatBed, physicalBed, type Bed, type Edit } from './bed.ts'
import { table, left, top } from './stage.ts'
import { hand } from './hand.ts'
import { gestures } from './gesture.ts'

export async function replay(
  canvas: HTMLCanvasElement,
  filmFrames = 0,
  mode: Bed['backend'] | 'auto' = 'auto',
  fallback?: (error: Error) => void,
) {
  const c = canvas.getContext('2d', { alpha: false })!
  const bg = table()
  let motion = gestures([])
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
  function reset(strokes: Stroke[], edit: Edit = 'replace') {
    motion = gestures(strokes)
    bed.load(motion.samples, edit)
  }
  function draw(progress: number, withHand: boolean, guide?: HTMLImageElement, opacity = 0, settling?: number) {
    const { samples, duration, intro } = motion
    const time = progress * duration - intro
    bed.seek(settling === undefined ? time : (samples.at(-1)?.t ?? 0) + settling)
    c.save()
    c.scale(canvas.width / 1080, canvas.height / 1920)
    c.drawImage(bg, 0, 0)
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
    if (guide) {
      const scale = Math.min(width / guide.naturalWidth, height / guide.naturalHeight)
      const w = guide.naturalWidth * scale,
        h = guide.naturalHeight * scale
      c.globalAlpha = opacity
      c.globalCompositeOperation = 'multiply'
      c.drawImage(guide, (width - w) / 2, (height - h) / 2, w, h)
    }
    c.restore()
    const pose = withHand && motion.pose(time)
    if (pose) {
      const shutter = []
      if (filmFrames) {
        const span = (duration * 0.5) / filmFrames
        const displacement = Math.hypot(pose.vx, pose.vy) * span * 1000
        const steps = Math.min(6, Math.ceil(displacement / 2.5))
        if (steps > 1)
          for (let i = 0; i < steps; i++) {
            shutter.push(motion.pose(time + span * ((i + 0.5) / steps - 0.5)) ?? pose)
          }
      }
      hand(c, pose, shutter, bed.halo)
    }
    c.restore()
  }
  return {
    reset,
    draw,
    dispose: () => bed.dispose(),
    get backend() {
      return bed.backend
    },
    get grainCount() {
      return bed.grainCount
    },
    scrapeGain: (seconds: number) => motion.scrapeGain(seconds),
    get duration() {
      return motion.duration
    },
  }
}

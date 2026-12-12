import { sand, type Stroke, width, height } from './sand.ts'
import { table, left, top } from './stage.ts'
import { hand } from './hand.ts'
import { gestures } from './gesture.ts'

export function replay(canvas: HTMLCanvasElement, filmFrames = 0) {
  const c = canvas.getContext('2d', { alpha: false })!
  const bg = table(),
    bed = sand()
  let motion = gestures([])
  let count = 0
  function reset(strokes: Stroke[], extend = false) {
    motion = gestures(strokes)
    // Appending points never changes the prefix of a stroke.
    if (!extend && count > 0) {
      count = 0
      bed.reset()
    }
  }
  function draw(progress: number, withHand: boolean, guide?: HTMLImageElement, opacity = 0) {
    const { samples, duration, intro } = motion
    const time = progress * duration - intro
    if (count > 0 && samples[count - 1].t > time) {
      bed.reset()
      count = 0
    }
    while (count < samples.length && samples[count].t <= time) {
      const s = samples[count++]
      const prev = s.start ? s : samples[count - 2]
      bed.push(s.x, s.y, s.r, s.x - prev.x, s.y - prev.y, s.tool, s.pressure)
    }
    bed.paint()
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
    grainCount: bed.grainCount,
    scrapeGain: (seconds: number) => motion.scrapeGain(seconds),
    get duration() {
      return motion.duration
    },
  }
}

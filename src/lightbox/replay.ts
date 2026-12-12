import { sand, type Stroke, width, height } from './sand.ts'
import { table, left, top } from './stage.ts'
import { hand } from './hand.ts'

type Sample = {
  x: number
  y: number
  r: number
  tool: Stroke['tool']
  t: number
  pressure: number
  palm: number
  lift: number
  start?: boolean
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t

// Pre-sample by distance so pointer event frequency and playback frame rate
// don't change which grains a stroke displaces.
function path(strokes: Stroke[]) {
  const samples: Sample[] = []
  let t = 0
  for (const { points, radius, tool, speed = 1, pressure = 1 } of strokes) {
    if (!points.length) continue
    // Keep the wrist stable through small radius fluctuations. Change
    // from fingertip to palm while the hand is lifted between strokes.
    const palm = Math.min(1, Math.max(0, (radius - 18) / 70))
    const [x, y, w = 1] = points[0]
    const previous = samples.at(-1)
    const distance = previous ? Math.hypot(x - previous.x, y - previous.y) : 0
    t += previous ? Math.sqrt(distance) * 11 + 0.28 * distance + 50 : 0
    samples.push({ x, y, r: radius * w, tool, pressure, palm, t, lift: distance, start: true })
    // Space broad, light contacts closer together to avoid concentric
    // ridges. Adjust pickup for the two passes over each patch.
    const spacing = pressure < 0.55 ? 0.145 : 0.29
    const pickup = pressure < 0.55 ? 1 - Math.sqrt(1 - pressure) : pressure
    let pending = 0
    for (let i = 1; i < points.length; i++) {
      const [ax, ay, a = 1] = points[i - 1],
        [bx, by, b = 1] = points[i]
      const len = Math.hypot(bx - ax, by - ay)
      const span = len / speed
      while (pending < len) {
        const u = pending / len,
          r = radius * mix(a, b, u)
        if (pending > 0 || i > 1)
          samples.push({
            x: mix(ax, bx, u),
            y: mix(ay, by, u),
            r,
            tool,
            pressure: pickup,
            palm,
            t: t + span * u,
            lift: 0,
          })
        pending += Math.max(1, r * spacing)
      }
      pending -= len
      t += span
    }
  }
  return samples
}

export function replay(canvas: HTMLCanvasElement) {
  const c = canvas.getContext('2d', { alpha: false })!
  const bg = table(),
    bed = sand()
  let samples: Sample[] = []
  let count = 0
  function reset(strokes: Stroke[], extend = false) {
    samples = path(strokes)
    // Appending points never changes the prefix of a stroke.
    if (!extend && count > 0) {
      count = 0
      bed.reset()
    }
  }
  function draw(progress: number, withHand: boolean, guide?: HTMLImageElement, opacity = 0) {
    const last = samples.at(-1)
    const time = (progress / 0.84) * (last?.t ?? 0)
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
    const a = samples[count - 1],
      b = samples[count] ?? a
    if (withHand && a && progress < 0.9) {
      const u = b.t === a.t ? 0 : (time - a.t) / (b.t - a.t)
      const f = b.lift ? u * u * (3 - 2 * u) : u
      const lift = Math.min(1, b.lift / 218) * Math.sin(u * Math.PI)
      const exit = Math.max(0, (progress - 0.84) / 0.06) ** 2
      const x = mix(a.x, b.x, f),
        y = mix(a.y, b.y, f)
      // Move the centre of pressure from fingertip to heel of the hand
      // continuously, including while crossing between separate gestures.
      const contact = mix(a.palm, b.palm, f)
      hand(c, left + x, top + y, contact, lift, progress, exit)
    }
    c.restore()
  }
  return { reset, draw, grainCount: bed.grainCount }
}

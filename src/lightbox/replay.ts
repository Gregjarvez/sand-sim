import { sand, type Stroke, width, height } from './sand.ts'
import { table, glass, hand } from './stage.ts'

type Sample = { x: number; y: number; r: number; tool: Stroke['tool']; t: number; lift: number; start?: boolean }
const mix = (a: number, b: number, t: number) => a + (b - a) * t

// Pre-sample by distance so pointer event frequency and playback frame rate
// don't change which grains a stroke displaces.
function path(strokes: Stroke[]) {
  const samples: Sample[] = []
  let t = 0
  for (const { points, radius, tool, speed = 1 } of strokes) {
    if (!points.length) continue
    const [x, y, w = 1] = points[0]
    const previous = samples.at(-1)
    const distance = previous ? Math.hypot(x - previous.x, y - previous.y) : 0
    t += previous ? Math.sqrt(distance) * 11 + 0.28 * distance + 50 : 0
    samples.push({ x, y, r: radius * w, tool, t, lift: distance, start: true })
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
          samples.push({ x: mix(ax, bx, u), y: mix(ay, by, u), r, tool, t: t + span * u, lift: 0 })
        pending += Math.max(1, r * 0.29)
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
    arm = hand(),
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
      bed.push(s.x, s.y, s.r, s.x - prev.x, s.y - prev.y, s.tool)
    }
    bed.paint()
    c.save()
    c.scale(canvas.width / 1080, canvas.height / 1920)
    c.drawImage(bg, 0, 0)
    glass(c)
    c.save()
    c.beginPath()
    c.roundRect(0, 0, width, height, 22)
    c.clip()
    c.drawImage(bed.canvas, 0, 0)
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
      const lift = b.lift ? Math.sin(u * Math.PI) : 0
      const exit = Math.max(0, (progress - 0.84) / 0.06) ** 2
      const x = mix(a.x, b.x, f),
        y = mix(a.y, b.y, f)
      c.translate(x + 490 * exit, y + 1500 * exit - 18 * lift)
      c.rotate((x - width * 0.74) * 0.00074 + 0.055 * Math.sin(progress * 14))
      // Move the centre of pressure from fingertip to heel of the hand
      // continuously, including while crossing between separate gestures.
      const palm = (r: number) => Math.min(1, Math.max(0, (r - 16) / 74))
      const contact = mix(palm(a.r), palm(b.r), f)
      const scale = 0.72 + 0.05 * lift + 0.08 * contact
      c.scale(scale, scale)
      c.shadowColor = '#1d0e06a3'
      c.shadowOffsetX = canvas.width * (0.009 + 0.016 * lift)
      c.shadowOffsetY = canvas.width * (0.008 + 0.012 * lift)
      c.shadowBlur = canvas.width * (0.012 + 0.018 * lift)
      c.drawImage(arm, -194 - 125 * contact, -40 - 335 * contact)
    }
    c.restore()
  }
  return { reset, draw, grainCount: bed.grainCount }
}

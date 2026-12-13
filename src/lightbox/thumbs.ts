import { height, width, type Stroke } from './sand.ts'

// A small plan of a drawing for the example cards: light grooves through
// a full bed, or poured sand and lifted light on bare glass.
export function paintThumb(canvas: HTMLCanvasElement, strokes: Stroke[], glass: boolean) {
  const c = canvas.getContext('2d')
  if (!c) return
  const w = canvas.width,
    h = canvas.height
  const k = Math.min(w / width, h / height)
  const fill = c.createRadialGradient(w * 0.45, h * 0.4, 0, w / 2, h / 2, w * 0.7)
  if (glass) {
    fill.addColorStop(0, '#fff3d9')
    fill.addColorStop(1, '#efd3a3')
  } else {
    fill.addColorStop(0, '#8a6038')
    fill.addColorStop(1, '#4b3019')
  }
  c.fillStyle = fill
  c.fillRect(0, 0, w, h)
  c.save()
  c.translate((w - width * k) / 2, (h - height * k) / 2)
  c.scale(k, k)
  c.lineCap = c.lineJoin = 'round'
  for (const stroke of strokes) {
    const pour = stroke.action === 'pour'
    const strength = Math.max(0.15, Math.min(1, stroke.pressure ?? 1))
    if (pour) {
      c.globalCompositeOperation = 'multiply'
      c.strokeStyle = c.fillStyle = `rgba(120, 78, 40, ${0.28 + 0.5 * strength})`
    } else {
      c.globalCompositeOperation = glass ? 'source-over' : 'screen'
      // Broad sweeps and blends only thin the sand, so keep them faint.
      const soft = stroke.tool === 'palm' || stroke.tool === 'blend'
      c.strokeStyle = c.fillStyle = glass
        ? `rgba(255, 246, 226, ${0.4 + 0.5 * strength})`
        : `rgba(255, 228, 176, ${soft ? 0.22 : 1})`
    }
    // Keep fine grooves visible at thumbnail size.
    const radius = Math.max(stroke.radius, 1.6 / k)
    const [first, ...rest] = stroke.points
    if (!first) continue
    if (!rest.length) {
      c.beginPath()
      c.arc(first[0], first[1], radius, 0, 2 * Math.PI)
      c.fill()
      continue
    }
    c.lineWidth = 2 * radius
    c.beginPath()
    c.moveTo(first[0], first[1])
    for (const [x, y] of rest) c.lineTo(x, y)
    c.stroke()
  }
  c.restore()
}

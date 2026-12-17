import { bladeEdge } from '../engine/blade.ts'
import { gestures } from '../tools/gesture.ts'
import { height, width, type Stroke } from '../sand/sand.ts'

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
    const profile = stroke.expression?.pressure
    const variable = stroke.expression?.aperture || stroke.expression?.pitch || stroke.expression?.gather
    const peak = variable && profile?.length ? Math.max(...profile) : stroke.pressure ?? 1
    const strength = Math.max(0.15, Math.min(1, peak))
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
    if (variable) {
      // Use the moving opening, including the dry follow-through. Fill
      // the overlapping footprints together so the ink stays translucent.
      c.beginPath()
      for (const { x, y, r, gather, lip, angle = 0 } of gestures([stroke]).samples) {
        if (!r) continue
        if (gather) {
          // The thumbnail must leave standing the same island that the
          // sliding blade rolls around during playback.
          const pad = bladeEdge(r, !!lip)
          const u = Math.cos(angle), v = Math.sin(angle)
          const dx = u * (r - pad), dy = v * (r - pad)
          c.moveTo(x + dx + v * pad, y + dy - u * pad)
          c.arc(x + dx, y + dy, pad, angle - Math.PI / 2, angle + Math.PI / 2)
          c.arc(x - dx, y - dy, pad, angle + Math.PI / 2, angle + 1.5 * Math.PI)
          c.closePath()
          continue
        }
        c.moveTo(x + r, y)
        c.arc(x, y, r, 0, 2 * Math.PI)
      }
      c.fill()
      continue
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

import { height, width, type Stroke } from '../lightbox/sand.ts'
import type { SceneDirection } from './storyboard.ts'

export type Subject = SceneDirection['subject']
export type Entrance = SceneDirection['transition'] | 'auto'

// Broad alternating suction passes. Split each pass outside the subject
// plus the tool's contact radius so even the ends of strokes miss it.
export function clearTray(subject?: Subject): Stroke[] {
  const radius = 56
  const rows = Math.ceil(height / radius)
  const marks: Stroke[] = []
  const cx = width * (subject?.x ?? 0) / 100
  const cy = height * (subject?.y ?? 0) / 100
  const margin = width * (subject?.radius ?? 0) / 100 + radius
  for (let row = 0; row < rows; row++) {
    const y = height * (row + 0.5) / rows
    const gap = subject && Math.abs(y - cy) < margin ? Math.sqrt(margin ** 2 - (y - cy) ** 2) : 0
    const segments = gap ? [[0, cx - gap], [cx + gap, width]] : [[0, width]]
    for (const [a, b] of row % 2 ? segments.reverse() : segments) {
      if (a >= b) continue
      marks.push({ action: 'lift', tool: 'finger', radius, points: row % 2 ? [[b, y], [a, y]] : [[a, y], [b, y]] })
    }
  }
  return marks
}

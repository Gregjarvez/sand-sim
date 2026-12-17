import { height, width, type Stroke } from '../sand/sand.ts'

// The part of the last picture that stays, in percentages of the glass.
export type Subject = { x: number; y: number; radius: number }
// How a scene takes over the sand of the one before it.
export const transitions = ['carry', 'clear', 'isolate'] as const
export type Entrance = typeof transitions[number] | 'auto'

// Broad alternating suction passes. Split each pass outside the subject
// plus the tool's contact radius so even the ends of strokes miss it.
export function clearTray(subject?: Subject, radius = 56, rows = Math.ceil(height / radius)): Stroke[] {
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

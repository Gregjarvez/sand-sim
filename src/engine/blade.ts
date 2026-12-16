// The telescoping lip is a thin strip. Its radius is half its length, tip to
// tip, and the sand rides in front of it as a pile, not under it as a pad.
export const bladeReach = 140
export const bladeEdge = (radius: number) => Math.min(4, radius * 0.28)

// Half the width cleared by a blade rolled away from square, and back.
export const bladeSwath = (radius: number, skew: number) => {
  const edge = bladeEdge(radius)
  return edge + (radius - edge) * Math.cos(skew)
}
export const bladeFor = (half: number, skew = 0) => half / bladeSwath(1, skew) < 4 / 0.28
  ? half / bladeSwath(1, skew) : 4 + (half - 4) / Math.cos(skew)

// How far a load of dry sand reaches from the face that holds it. It is a
// wedge at 34 degrees, with its middle a third of the way out. The load is
// in grains for each pixel of the blade.
export const wedge = (load: number) => Math.sqrt(2 * 0.79 / Math.tan(34 * Math.PI / 180) * Math.max(0, load))

// Soft bristles splay into a patch about a quarter as deep as it is long.
// A narrow brush is round.
export const bristleDepth = (radius: number) => Math.max(Math.min(radius, 8), radius * 0.28)

// Tufts part under load, so some of the sand always stays in the gaps.
// Their places in the ferrule are fixed, which draws streaks along a pass.
export const tuftWidth = 5
export const tuft = (lane: number) => {
  const h = Math.imul(lane ^ 0x2f6b, 0x5bd1e995) >>> 0
  return 0.3 + 1.5 * (((h ^ (h >>> 15)) >>> 0) / 4294967296)
}

// The input is distance on glass per second of the authored movement.
// A seek or export at another frame rate must not affect runout.
export function momentum(velocity: number) {
  return Math.min(1, Math.max(0, velocity / 1250))
}

type BladePoint = {
  x: number
  y: number
  r: number
  // Along the edge. It defaults to square across the heading.
  angle?: number
  heading?: number
  velocity?: number
  pressure: number
}

// A rotating blade can sweep a wide arc even when its centre hardly moves.
// Sample both ends closely enough that the rounded edge overlaps itself.
// A solver that clears all the glass between two steps can take longer ones:
// `stride` times along the path and `swing` times through a turn.
export function rollBlade(
  a: BladePoint, b: BladePoint, emit: (from: BladePoint, to: BladePoint, u: number) => void, stride = 1, swing = 1,
) {
  const start = a.angle ?? (a.heading ?? 0) + Math.PI / 2
  const end = b.angle ?? (b.heading ?? 0) + Math.PI / 2
  const turn = end - start
  const travel = Math.hypot(b.x - a.x, b.y - a.y) / stride + Math.max(a.r, b.r) * Math.abs(turn) / swing + Math.abs(a.r - b.r)
  const spacing = Math.max(1, bladeEdge(Math.min(a.r, b.r)))
  const steps = Math.ceil(travel / spacing)
  let from = a.angle === undefined ? { ...a, angle: start } : a
  for (let i = 1; i < steps; i++) {
    const u = i / steps
    const mix = (p: number, q: number) => p + (q - p) * u
    const to = {
      x: mix(a.x, b.x), y: mix(a.y, b.y), r: mix(a.r, b.r),
      angle: start + turn * u,
      velocity: mix(a.velocity ?? 0, b.velocity ?? 0),
      pressure: mix(a.pressure, b.pressure),
    }
    emit(from, to, u)
    from = to
  }
  emit(from, b.angle === undefined ? { ...b, angle: end } : b, 1)
}

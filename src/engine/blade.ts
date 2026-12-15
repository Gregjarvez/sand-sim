// A rounded edge spans the same tip-to-tip width as the original pad.
// The rest of the radius is the length of its straight half-section.
export const bladeThickness = 0.28

// The input is distance on glass per second of the authored movement.
// A seek or export at another frame rate must not affect runout.
export function momentum(velocity: number) {
  return Math.min(1, Math.max(0, velocity / 1250))
}

type BladePoint = {
  x: number
  y: number
  r: number
  angle?: number
  velocity?: number
  pressure: number
}

// A rotating blade can sweep a wide arc even when its centre hardly moves.
// Sample both ends closely enough that the rounded edge overlaps itself.
export function rollBlade(a: BladePoint, b: BladePoint, emit: (from: BladePoint, to: BladePoint, u: number) => void) {
  const start = a.angle ?? 0
  const turn = (b.angle ?? start) - start
  const travel = Math.hypot(b.x - a.x, b.y - a.y) + Math.max(a.r, b.r) * Math.abs(turn) + Math.abs(a.r - b.r)
  const spacing = Math.max(1, Math.min(10, Math.min(a.r, b.r) * bladeThickness))
  const steps = Math.ceil(travel / spacing)
  let from = a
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
  emit(from, b, 1)
}

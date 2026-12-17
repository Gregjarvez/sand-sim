import { components } from './shapeField.ts'
import { artist } from '../drawing/artist.ts'
import { width, type Point, type Stroke } from '../sand/sand.ts'

// A small round highlight can disappear entirely when thinned to a
// centreline. A star can lose one or more of its points. Read compact
// shapes before thinning, keeping the size, orientation and individual
// points of the source. Other shapes go to the usual contour planner.
export function details(mask: Uint8Array, cols: number, light: boolean, active: (i: number) => boolean) {
  const scale = width / cols
  const handled = new Uint8Array(mask.length)
  const marks: Stroke[] = []
  for (const cells of components(mask, cols)) {
    if (cells.length < 22 || cells.length > 40000 || !cells.every(active)) continue
    let x = 0, y = 0
    for (const i of cells) {
      x += i % cols + 0.5
      y += Math.floor(i / cols) + 0.5
    }
    x /= cells.length
    y /= cells.length
    if (!mask[Math.floor(y) * cols + Math.floor(x)]) continue
    const u = (i: number) => i % cols + 0.5 - x, v = (i: number) => Math.floor(i / cols) + 0.5 - y
    const distance = (i: number) => Math.hypot(u(i), v(i))
    const radius = cells.reduce((r, i) => Math.max(r, distance(i)), 0) + 0.5
    const fill = cells.length / (Math.PI * radius ** 2)
    const centre: Point = [x * scale, y * scale]
    const points: Point[] = [centre]
    let size = scale * Math.sqrt(cells.length / Math.PI)
    // A single boundary pixel can change the apparent area of a tiny
    // light by a quarter. Keep that allowance below the smallest star.
    if (fill > (radius < 7 ? 0.64 : 0.79) && size < (light ? 78 : 28)) {
      // Press and roll for the larger lights. The fingertip nudges the
      // sand outwards all the way round the edge.
      if (light && size > 19) {
        for (let j = 1; j <= 40; j++) {
          const angle = j * Math.PI / 15
          const r = size * 0.32 * Math.min(1, j / 10)
          points.push([centre[0] + r * Math.cos(angle), centre[1] + r * Math.sin(angle)])
        }
        size *= 0.68
      }
    } else {
      if (fill < 0.24 || fill > 0.59 || radius < 7 || radius > (light ? 170 : 90)) continue
      // Find the farthest pixel of each distinct ray. Require a filled
      // centre and separate valleys, so a bent line stays a bent line.
      const tips: number[] = []
      const angle = (i: number) => Math.atan2(v(i), u(i))
      for (const i of cells.filter(i => distance(i) > radius * 0.75).sort((a, b) => distance(b) - distance(a))) {
        if (tips.every(t => Math.cos(angle(i) - angle(t)) < 0.875)) tips.push(i)
      }
      if (tips.length < 3 || tips.length > 8) continue
      const n = tips.length, half = Math.PI / n
      tips.sort((a, b) => angle(a) - angle(b))
      const tau = 2 * Math.PI
      if (tips.some((t, j) => Math.abs((angle(t) - angle(tips[(j + n - 1) % n]) + tau) % tau - 2 * half) > 0.48 * half)) continue
      const length = tips.reduce((sum, i) => sum + distance(i), 0) / n + 1
      // Match the area of the source with tapered pulls from the centre.
      // The edge of a pull is tangent to the round pad at its root.
      const valley = cells.length / (n * length * Math.sin(half))
      if (valley < length * 0.24 || valley > length * 0.66) continue
      const angleAtTip = Math.atan2(valley * Math.sin(half), length - valley * Math.cos(half))
      size = scale * length * Math.sin(angleAtTip)
      const inside = cells.filter(i => distance(i) < 0.85 * valley).length
      if (inside < 0.91 * Math.PI * (0.85 * valley) ** 2) continue
      // Swing through the centre to the opposite point when possible.
      const stride = n % 2 ? (n - 1) / 2 : 1
      for (let j = 0; j < n; j++) {
        const i = tips[j * stride % n], d = scale * (distance(i) + 1)
        if (j) points.push(centre)
        points.push([centre[0] + d * Math.cos(angle(i)), centre[1] + d * Math.sin(angle(i)), 0.025])
      }
    }
    const mark = artist(light ? 'carve' : 'dab', points, size, {
      pressure: light ? 1 : points.length > 1 ? 0.55 : 0.98, speed: 1.6,
    })
    if (!light) mark.grip = 'stream'
    for (const i of cells) handled[i] = 1
    marks.push(mark)
  }
  return { handled, marks }
}

// Only plain lines can start at either end. Reversing an expressive
// stroke can turn a narrowing cut into a scoop out into open glass.
export function order(left: Stroke[]) {
  const out: Stroke[] = []
  let [x, y] = [0, 0]
  while (left.length) {
    let best = Infinity, index = 0, back = false
    for (const [j, s] of left.entries()) for (const side of s.expression ? [0] : [0, 1]) {
      const [u, w] = s.points[side ? s.points.length - 1 : 0]
      const cost = Math.hypot(u - x, w - y) - s.radius * 3
      if (cost < best) {
        best = cost
        index = j
        back = !!side
      }
    }
    const s = left.splice(index, 1)[0]
    if (back) s.points.reverse()
    out.push(s)
    ;[x, y] = s.points.at(-1)!
  }
  return out
}

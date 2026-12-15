// A sand artist keeps the viewer guessing. The setting goes down first,
// then the body of the subject, and the feature that names it (a face, a
// figure against the moon) lands last. Zones are found on a coarse grid of
// cells and returned at the planner's resolution: 0 is the setting, 1 the
// subject's body and 2 the key detail.

export type Zones = { mask: Uint8Array; shares: number[] }

// Cells of eight planner samples, about 16 to 32 pixels on the glass.
const cell = 8

export function revealZones(
  luma: Float32Array,
  edges: Float32Array,
  cols: number,
  rows: number,
  focus?: Float32Array,
  contour?: Float32Array,
): Zones | undefined {
  const w = Math.ceil(cols / cell),
    h = Math.ceil(rows / cell)
  const n = w * h
  const interest = new Float32Array(n),
    subject = new Uint8Array(n),
    ink = new Float32Array(n)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let f = 0,
        c = 0,
        e = 0,
        dark = 0,
        count = 0
      for (let v = y * cell; v < Math.min(rows, (y + 1) * cell); v++)
        for (let u = x * cell; u < Math.min(cols, (x + 1) * cell); u++) {
          const k = v * cols + u
          f += focus?.[k] ?? 0
          c += contour?.[k] ?? 0
          e += edges[k]
          dark += 1 - luma[k]
          count++
        }
      f /= count
      c /= count
      e /= count
      const k = y * w + x
      // Without a subject map, local contrast stands in for the contours.
      interest[k] = (contour ? c + 4 * e : 12 * e) * (0.4 + f)
      ink[k] = dark / count
      if (f > 0.5) subject[k] = 1
    }
  // Eyes, a nose, a figure: small dark marks against lighter surroundings.
  const near1 = blur(ink, w, h, 1),
    wide = blur(ink, w, h, 5)
  for (let k = 0; k < n; k++) interest[k] += 1.5 * Math.max(0, near1[k] - wide[k]) * (0.4 + (subject[k] ? 1 : 0))
  let area = 0
  for (const s of subject) area += s
  // A subject that is a sliver or the whole tray gives no body to stage.
  const hasSubject = area >= 0.02 * n && area <= 0.92 * n
  if (!hasSubject) subject.fill(0)
  const near = hasSubject ? dilate(subject, w, h, 2) : undefined
  const radius = Math.sqrt(area / Math.PI)
  // Blur over about an eye, so a face gives one peak for each.
  const blurred = blur(interest, w, h, hasSubject ? Math.round(Math.max(2, Math.min(5, 0.15 * radius))) : 4)
  // Heads and figures tend to sit at the top of a subject, and the key
  // detail near its middle. Without a subject, near the tray's middle.
  let top = h,
    bottom = 0,
    cx = hasSubject ? 0 : w / 2,
    cy = hasSubject ? 0 : h / 2
  for (let k = 0; k < n; k++)
    if (subject[k] || !hasSubject) {
      const x = k % w,
        y = Math.floor(k / w)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      if (hasSubject) {
        cx += x / area
        cy += y / area
      }
    }
  const small = hasSubject && area < 0.1 * n
  const spread = hasSubject ? Math.max(radius, 0.25 * w) : 0.7 * w
  const score = Float32Array.from(blurred, (value, k) => {
    const x = k % w,
      y = Math.floor(k / w)
    const high = 1.1 - 0.2 * Math.max(0, Math.min(1, (y - top) / Math.max(1, bottom - top)))
    const centre = Math.max(0.2, 1 - 0.5 * (((x - cx) / spread) ** 2 + ((y - cy) / spread) ** 2))
    return value * high * centre * (near ? 0.25 + 0.75 * near[k] : 1)
  })
  const peak = strongest(score, () => true)
  if (peak < 0) return
  const px = peak % w,
    py = Math.floor(peak / w)
  const key = new Uint8Array(n)
  if (small) {
    // A small figure is the reveal in its own right. Keep all of it back.
    key.set(near!)
    subject.fill(0)
  } else if (hasSubject) {
    // Partners of similar strength nearby: two eyes and a mouth, or two
    // figures. Hold back all of them and the space between them.
    const points = [[px, py]]
    for (let extra = 0; extra < 2; extra++) {
      const next = strongest(score, k => {
        const x = k % w,
          y = Math.floor(k / w)
        if (Math.hypot(x - px, y - py) > 0.95 * radius) return false
        return points.every(([u, v]) => Math.hypot(x - u, y - v) >= Math.max(4, 0.25 * radius))
      })
      if (next < 0 || score[next] < 0.55 * score[peak]) break
      points.push([next % w, Math.floor(next / w)])
    }
    // Widen or narrow the hull until the key is a real share of the subject.
    let reach = Math.max(4, Math.min(12, 0.3 * radius))
    for (let attempt = 0; attempt < 12; attempt++) {
      let size = 0
      for (let k = 0; k < n; k++) {
        key[k] = Number(near![k] && hull(k % w, Math.floor(k / w), points) <= reach)
        size += key[k]
      }
      if (size < Math.max(0.03 * n, 0.24 * area)) reach *= 1.15
      else if (size > Math.min(0.24 * n, 0.5 * area)) reach *= 0.88
      else break
    }
  } else {
    // A figure against the sky: grow through its dense detail.
    const floor = 0.42 * blurred[peak]
    const queue = [peak]
    key[peak] = 1
    while (queue.length) {
      const k = queue.pop()!
      const x = k % w,
        y = Math.floor(k / w)
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const u = x + a,
          v = y + b
        if (u < 0 || v < 0 || u >= w || v >= h) continue
        const j = v * w + u
        if (key[j] || blurred[j] < floor || Math.hypot(u - px, v - py) > 13) continue
        key[j] = 1
        queue.push(j)
      }
    }
    let size = 0
    for (const k of key) size += k
    if (size < 0.03 * n || size > 0.24 * n) {
      const disc = Math.sqrt(Math.min(0.24 * n, Math.max(0.03 * n, size)) / Math.PI)
      for (let k = 0; k < n; k++) key[k] = Number(Math.hypot((k % w) - px, Math.floor(k / w) - py) <= disc)
    }
  }
  const zones = new Uint8Array(n)
  for (let k = 0; k < n; k++) zones[k] = key[k] ? 2 : subject[k] ? 1 : 0
  // Share the stroke budget by how much sand and detail each zone holds.
  const weight = [0, 0, 0]
  for (let k = 0; k < n; k++) weight[zones[k]] += 0.15 + ink[k] + 3 * interest[k]
  const total = weight[0] + weight[1] + weight[2]
  const shares = weight.map(v => v / total)
  const mask = new Uint8Array(cols * rows)
  for (let v = 0; v < rows; v++)
    for (let u = 0; u < cols; u++) mask[v * cols + u] = zones[Math.floor(v / cell) * w + Math.floor(u / cell)]
  return { mask, shares }
}

function strongest(values: Float32Array, allowed: (k: number) => boolean) {
  let best = 0,
    index = -1
  for (let k = 0; k < values.length; k++)
    if (values[k] > best && allowed(k)) {
      best = values[k]
      index = k
    }
  return index
}

// Distance from a cell to the polygon spanned by up to three points.
function hull(x: number, y: number, points: number[][]) {
  if (points.length === 3) {
    const side = (i: number) => {
      const [ax, ay] = points[i],
        [bx, by] = points[(i + 1) % 3]
      return Math.sign((bx - ax) * (y - ay) - (by - ay) * (x - ax))
    }
    const a = side(0), b = side(1), c = side(2)
    if ((a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0)) return 0
  }
  let best = Infinity
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i],
      [bx, by] = points[(i + 1) % points.length]
    best = Math.min(best, segment(x, y, ax, ay, bx, by))
  }
  return best
}

// Distance from a cell to the segment between two others.
function segment(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax,
    dy = by - ay
  const t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0
  return Math.hypot(x - ax - t * dx, y - ay - t * dy)
}

function dilate(mask: Uint8Array, w: number, h: number, r: number) {
  const out = new Uint8Array(mask.length)
  for (let k = 0; k < mask.length; k++) {
    if (!mask[k]) continue
    const x = k % w,
      y = Math.floor(k / w)
    for (let v = Math.max(0, y - r); v <= Math.min(h - 1, y + r); v++)
      for (let u = Math.max(0, x - r); u <= Math.min(w - 1, x + r); u++) out[v * w + u] = 1
  }
  return out
}

// Two passes of a box filter in each direction, close to a Gaussian.
function blur(values: Float32Array, w: number, h: number, r: number) {
  let a = values.slice(),
    b = new Float32Array(values.length)
  for (let pass = 0; pass < 2; pass++)
    for (const horizontal of [true, false]) {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          let sum = 0,
            count = 0
          for (let d = -r; d <= r; d++) {
            const u = horizontal ? x + d : x,
              v = horizontal ? y : y + d
            if (u < 0 || v < 0 || u >= w || v >= h) continue
            sum += a[v * w + u]
            count++
          }
          b[y * w + x] = sum / count
        }
      ;[a, b] = [b, a]
    }
  return a
}

import { randomSource, type Point, type Stroke } from '../../sand/sand.ts'

// A drawing score, in glass coordinates. Every detail is made by a pass
// of the same two tools available to the artist on an empty pane.
export function valley(): Stroke[] {
  const strokes: Stroke[] = []
  const random = randomSource(2491)
  let material: Stroke['material'] = 'quartz'
  function mark(action: 'pour' | 'lift', radius: number, pressure: number, points: Point[]) {
    strokes.push({ action, material: action === 'pour' ? material : undefined, radius, pressure, points, tool: 'finger', tip: 'stylus' })
  }
  function ridge(points: Point[], r: number, density: number, offset = 0) {
    const path: Point[] = []
    for (let j = 1; j < points.length; j++) {
      const [x, y] = points[j - 1],
        [u, v] = points[j]
      const n = Math.ceil(Math.hypot(u - x, v - y) / 12)
      for (let k = 0; k < n; k++)
        path.push([x + ((u - x) * k) / n, y + ((v - y) * k) / n + offset + random() * 9, 0.82 + random() * 0.35])
    }
    mark('pour', r, density, path)
  }
  // A dusting along the far range, then the rim of a sun in clear sky.
  const far: Point[] = [
    [490, 422],
    [755, 355],
    [847, 349],
    [955, 312],
    [1004, 312],
    [1112, 251],
    [1158, 241],
    [1290, 288],
    [1360, 274],
  ]
  ridge(far, 63, 0.095, 62)
  ridge(far, 19, 0.17, 7)
  ridge(far, 45, 0.1, 25)
  const sun: Point[] = []
  for (let j = 0; j <= 72; j++) {
    const a = (Math.PI * j) / 36
    sun.push([992 + 38 * Math.cos(a), 118 + 38 * Math.sin(a), 0.75 + 0.3 * Math.sin(a)])
  }
  mark('pour', 12, 0.18, sun)
  mark('lift', 39, 0.87, [[992, 118]])
  material = 'river'
  const near: Point[] = [
    [0, 262],
    [91, 242],
    [182, 202],
    [225, 169],
    [273, 170],
    [314, 146],
    [404, 200],
    [445, 245],
    [550, 278],
    [709, 387],
    [793, 421],
    [852, 464],
    [1105, 513],
  ]
  // Cross the contour repeatedly. Broader low passes build the shadow
  // without burying the ragged edge of the summit.
  ridge(near, 16, 0.7, 12)
  ridge(near, 42, 0.8, 40)
  ridge(near.slice(0, -2), 80, 0.74, 101)
  ridge(near.slice(0, -3), 90, 0.51, 167)
  for (let y = 354; y < 990; y += 76) {
    const end = Math.min(1400, (y - 210) * 2.35)
    const p: Point[] = []
    for (let x = -28; x < end; x += 28)
      p.push([x, y + 17 * Math.sin(x / 126 + y / 49) + random() * 16, 0.8 + random() * 0.44])
    mark('pour', 89, y > 540 ? 0.67 : 0.42, ((y / 76) | 0) % 2 ? p.reverse() : p)
  }
  material = 'basalt'
  ridge(
    [
      [810, 558],
      [988, 540],
      [1123, 500],
      [1241, 468],
      [1360, 415],
    ],
    35,
    0.76,
  )
  for (let i = 0; i < 3; i++)
    mark('pour', 69, 0.9, [
      [815, 612 + i * 44],
      [1110, 562 + i * 68],
      [1368, 472 + i * 72],
    ])
  mark('pour', 86, 0.69, [
    [1260, 700],
    [1360, 765],
    [1318, 909],
  ])
  // Skim highlights off the slopes. Varying the fraction removed makes
  // reflected light softer than the bare channel below.
  for (const [x, y, dx, dy] of [
    [305, 172, 100, 110],
    [322, 182, 251, 186],
    [510, 295, 270, 148],
    [50, 339, 480, 133],
    [34, 711, 303, -69],
    [1022, 637, 341, -101],
    [8, 810, 454, -121],
  ]) {
    for (let i = 0; i < 4; i++) {
      const glint: Point[] = []
      for (let j = 0; j <= 16; j++) {
        const u = j / 16
        glint.push([
          x + dx * u + random() * 9,
          y + dy * u + i * 11 + random() * 15 + 7 * Math.sin(u * 6),
          0.1 + Math.sin(Math.PI * u) * (0.65 + random() * 0.68),
        ])
      }
      mark('lift', 12 + 7 * i, i === 0 ? 0.14 : 0.05, glint)
    }
  }
  for (let i = 0; i < 11; i++) {
    const x = random() * 655,
      y = 247 + x * 0.35 + random() * 130
    mark('lift', 17, 0.07, [
      [x, y, 0.1],
      [x + 45, y + 21],
      [x + 115, y + 31, 0.18],
    ])
  }
  // Break the skyline with short ledges and expose branching seams on
  // the sunlit faces. Narrow cuts leave grains piled between highlights.
  const rock = randomSource(1862)
  function crags(contour: Point[], flow: number) {
    const edge: Point[] = []
    for (let i = 1; i < contour.length; i++) {
      const [x, y] = contour[i - 1],
        [u, v] = contour[i]
      for (let a = x; a < u; a += 3 + rock() * 5) {
        const b = y + ((v - y) * (a - x)) / (u - x)
        edge.push([a, b + 4 * Math.sin(a * 0.14) + rock() * 7 - 4, 0.4 + rock() * 0.86])
      }
    }
    mark('pour', 8, flow, edge)
  }
  crags(far.slice(2), 0.15)
  crags(near.slice(0, -1), 0.73)
  for (const [x, y, dx, dy] of [
    [311, 153, 72, 102],
    [318, 165, 162, 121],
    [369, 196, 58, 94],
    [473, 265, 170, 103],
    [204, 357, 231, 82],
    [90, 727, 217, -65],
    [1129, 273, -168, 84],
    [1040, 314, -128, 76],
  ]) {
    const seam: Point[] = []
    for (let i = 0; i <= 22; i++) {
      const u = i / 22
      seam.push([
        x + dx * u + rock() * 5,
        y + dy * u + 7 * Math.sin(u * 7) + rock() * 9,
        0.12 + Math.sin(u * Math.PI) * (0.2 + rock()),
      ])
    }
    mark('lift', 7, 0.22, seam)
  }
  const water: Point[] = []
  for (let i = 0; i <= 210; i++) {
    const u = i / 210
    water.push([
      875 - 335 * u + (127 + 296 * u) * Math.sin(u * 11.5) + 4 * Math.sin(54 * u),
      501 + u * 450,
      0.038 + u ** 1.55 * (1 + 0.06 * Math.sin(u * 39)),
    ])
  }
  mark('lift', 116, 0.94, water)
  // Find the edge of the entire cleared swath. Adjacent passes of the
  // winding river overlap, so a normal to one sample can land in midstream.
  function shore(x: number, from: number, to: number, side: number) {
    let reach = -Infinity
    for (const [u, v, w = 1] of water.slice(from, to)) {
      const d = (109 * w) ** 2 - (u - x) ** 2
      if (d > 0) reach = Math.max(reach, side * v + Math.sqrt(d))
    }
    return reach * side
  }
  const gravel = randomSource(4107)
  function bank(x0: number, x1: number, from: number, to: number, side: number, radius: number) {
    const path: Point[] = []
    for (let x = x0; x <= x1; x += 5) {
      const y = shore(x, from, to, side)
      if (!Number.isFinite(y) || y >= 924) continue
      const swell = 0.5 + 0.28 * Math.sin(x * 0.048) + 0.18 * Math.sin(x * 0.11)
      path.push([x, y + side * (gravel() - 0.67) * radius, 0.18 + swell * (0.4 + gravel())])
    }
    if (!path.length) return
    mark('pour', radius * 2.3, 0.085, path)
    strokes.push({ action: 'pour', material, clump: true, tool: 'finger', points: path, radius, pressure: 0.91 })
  }
  bank(522, 650, 86, 119, 1, 7)
  bank(620, 737, 96, 132, -1, 6)
  bank(780, 1009, 110, 161, -1, 14)
  bank(993, 1030, 129, 163, 1, 10)
  bank(793, 968, 135, 189, 1, 15)
  bank(150, 477, 160, 211, -1, 12)
  // Isolated larger deposits and detached crumbs beyond the packed shore.
  for (const [x, y, r] of [
    [1017, 769, 17],
    [1023, 793, 10],
    [1021, 835, 19],
    [987, 857, 6],
    [943, 885, 12],
    [912, 897, 17],
    [874, 886, 6],
    [858, 712, 13],
    [908, 727, 9],
    [970, 739, 12],
    [335, 803, 10],
    [387, 794, 15],
    [279, 820, 6],
  ]) {
    strokes.push({ action: 'pour', material, clump: true, tool: 'finger', points: [[x, y]], radius: r, pressure: 0.95 })
  }
  for (const [x, y, h] of [
    [1120, 506, 74],
    [1190, 493, 107],
    [1290, 463, 163],
  ]) {
    mark('pour', 6, 0.92, [
      [x, y],
      [x, y - h, 0.28],
    ])
    const branches: Point[] = []
    for (let j = 1; j <= 11; j++) {
      const level = y - h + (j + random() * 0.5) * h * 0.077
      for (const side of [-1, 1]) {
        const spread = side * h * (0.038 + j * 0.029) * (0.67 + random() * 0.56)
        const droop = Math.abs(spread) * (0.13 + random() * 0.39)
        branches.push([x, level, 1])
        for (let k = 1; k <= 5; k++) {
          const u = k / 5
          const tip = level + droop * u + random() * 5
          branches.push(
            [x + spread * u, tip, 0.24 + random() * 0.7],
            [x + spread * (u + 0.09), tip - h * (0.014 + random() * 0.036), 0.12],
            [x + spread * u, tip + 2, 0.28 + random() * 0.37],
          )
        }
        branches.push([x + spread * 1.14, level + droop, 0.13], [x, level + 5, 0.87])
      }
    }
    mark('pour', h * 0.046, 0.68, branches)
  }
  return strokes
}

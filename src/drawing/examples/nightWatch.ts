import { artist, type ArtistOptions } from '../artist.ts'
import { star } from './crescent.ts'
import { curve } from '../curve.ts'
import { layGround, openLight, skimBank, type Opening } from '../opening.ts'
import type { Point, Stroke } from '../../sand/sand.ts'

export const nightWatchTitle = 'Night Watch'

// Radial distance to a superellipse. Round the belly, square the
// shoulders and let the tip of each ear rise above the forehead.
function ellipse(a: number, b: number, angle: number, power: number) {
  return (Math.abs(Math.cos(angle) / a) ** power + Math.abs(Math.sin(angle) / b) ** power) ** (-1 / power)
}
function owl(angle: number) {
  const up = -Math.sin(angle)
  if (up <= 0) return ellipse(171, 261, angle, 2.3)
  const outer = ellipse(171, 278, angle, 8)
  const t = Math.acos(Math.min(1, up))
  return t < 0.75 ? Math.min(outer, (166 + 105 * (t / 0.72) ** 2.4) / up) : outer
}
function cat(angle: number) {
  const up = -Math.sin(angle)
  if (up <= 0) return ellipse(64, 118, angle, 2.7)
  return Math.min(ellipse(48, 141, angle, 6), 105 / up + (Math.cos(angle) * 0.9) ** 2 * 178)
}

export function nightWatch() {
  const x = 668, y = 408
  const opening: Opening = {
    x, y, radius: 264,
    reach(t) {
      const sky = ellipse(485, 354, t, 2.13) * (1 + 0.025 * Math.cos(3 * t) - 0.018 * Math.sin(5 * t))
      const bank = 280 + 14 * Math.cos(4 * t) - 22 * Math.cos(t)
      return Math.sin(t) > 0.1 ? Math.min(sky, bank / Math.sin(t)) : sky
    },
  }
  const shade = (x: number, y: number) => 0.2 + 0.13 * Math.cos(x / 66 - y / 112) + 0.08 * Math.sin(y / 36 + x / 96)
  const first = layGround(opening, shade, owl)
  let marks: Stroke[] = first
  function cut(r: number, line: Point[], aperture?: number[]) {
    marks.push(artist('carve', curve(line), r, { pressure: 1, speed: 1.2, aperture }))
  }
  function pluck(r: number, line: Point[]) {
    marks.push(artist('pluck', curve(line), r))
  }
  function whip(r: number, line: Point[], options?: ArtistOptions) {
    marks.push(artist('whip', curve(line), r, options))
  }

  // Leave the owl standing. Roll the bottom of the opening up against
  // its feet, making the perch out of the same sand as the sky.
  first.push(openLight(opening, owl), ...skimBank(opening, shade))
  first.push(artist('gather', curve([[1150, 577], [1006, 673], [871, 693], [661, 704],
    [441, 686], [281, 710], [91, 803]]), 54, {
    skew: 0.84, pressure: [0.06, 0.46, 0.86, 1, 1, 1, 1, 0.94, 0.89, 0.66, 0.18], speed: 1.21,
  }))
  for (const [a, b, r] of [[104, 388, 6], [91, 252, 12], [166, 174, 44], [268, 91, 6], [356, 57, 10],
    [1004, 82, 7], [1131, 124, 34], [1239, 207, 8], [1291, 292, 4], [1241, 378, 21], [1288, 452, 8]]) {
    if (r < 14) cut(r, [[a, b]])
    else first.push(artist('carve', star(a, b, r, 0.18), 0.128 * r, { pressure: 1, speed: 1.24 }))
  }
  for (const side of [-1, 1]) {
    const pair = (points: Point[]): Point[] => points.map(([a, b]) => [x + side * a, b])
    pluck(13, pair([[5, 322], [42, 296], [94, 268], [128, 238], [153, 184]]))
    pluck(7, pair([[24, 289], [76, 267], [126, 221]]))
    pluck(7, pair([[17, 426], [65, 450], [113, 433], [149, 383], [153, 316]]))
    pluck(4, pair([[34, 448], [67, 465], [119, 452]]))
    const cx = x + side * 78
    const iris: Point[] = Array.from({ length: 94 }, (_, i) => {
      const t = -2.7 + 6.84 * i / 93
      return [cx + 47 * Math.cos(t), 351 + 49 * Math.sin(t)]
    })
    first.push(artist('carve', iris, 17, { pressure: 1, speed: 1.24 }))
    cut(10, [[cx - 8, 339]])
    cut(4, [[cx + 8, 357]])
    pluck(12, pair([[138, 429], [128, 509], [98, 570], [43, 641]]))
    pluck(8, pair([[151, 460], [139, 525], [98, 601]]))
    pluck(5, pair([[151, 532], [119, 581], [76, 629]]))
  }
  cut(15, [[x, 376], [x, 396], [x, 429]], [0.55, 1, 0.9, 0.37, 0.08])
  for (let j = 0; j < 4; j++) {
    const n = 3 - j % 2
    for (let k = 0; k < n; k++) {
      const a = x + (k - (n - 1) / 2) * (58 - 3 * j), b = 485 + 34 * j - 0.002 * (a - x) ** 2
      cut(7 - j * 0.7, [[a - 19, b - 5], [a, b + 10], [a + 19, b - 5]], [0.12, 0.7, 1, 0.75, 0.12])
    }
  }
  for (const foot of [-74, 74]) for (const toe of [-15, 0, 15]) {
    const a = x + foot + toe
    pluck(5.3, [[a, 628], [a + 4, 645], [a + 1, 659]])
  }

  // The brush closes the cuts in the breast. A tighter orbit rolls
  // the wings out to the old rim and leaves the body of a small cat.
  marks = [
    artist('smudge', curve([[667, 248], [653, 361], [690, 488], [631, 582]]), 99, { pressure: 0.87, speed: 1.16 }),
    openLight(opening, cat),
  ]
  whip(39, [[467, 148], [419, 248], [420, 371], [492, 478], [587, 533], [707, 542], [828, 496], [925, 394]])
  whip(10, [[637, 478], [595, 484], [540, 535], [516, 601], [532, 623], [566, 616]])
  const ear = { aperture: [0.76, 1, 0.94, 0.62, 0.32, 0], pressure: 0.78 }
  whip(25, [[675, 316], [662, 287], [659, 258]], ear)
  whip(24, [[720, 326], [736, 296], [756, 274]], ear)
  whip(49, [[651, 326], [693, 330], [738, 334], [772, 336]], {
    aperture: [0.25, 0.75, 1, 0.86, 0.41, 0], pressure: 0.72,
  })
  whip(20, [[603, 476], [596, 437], [612, 399], [641, 368], [671, 338]])
  whip(19, [[723, 338], [711, 386], [709, 441], [683, 498]])
  for (const side of [-1, 1]) for (const d of [-1, 0, 1]) {
    const a = 697 + side * 26, b = 351 + side * 3 + d * 6
    whip(2.7, [[a, b], [a + side * 40, b + d * 6], [a + side * 79, b + 4 + d * 14]])
  }
  marks.push({ action: 'pour', tool: 'finger', grip: 'stream', points: star(874, 233, 48, 0.26),
    radius: 6.5, pressure: 0.61, speed: 0.92 })
  whip(4.7, [[907, 216], [952, 208], [993, 223], [1034, 262]])
  whip(3, [[929, 224], [981, 231], [1016, 254]])
  cut(4.6, [[661, 324], [672, 316], [684, 325]])
  cut(4.6, [[709, 328], [723, 321], [733, 331]])
  cut(5.5, [[695, 339]])
  cut(2.5, [[695, 343], [695, 349], [685, 355], [678, 351]])
  cut(2.5, [[695, 348], [702, 356], [710, 354]])
  pluck(5.4, [[675, 311], [666, 274]])
  pluck(5.4, [[726, 313], [744, 288]])
  pluck(6.3, [[625, 446], [643, 424], [666, 429], [676, 448], [672, 489], [652, 502]])
  pluck(4, [[622, 454], [632, 478], [614, 485]])
  pluck(5.4, [[710, 380], [698, 399], [695, 456], [687, 500]])
  pluck(4, [[706, 457], [702, 492], [716, 505]])
  return [{ title: 'The owl', strokes: first }, { title: 'Star catcher', strokes: marks }]
}

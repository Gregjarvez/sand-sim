import { artist } from '../artist.ts'
import { curve } from '../curve.ts'
import type { Point, Stroke } from '../../sand/sand.ts'

export const breakerTitle = 'The Breaker'

// The small boat sits in the untouched light under the crest. All four
// passes share one bed, with each attachment used in a single run.
export function breaker(): Stroke[] {
  const marks: Stroke[] = []
  function cast(r: number, ...points: Point[]) {
    marks.push(artist('cast', curve(points), r))
  }
  function whip(r: number, ...points: Point[]) {
    marks.push(artist('whip', curve(points), r))
  }
  function beads(r: number, ...points: Point[]) {
    marks.push(artist('beads', curve(points), r))
  }
  function pluck(r: number, ...points: Point[]) {
    marks.push(artist('pluck', curve(points), r))
  }

  // Follow the undertow into the crest, then fan out across the water.
  cast(104, [73, 666], [271, 505], [444, 276], [611, 207], [802, 238], [932, 338])
  cast(136, [655, 281], [479, 396], [406, 568], [533, 691], [869, 743], [1304, 679])
  cast(104, [1318, 743], [1060, 697], [744, 774], [343, 703], [66, 769])
  cast(97, [90, 746], [315, 640], [435, 446], [595, 324], [780, 321])

  // Throw the lip forward, then let it curl back under its own weight.
  whip(74, [44, 650], [217, 534], [397, 298], [553, 210], [723, 213], [852, 297], [882, 385], [842, 423])
  whip(66, [843, 392], [760, 313], [616, 335], [518, 463], [545, 588], [712, 669], [1011, 646])
  whip(41, [53, 767], [178, 702], [324, 573], [393, 424], [521, 267])
  whip(37, [441, 688], [649, 763], [905, 751], [1154, 674], [1320, 684])
  whip(23, [1302, 777], [1154, 743], [982, 786], [684, 813], [468, 781])
  // Split the foam into fingers. Break the rhythm before the falling drops.
  whip(22, [595, 221], [685, 159], [779, 161], [847, 205])
  whip(18, [737, 217], [819, 210], [884, 240], [905, 292])
  whip(13, [820, 281], [899, 300], [931, 345], [918, 378])
  whip(16, [831, 344], [777, 361], [768, 407], [795, 432])
  beads(10, [806, 142], [909, 191], [963, 270])
  beads(6, [963, 319], [977, 389], [941, 466])
  beads(8, [848, 422], [818, 476], [833, 546])
  beads(5, [768, 440], [730, 493], [737, 529])

  // A pair of gulls, then a taut mast between two differently filled sails.
  for (const [x, y, s] of [[1120, 247, 1], [1212, 190, 0.61]]) {
    whip(6 * s, [x - 65 * s, y - 12 * s], [x - 32 * s, y - 16 * s], [x, y])
    whip(6 * s, [x, y], [x + 21 * s, y - 30 * s], [x + 55 * s, y - 43 * s])
  }
  marks.push(artist('pour', [[1085, 421], [1091, 609]], 6.1, { pressure: 1, speed: 1.1 }))
  // Let the cloth belly away from the mast as the stream opens.
  const sail = (x: number, y: number, span: number, height: number) => {
    const points: Point[] = Array.from({ length: 49 }, (_, i) => {
      const u = i / 48
      return [x + span * (u + 0.05 * Math.sin(Math.PI * u)), y - height * (1 - u) ** 0.86]
    })
    return artist('whip', points, Math.abs(span) / 2, {
      aperture: [0, 0.14, 0.25, 0.38, 0.5, 0.64, 0.75, 0.87, 1],
      pressure: 0.85,
    })
  }
  marks.push(sail(1075, 562, -44, 130), sail(1099, 570, 30, 105))
  whip(16, [962, 586], [1038, 610], [1112, 612], [1203, 583])
  whip(11, [1307, 609], [1185, 613], [1090, 637], [944, 619], [842, 627])

  // Turn the long edge with the wave. The second pass carries its ridge
  // on the opposite side, away from the open space around the sails.
  marks.push(
    artist('curl', curve([[63, 696], [254, 533], [422, 305], [558, 227], [715, 229], [827, 296]]), 36),
    artist('curl', curve([[781, 310], [666, 312], [535, 408], [503, 531], [596, 646], [812, 703], [1060, 665]]), 32, { skew: -0.65 }),
  )
  // Successively shorter fingertips across the lip, then broken light
  // running back and forth along the trough.
  pluck(13, [872, 373], [855, 309], [805, 264], [701, 234])
  pluck(9, [834, 348], [785, 295], [687, 267])
  pluck(6, [783, 330], [747, 303], [652, 296])
  pluck(12, [586, 275], [456, 361], [365, 537], [284, 642], [112, 739])
  pluck(8, [469, 438], [389, 597], [255, 711])
  pluck(6, [409, 604], [357, 663], [290, 694])
  pluck(15, [431, 509], [453, 624], [575, 702], [798, 737])
  pluck(8, [656, 735], [520, 713], [413, 657])
  pluck(6, [548, 743], [659, 762], [794, 753])
  pluck(8, [1216, 688], [1083, 703], [948, 747])
  pluck(5, [963, 704], [1084, 679], [1140, 682])
  pluck(4, [1125, 653], [1059, 657], [1011, 650])
  return marks
}

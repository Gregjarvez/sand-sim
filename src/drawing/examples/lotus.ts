import { artist } from '../artist.ts'
import { curve } from '../curve.ts'
import { flourish, guideStroke, type GestureName } from '../flourish.ts'
import type { Point, Stroke } from '../../sand/sand.ts'

export const lotusTitle = 'Still Water'

export function lotus(): Stroke[] {
  const marks: Stroke[] = []
  function draw(kind: GestureName, r: number, ...points: Point[]) {
    marks.push(...flourish(kind, guideStroke(kind, curve(points), r)))
  }

  // A pool of loose grains for the last few flashes of reflected light.
  draw('cast', 135, [1270, 658], [1003, 678], [772, 720], [448, 689], [88, 772])
  draw('cast', 101, [341, 713], [569, 672], [835, 694], [1154, 749])

  // A single curved stem determines the location, tilt and size of
  // every leaf. Leave the opposite side open above the flower.
  draw('frond', 15, [82, 144], [188, 210], [271, 310], [326, 423], [342, 517])
  draw('beads', 6, [343, 524], [337, 581])
  draw('whip', 28, [115, 627], [332, 591], [555, 608], [716, 593])
  draw('whip', 23, [1060, 620], [1179, 594], [1292, 592])
  draw('whip', 49, [1255, 556], [1031, 552], [780, 582], [555, 553], [393, 571])

  // Open the flower in successive pairs, pivoting about the same root.
  // Store each spine so the stylus can follow it back through the petal.
  const petals: Point[][] = []
  const x = 796, y = 549
  for (const [angle, reach, r] of [[1.28, 374, 42], [0.87, 348, 50], [0.44, 364, 55], [0, 416, 64]]) {
    for (const side of angle ? [-1, 1] : [1]) {
      const points: Point[] = Array.from({ length: 60 }, (_, i) => {
        const u = i / 59
        const bend = angle + 0.24 * Math.sin(Math.PI * u) * Math.sin(angle)
        return [x + side * reach * u * Math.sin(bend), y - reach * u * Math.cos(bend)]
      })
      marks.push(artist('whip', points, r))
      petals.push(points)
    }
  }
  // Two pairs of wings around a pinched body, trailing loose droplets.
  draw('whip', 13, [1124, 221], [1071, 170], [999, 151])
  draw('whip', 10, [1124, 224], [1053, 204], [1018, 208])
  draw('whip', 14, [1123, 222], [1160, 162], [1204, 128])
  draw('whip', 11, [1125, 223], [1198, 200], [1243, 202])
  draw('whip', 7, [1107, 177], [1122, 219], [1153, 303])
  draw('beads', 9, [1114, 201])
  draw('beads', 5, [1158, 299], [1211, 350], [1284, 354])
  // Alternate from one side to the other, then spread the longest
  // petal into five veins. Finish in the water directly beneath it.
  for (const p of petals.slice(0, -1)) marks.push(artist('pluck', p.slice(6, 50), 10))
  draw('fan', 7, [796, 512], [796, 362], [796, 224])
  for (let j = -3; j <= 3; j++) draw('carve', 5.5 - 0.5 * Math.abs(j), [x + 15 * j, y + 0.94 * j * j])
  draw('ripples', 8, [803, 562], [786, 683], [803, 795])
  return marks
}

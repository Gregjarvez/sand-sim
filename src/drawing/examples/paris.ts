import { place, randomSource, width, type Point, type Stroke } from '../../sand/sand.ts'

// Coordinates are on the glass. The third value scales the fingertip contact.
export function paris() {
  const strokes: Stroke[] = []
  const rand = randomSource(25)
  const line = (radius: number, points: Point[], tool: Stroke['tool'] = 'finger', speed = 1) => {
    strokes.push({ radius, points, tool, speed })
  }
  const flank = (sign: number, inset: number): Point[] => {
    return Array.from({ length: 62 }, (_, i) => {
      const u = i / 61
      return [
        455 + sign * (6 + 34 * u + 154 * u ** 4.35 - inset * (0.09 + 0.91 * u * u)),
        196 + 655 * u,
        0.48 + u * 1.27,
      ] as Point
    })
  }
  line(13, flank(-1, 0))
  line(13, flank(1, 0).reverse())
  line(10, [
    [452, 196],
    [455, 121, 0.33],
    [457, 180],
    [441, 186],
    [469, 186],
    [465, 204],
    [444, 203],
  ])
  line(8, flank(-1, 61))
  line(8, flank(1, 61).reverse())
  function platform(y: number, w: number, r: number) {
    line(r, [
      [455 - w, y],
      [455 + w, y + 3],
      [455 + w - 4, y + 11],
      [455 - w + 4, y + 9],
    ])
  }
  platform(557, 66, 9)
  platform(700, 130, 12)
  line(
    12,
    Array.from({ length: 50 }, (_, i) => {
      const a = (Math.PI * i) / 49
      return [455 - 137 * Math.cos(a), 848 - 122 * Math.sin(a), 0.8 + 0.43 * Math.sin(a)] as Point
    }),
  )
  for (const sign of [-1, 1]) {
    const truss: Point[] = []
    for (let i = 0; i <= 16; i++) {
      const u = 0.24 + (0.76 * i) / 16
      truss.push([
        455 + sign * (6 + 34 * u + 154 * u ** 4.35 - (i % 2 === 0 ? 0 : 60) * (0.09 + 0.91 * u * u)),
        196 + 655 * u,
        0.55 + u * 0.8,
      ])
    }
    line(4.6, truss, 'finger', 1.65)
  }
  line(6, [
    [380, 709],
    [402, 730],
    [423, 707],
    [447, 728],
    [469, 708],
    [493, 728],
    [513, 710],
    [538, 732],
  ])
  line(13, [
    [0, 856],
    [168, 850],
    [421, 856],
    [711, 850],
    [928, 857],
  ])
  // Paris rooftops with chimneys and dormers on the far bank.
  for (const [from, to] of [
    [0, 264],
    [632, 925],
  ]) {
    const skyline: Point[] = []
    for (let x = from; x < to;) {
      const w = 21 + rand() * 38,
        y = 750 + 72 * rand()
      skyline.push([x, 838], [x, y], [x + 7, y - 15], [x + w - 8, y - 13], [x + w, y], [x + w, 840])
      x += w
    }
    line(9, skyline, 'finger', 2.36)
    line(
      49,
      [
        [from, 801],
        [to, 808],
        [from, 817],
      ],
      'blend',
    )
    for (let x = from + 12; x < to - 10; x += 19 + rand() * 31) {
      line(
        5,
        [
          [x, 824],
          [x + 1, 796],
        ],
        'finger',
        1.5,
      )
    }
    line(17, [
      [to, 838],
      [from, 837],
    ])
  }
  // A church spire and the softer contours of the trees along the quay.
  line(8, [
    [746, 822],
    [749, 731],
    [767, 673, 0.3],
    [779, 735],
    [783, 811],
    [760, 772],
    [761, 731],
  ])
  for (const start of [7, 833]) {
    const canopy: Point[] = []
    for (let i = 0; i < 58; i++) {
      const x = i * 1.48
      canopy.push([start + x, 758 - 56 * Math.sin(x / 27) + rand() * 27, 0.54 + rand()])
    }
    line(24, canopy, 'finger', 2.1)
    line(6, [
      [start + 40, 730],
      [start + 45, 856],
    ])
  }
  // Lay a long, broken reflection under the tower, then comb light through it.
  line(
    68,
    [
      [456, 875, 1.62],
      [446, 947, 0.93],
      [467, 1030, 0.7],
      [451, 1118, 0.52],
      [464, 1271, 0.19],
    ],
    'blend',
  )
  for (const d of [-1, 1])
    line(
      19,
      [
        [455 + d * 136, 867, 1.34],
        [455 + d * 46, 958, 1.15],
        [454 + d * 13, 1056],
        [450 + d * 4, 1190, 0.33],
      ],
      'blend',
    )
  const waves: Point[] = []
  for (let i = 0; i < 23; i++) {
    const w = (154 - 5.3 * i) * (0.5 + 0.6 * rand())
    const y = 876 + i * 14.1 + rand() * 8
    const a = 453 + (i % 2 ? 1 : -1) * w + 42 * (rand() - 0.5)
    waves.push([a, y, 0.28], [456 + rand() * 16, y + rand() * 5, 1.25 * rand() + 0.45])
  }
  line(8, waves, 'blend', 3.4)
  for (const sign of [-1, 1]) {
    line(
      71,
      [
        [455 + sign * 471, 890, 1.1],
        [455 + sign * 280, 908, 0.72],
        [455 + sign * 211, 917, 0.08],
      ],
      'blend',
    )
    const water: Point[] = []
    for (let i = 0; i < 16; i++)
      water.push([455 + sign * (i % 2 ? 454 : 180 + 165 * rand()), 868 + 8.3 * i, 0.63 + rand()])
    line(5, water, 'blend', 4)
  }
  for (const y of [898, 948, 1032, 1159])
    line(
      4.5,
      [
        [306 + 54 * rand(), y, 0.1],
        [457, y - 3],
        [558 + 59 * rand(), y + 1, 0.13],
      ],
      'palm',
      1.4,
    )
  // Wipe the moon out of the dusty sky in widening circles.
  const moon: Point[] = []
  for (let j = 0; j < 112; j++) {
    const a = j * 0.23,
      r = 61 * Math.min(1, j / 82)
    moon.push([688 + r * Math.cos(a), 314 + r * Math.sin(a)])
  }
  line(25, moon, 'finger', 1.6)
  line(
    5,
    Array.from(
      { length: 54 },
      (_, i) =>
        [
          688 + 86 * Math.cos(i * 0.121),
          314 + 86 * Math.sin(i * 0.121),
          0.3 + 0.22 * Math.cos(i * 0.121),
        ] as Point,
    ),
    'blend',
    1.4,
  )
  line(
    13,
    [
      [537, 388, 0.1],
      [668, 376, 0.66],
      [750, 377, 0.03],
    ],
    'finger',
    1.25,
  )
  line(
    12,
    [
      [894, 367, 0.01],
      [789, 362, 0.6],
      [752, 365, 0.04],
    ],
    'blend',
    1.25,
  )
  for (const [x, y, w] of [
    [158, 382, 54],
    [248, 308, 41],
    [303, 359, 28],
  ]) {
    line(8, [
      [x - w, y - 11, 0.18],
      [x - w * 0.54, y - 12, 0.64],
      [x, y],
      [x + w * 0.45, y - 19, 0.7],
      [x + w, y - 23, 0.13],
    ])
  }
  for (const [x, y] of [
    [214, 155],
    [811, 194],
    [538, 244],
    [336, 214],
    [120, 476],
    [712, 497],
  ]) {
    line(
      6,
      [
        [x, y - 19, 0.05],
        [x, y, 1.9],
        [x, y + 19, 0.1],
        [x, y],
        [x - 16, y, 0.06],
        [x + 16, y, 0.06],
      ],
      'finger',
      1.35,
    )
  }
  // A tiny boat, with a white sail defined by negative space.
  line(11, [
    [581, 1102, 0.22],
    [613, 1128],
    [712, 1122],
    [749, 1093, 0.21],
    [705, 1105],
    [610, 1112],
  ])
  line(4.8, [
    [654, 1109],
    [650, 972, 0.6],
    [637, 1015],
    [593, 1086],
    [641, 1082],
    [647, 997],
    [711, 1081],
    [663, 1086],
  ])
  line(6, [
    [662, 1011, 0.26],
    [693, 1071],
    [677, 1070],
    [662, 1022, 0.22],
  ])
  line(
    6,
    [
      [612, 1150, 0.15],
      [701, 1141],
      [646, 1165],
      [682, 1172, 0.4],
      [611, 1179, 0.08],
    ],
    'blend',
  )
  // The tower was composed on an upright tray. Set it in the middle of the
  // wide one and continue the quay, the roofs and the night to both sides.
  const tower = place(strokes, 0.76, width / 2 - 455 * 0.76, 6)
  strokes.length = 0
  line(5, [
    [372, 566, 0.5],
    [280, 567],
    [150, 566],
    [36, 570, 0.3],
  ])
  line(5, [
    [988, 566, 0.5],
    [1100, 568],
    [1230, 565],
    [1326, 569, 0.3],
  ])
  const roofs = (points: Point[]) =>
    line(
      5,
      points.map(([x, y]) => [x + 3 * (rand() - 0.5), y + 3 * (rand() - 0.5), 0.8 + 0.3 * rand()]),
    )
  roofs([
    [70, 560],
    [70, 512],
    [118, 512],
    [118, 486],
    [160, 486],
    [160, 524],
    [206, 524],
    [206, 498],
    [236, 470],
    [266, 498],
    [266, 536],
    [322, 536],
    [322, 560],
  ])
  roofs([
    [1046, 560],
    [1046, 520],
    [1092, 520],
    [1092, 478],
    [1124, 452],
    [1156, 478],
    [1156, 530],
    [1210, 530],
    [1210, 496],
    [1262, 496],
    [1262, 540],
    [1304, 540],
    [1304, 560],
  ])
  for (const [x, y] of [
    [120, 150],
    [214, 82],
    [300, 214],
    [92, 304],
    [1184, 112],
    [1272, 232],
    [1104, 262],
  ]) {
    line(4.5, [[x, y]])
  }
  for (const [x, y, r] of [
    [166, 640, 84],
    [262, 726, -64],
    [124, 812, 58],
    [1186, 648, -76],
    [1098, 738, 66],
    [1242, 820, -58],
  ]) {
    line(
      4.5,
      [
        [x - r, y, 0.05],
        [x, y - 3],
        [x + r, y + 1, 0.05],
      ],
      'finger',
      1.6,
    )
  }
  return [...tower, ...strokes]
}

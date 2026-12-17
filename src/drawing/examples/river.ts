import { place, randomSource, width, type Stroke, type Point } from '../../sand/sand.ts'

// One bed, no layers or image masks. Each gesture interacts with the piles
// from earlier passes, including where the river crosses the horizon.
export function river(): Stroke[] {
  const strokes: Stroke[] = []
  const rng = randomSource(79)
  const draw = (radius: number, points: Point[], tool: Stroke['tool'] = 'finger', speed = 1) => {
    strokes.push({ radius, points, tool, speed })
  }
  // Low pressure moves the top layer only. The hand leaves streaks of
  // scattered light across the sky, the slope of the peaks and the banks.
  const graze = (radius: number, points: Point[], pressure = 0.23) =>
    strokes.push({ radius, points, pressure, tool: 'palm', speed: 1.65 })
  // Roll the edge of the hand down the valley in a single widening motion.
  const water: Point[] = []
  for (let i = 0; i <= 145; i++) {
    const u = i / 145
    const x = 474 + Math.sin(u * 10.5 - 1) * (0.28 + u) * 152
    water.push([x, 732 + u * 720, 0.075 + 1.13 * u ** 1.62])
  }
  draw(110, water, 'palm', 0.73)
  graze(56, [
    [840, 730, 0.2],
    [623, 733, 0.93],
    [343, 740, 0.53],
    [64, 755, 0.22],
  ])
  draw(7, [
    [0, 746, 0.2],
    [173, 736, 0.7],
    [438, 733],
    [628, 727],
    [926, 720, 0.2],
  ])
  graze(81, [
    [814, 218, 0.12],
    [631, 250, 0.68],
    [489, 276, 1],
    [267, 336, 0.33],
    [173, 340, 0.1],
  ])
  graze(40, [
    [431, 380, 0.1],
    [550, 360, 0.86],
    [698, 359, 0.48],
    [910, 326, 0.1],
  ])
  // Widen the contact in a small spiral and finish by sweeping the rim.
  const moon: Point[] = []
  for (let i = 0; i <= 180; i++) {
    const a = i * 0.104,
      r = Math.min(1, i / 111) * 31
    moon.push([586 + r * Math.cos(a), 312 + r * Math.sin(a), 0.18 + 0.82 * Math.min(1, i / 108)])
  }
  draw(91, moon, 'finger', 0.56)
  draw(
    10,
    [
      [398, 369, 0.02],
      [503, 361, 0.7],
      [655, 360],
      [771, 346, 0.04],
    ],
    'palm',
  )
  draw(6, [
    [878, 315, 0.1],
    [776, 323],
    [681, 323, 0.04],
  ])
  for (const [x, y, r] of [
    [813, 242, 5],
    [746, 130, 7],
    [655, 103, 4],
    [359, 143, 8],
    [183, 168, 6],
    [104, 284, 8],
    [251, 242, 4],
    [421, 289, 4],
  ]) {
    draw(r, [[x, y]])
  }
  draw(6, [
    [428, 181, 1.3],
    [365, 215, 0.62],
    [212, 318, 0.05],
  ])
  // Taper the pressure over each summit so the displaced sand makes a shadow side.
  graze(
    67,
    [
      [276, 393, 0.21],
      [217, 473, 0.75],
      [168, 525, 1.15],
      [35, 632, 0.3],
    ],
    0.32,
  )
  graze(
    41,
    [
      [288, 405, 0.21],
      [244, 498, 0.63],
      [191, 550, 0.91],
      [161, 639, 0.28],
    ],
    0.31,
  )
  draw(17, [
    [0, 549, 0.1],
    [99, 493, 0.4],
    [142, 529, 0.19],
    [287, 373, 1.04],
    [359, 463, 0.45],
    [387, 448, 0.22],
    [506, 602, 0.04],
  ])
  draw(12, [
    [162, 568, 0.02],
    [239, 461, 0.8],
    [267, 450, 1.1],
    [284, 391, 0.21],
    [295, 427, 0.33],
    [331, 482, 0.01],
  ])
  draw(7, [
    [116, 621, 0.07],
    [192, 548],
    [222, 551, 0.3],
    [311, 471, 0.03],
  ])
  graze(
    78,
    [
      [762, 439, 0.18],
      [677, 542, 0.81],
      [602, 592, 0.99],
      [467, 668, 0.12],
    ],
    0.34,
  )
  graze(33, [
    [762, 452, 0.2],
    [711, 543, 0.86],
    [658, 591, 0.3],
  ])
  draw(18, [
    [405, 651, 0.05],
    [558, 527, 0.63],
    [607, 570, 0.2],
    [759, 416, 1.2],
    [879, 519, 0.24],
    [930, 488, 0.1],
  ])
  draw(13, [
    [510, 674, 0.02],
    [605, 615, 0.47],
    [717, 491, 1.15],
    [748, 451, 0.28],
    [790, 531, 0.03],
  ])
  draw(6, [
    [687, 574, 0.03],
    [762, 504],
    [831, 567, 0.04],
  ])
  // A cabin, a smoking chimney and the two lit windows.
  draw(7, [
    [612, 694, 0.35],
    [675, 638],
    [722, 686],
    [813, 683],
    [770, 635],
    [672, 638],
  ])
  draw(5, [
    [626, 682],
    [628, 721],
    [713, 721],
    [711, 684],
  ])
  draw(4, [
    [798, 686],
    [798, 714],
    [713, 719],
  ])
  draw(7, [
    [657, 713],
    [657, 687],
    [673, 687],
    [674, 715],
  ])
  for (const x of [740, 775])
    draw(7, [
      [x, 697],
      [x, 705],
    ])
  draw(5, [
    [763, 636],
    [762, 615],
    [774, 614],
    [774, 641],
  ])
  draw(
    6,
    [
      [769, 612, 0.4],
      [761, 601],
      [767, 587, 0.5],
      [791, 578, 0.3],
      [807, 555, 0.01],
    ],
    'palm',
  )
  function fir(x: number, y: number, H: number) {
    const s = H / 350
    draw(8 * s, [
      [x, y, 1.12],
      [x + 4, y - H * 0.41, 0.68],
      [x, y - H, 0.15],
    ])
    for (let i = 0; i < 8; i++) {
      const v = i / 8,
        m = y - H + H * (0.07 + v * 0.75),
        w = H * (0.042 + 0.215 * v)
      const points: Point[] = []
      for (const sign of [-1, 1]) {
        const side: Point[] = []
        for (let k = 0; k <= 9; k++) {
          const f = k / 9
          side.push([
            x + sign * f * w * (1 + 0.055 * rng()),
            m + w * (0.7 * f + 0.055 * rng() + 0.05 * Math.sin(k * 1.65)),
            (0.46 + 0.78 * rng()) * (0.12 + Math.sin(f * 2.95)),
          ])
        }
        points.push(...(sign < 0 ? side.reverse() : side))
      }
      draw((6 + 7 * v) * s, i % 2 ? points.reverse() : points, 'finger', 1.25)
    }
  }
  fir(851, 1024, 332)
  fir(244, 774, 203)
  fir(120, 838, 435)
  graze(66, [
    [45, 889, 0.25],
    [213, 850, 0.83],
    [422, 743, 0.03],
  ])
  graze(72, [
    [825, 1100, 0.26],
    [630, 982, 1],
    [557, 928, 0.37],
  ])
  // Palm pressure drops near the waterline. A few bright horizontal gestures
  // break into the banks already piled by the long first pass.
  for (const [x, y, r] of [
    [651, 964, 82],
    [641, 819, -110],
    [303, 787, -79],
    [372, 900, 128],
    [272, 1068, -90],
    [412, 1200, 109],
  ]) {
    draw(
      6,
      [
        [x - r, y, 0.04],
        [x, y - 4],
        [x + r, y + 1, 0.05],
      ],
      'finger',
      1.6,
    )
  }
  // Break up long ruler-straight passes using small, coherent changes
  // in lateral motion and pressure. Keep taps and short detail intact.
  const roughen = () => {
    for (const stroke of strokes) {
      if (stroke.points.length > 15) continue
      const path: Point[] = [stroke.points[0]]
      for (let i = 1; i < stroke.points.length; i++) {
        const [x, y, w = 1] = stroke.points[i - 1]
        const [bx, by, bw = 1] = stroke.points[i]
        const d = Math.hypot(bx - x, by - y)
        const steps = Math.ceil(d / 11)
        let bump = 0
        for (let j = 1; j < steps; j++) {
          const u = j / steps
          bump = 0.72 * bump + (rng() - 0.5) * Math.min(5, d * 0.034)
          const offset = (bump * Math.sin(Math.PI * u)) / d
          path.push([
            x + u * (bx - x) - (by - y) * offset,
            y + u * (by - y) + (bx - x) * offset,
            (w + (bw - w) * u) * (0.89 + 0.22 * rng()),
          ])
        }
        path.push(stroke.points[i])
      }
      stroke.points = path
    }
  }
  roughen()
  // The valley was composed on an upright tray. Set it in the middle of
  // the wide one and carry the country on to both sides.
  const valley = place(strokes, 0.68, width / 2 - 462 * 0.68, 0)
  strokes.length = 0
  graze(62, [
    [30, 150, 0.15],
    [210, 176, 0.9],
    [400, 160, 0.25],
  ])
  graze(58, [
    [1330, 120, 0.15],
    [1160, 150, 0.85],
    [985, 138, 0.25],
  ])
  draw(6, [
    [0, 436, 0.3],
    [86, 372],
    [152, 326, 0.8],
    [214, 384],
    [262, 424],
    [318, 386, 0.8],
    [372, 452],
    [404, 484, 0.3],
  ])
  draw(6, [
    [952, 470, 0.3],
    [1004, 412],
    [1046, 368, 0.8],
    [1098, 410],
    [1130, 430],
    [1214, 338, 0.85],
    [1290, 408],
    [1360, 388, 0.3],
  ])
  graze(46, [
    [70, 452, 0.2],
    [180, 420, 0.8],
    [330, 468, 0.3],
  ])
  graze(46, [
    [1010, 470, 0.25],
    [1200, 420, 0.8],
    [1330, 450, 0.25],
  ])
  draw(5, [
    [0, 514, 0.2],
    [182, 509, 0.8],
    [376, 506, 0.5],
  ])
  draw(5, [
    [986, 493, 0.5],
    [1176, 499, 0.8],
    [1360, 495, 0.2],
  ])
  for (const [x, y, r] of [
    [176, 602, 84],
    [282, 700, -62],
    [128, 806, 70],
    [1182, 588, -78],
    [1094, 694, 66],
    [1238, 792, -72],
  ]) {
    draw(
      4.5,
      [
        [x - r, y, 0.04],
        [x, y - 3],
        [x + r, y + 1, 0.05],
      ],
      'finger',
      1.6,
    )
  }
  roughen()
  return [...valley, ...strokes]
}

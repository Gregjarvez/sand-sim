import { artist } from '../artist.ts'
import { randomSource, width, type Point, type Stroke } from '../../sand/sand.ts'

export const performanceTitle = 'The Last Light'

// Every act works on the previous one's grains. The sun, the lantern and
// the owl's right iris all share the same small patch of exposed glass.
const sun = 855,
  sunY = 354
const leftEye = width - sun

function circle(x: number, y: number, r: number): Point[] {
  const n = Math.ceil((2 * Math.PI * r) / 8)
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (2 * Math.PI * i) / n
    return [x + Math.cos(a) * r, y + Math.sin(a) * r]
  })
}

// Quadratic curves, including a weight for the changing contact width.
function bow([x, y, w = 1]: Point, [u, v, h = 1]: Point, [a, b, k = 1]: Point): Point[] {
  return Array.from({ length: 33 }, (_, i) => {
    const t = i / 32,
      s = 1 - t
    return [
      s * s * x + 2 * t * s * u + t * t * a,
      s * s * y + 2 * t * s * v + t * t * b,
      s * s * w + 2 * t * s * h + t * t * k,
    ]
  })
}

function crossing() {
  const rng = randomSource(714)
  const marks: Stroke[] = []
  // Dust in successively lighter passes toward the horizon. Leave room
  // for the sun's reflection in the breaks between the waves.
  for (const [y, bend, flow] of [
    [46, -34, 0.42],
    [164, 38, 0.21],
    [314, -83, 0.1],
    [815, 94, 0.3],
    [681, 3, 0.18],
  ]) {
    marks.push(artist('dust', bow([34, y], [661, y + bend, 0.75], [1326, y]), 161, { pressure: flow }))
  }
  marks.push(
    artist('pour', circle(sun, sunY, 106), 62, { pressure: 0.38 }),
    artist(
      'dust',
      [
        [65, 529],
        [163, 497, 0.74],
        [230, 526],
        [311, 503, 0.4],
        [513, 553, 0.2],
      ],
      92,
      { pressure: 0.46 },
    ),
    artist(
      'dust',
      [
        [1320, 456],
        [1234, 438],
        [1176, 487],
        [1117, 470, 0.8],
        [971, 551, 0.14],
      ],
      112,
      { pressure: 0.6 },
    ),
  )
  for (let i = 0; i < 16; i++) {
    const y = 559 + i * 20
    const start = i % 2 ? 1312 : 48
    const end = sun + (i % 2 ? 1 : -1) * (12 + 174 * rng())
    marks.push(
      artist(
        'pour',
        bow([start, y, 0.5], [(start + end) / 2, y + rng() * 48 - 24, 1.6], [end, y, 0.13]),
        24 + rng() * 17,
        { pressure: 0.4 },
      ),
    )
  }
  marks.push(
    artist(
      'bank',
      [
        [70, 557, 0.3],
        [554, 549],
        [1040, 553],
        [1306, 546, 0.4],
      ],
      15,
    ),
    artist('sweep', bow([279, 559, 0.23], [311, 424, 1.56], [433, 304, 0.14]), 65),
    artist('sweep', bow([584, 577, 0.32], [552, 522, 1.23], [493, 348, 0.1]), 59),
    artist(
      'sweep',
      [
        [425, 304, 0.1],
        [393, 428, 0.52],
        [359, 553],
      ],
      67,
      { angle: 0 },
    ),
    artist(
      'sweep',
      [
        [487, 384, 0.08],
        [504, 486, 0.5],
        [532, 579],
      ],
      54,
      { angle: 0 },
    ),
    artist(
      'comb',
      [
        [70, 747, 0.35],
        [319, 739],
        [569, 758, 0.66],
        [815, 741, 0.1],
      ],
      21,
    ),
    artist(
      'comb',
      [
        [1295, 651, 0.5],
        [1148, 646],
        [1070, 661],
        [896, 654, 0.2],
      ],
      15,
    ),
  )
  // A broad, loaded curve forms the hull, with two sails on a shared mast.
  marks.push(
    artist('pour', bow([197, 630, 0.11], [432, 737, 1.8], [696, 615, 0.1]), 43, { pressure: 0.96 }),
    artist('pour', bow([224, 639, 0.24], [426, 673], [666, 630, 0.22]), 25, { pressure: 0.88 }),
    artist('pour', bow([443, 255, 0.3], [223, 454, 1.42], [244, 597]), 25, { pressure: 0.9 }),
    artist('pour', bow([247, 597], [317, 537, 0.66], [429, 566, 0.3]), 18, { pressure: 0.95 }),
    artist(
      'pour',
      [
        [428, 566],
        [444, 259, 0.48],
      ],
      10,
    ),
    artist('pour', bow([478, 298, 0.26], [631, 459], [625, 604]), 20),
    artist(
      'pour',
      [
        [623, 604],
        [473, 579, 0.6],
        [478, 298, 0.48],
      ],
      14,
    ),
    artist(
      'pour',
      [
        [461, 655],
        [461, 209, 0.6],
        [429, 211],
        [387, 226, 0.1],
        [454, 226],
      ],
      12,
    ),
    artist(
      'pour',
      [
        [207, 634, 0.2],
        [459, 224],
        [681, 627, 0.3],
      ],
      7,
    ),
  )
  for (const [x, y, r] of [
    [653, 236, 45],
    [707, 182, 28],
    [1073, 266, 33],
    [1153, 232, 22],
  ]) {
    marks.push(
      artist(
        'pour',
        [
          ...bow([x - r, y - r * 0.34, 0.18], [x - r * 0.3, y - r * 0.4], [x, y]),
          ...bow([x, y], [x + r * 0.25, y - r * 0.6], [x + r, y - r * 0.64, 0.15]),
        ],
        10,
      ),
    )
  }
  marks.push(artist('carve', circle(sun, sunY, 39), 52, { pressure: 1 }))
  for (let i = 0; i < 11; i++) {
    const y = 571 + i * 29
    const x = sun + (rng() - 0.5) * 98
    const span = 54 + rng() * 110
    marks.push(
      artist(
        'carve',
        bow([x - span, y, 0.12], [x, y + rng() * 20 - 10, 1.5], [x + span, y - 2, 0.09]),
        4 + rng() * 8,
      ),
    )
  }
  marks.push(
    artist('carve', bow([248, 645, 0.15], [427, 691], [659, 637, 0.2]), 6),
    artist('carve', bow([254, 582], [228, 488], [392, 313, 0.1]), 7),
  )
  return marks
}

function lighthouse() {
  const marks = [
    // Draw the beam outward from the old sun, skimming the upper rigging
    // but leaving both sails and the reflection in the water.
    artist(
      'sweep',
      [
        [752, 306, 0.1],
        [26, 23],
      ],
      60,
      { angle: 1.57 },
    ),
    artist(
      'sweep',
      [
        [954, 354, 0.09],
        [1333, 251],
      ],
      79,
      { angle: 1.57 },
    ),
    artist(
      'bank',
      [
        [854, 462, 0.53],
        [853, 547, 0.7],
        [855, 672],
      ],
      93,
      { angle: 0 },
    ),
    artist(
      'pour',
      [
        [686, 707, 0.22],
        [765, 677],
        [915, 706],
        [1031, 624],
        [1120, 652],
        [1223, 578],
        [1321, 611],
      ],
      83,
      { pressure: 0.9 },
    ),
    artist(
      'dust',
      [
        [763, 734, 0.18],
        [1002, 749],
        [1226, 694],
        [1326, 719],
      ],
      93,
      { pressure: 0.6 },
    ),
    artist(
      'pour',
      [
        [914, 446, 0.32],
        [948, 676],
      ],
      43,
      { pressure: 0.9 },
    ),
    artist(
      'pour',
      [
        [742, 451, 0.2],
        [848, 456, 1.3],
        [968, 445, 0.3],
      ],
      28,
      { pressure: 1 },
    ),
    artist(
      'pour',
      [
        [732, 253, 0.25],
        [852, 176],
        [974, 253, 0.2],
      ],
      31,
    ),
    artist(
      'pour',
      [
        [756, 248, 0.5],
        [854, 219, 1.7],
        [956, 248, 0.5],
      ],
      31,
    ),
    artist(
      'pour',
      [
        [751, 251],
        [960, 251],
      ],
      20,
    ),
    artist(
      'pour',
      [
        [855, 184],
        [855, 111, 0.27],
      ],
      11,
    ),
    artist('dab', [[855, 142]], 15),
  ]
  for (const sign of [-1, 1]) {
    marks.push(
      artist(
        'pour',
        [
          [sun + sign * 107, 247],
          [sun + sign * 107, 442],
        ],
        13,
      ),
      artist(
        'pour',
        [
          [sun + sign * 62, 451],
          [sun + sign * 105, 694],
        ],
        15,
      ),
    )
  }
  marks.push(
    artist(
      'pour',
      [
        [719, 451],
        [719, 412],
        [990, 412],
        [990, 451],
        [719, 451],
      ],
      8,
    ),
    artist(
      'pour',
      [
        [786, 533, 0.43],
        [925, 480],
      ],
      22,
    ),
    artist(
      'pour',
      [
        [765, 616, 0.52],
        [938, 550],
      ],
      22,
    ),
    artist(
      'pour',
      [
        [840, 676],
        [840, 632],
        [856, 630],
        [856, 677],
      ],
      19,
    ),
  )
  for (let x = 742; x < 990; x += 27)
    marks.push(
      artist(
        'pour',
        [
          [x, 412],
          [x, 449],
        ],
        8,
      ),
    )
  marks.push(
    artist(
      'carve',
      [
        [778, 244],
        [890, 245],
        [949, 244, 0.18],
      ],
      5,
    ),
    artist(
      'carve',
      [
        [762, 456],
        [927, 456, 0.15],
      ],
      4,
    ),
    artist(
      'carve',
      [
        [732, 677, 0.1],
        [769, 612],
        [790, 487, 0.27],
      ],
      7,
    ),
    artist(
      'carve',
      [
        [730, 708, 0.1],
        [801, 694],
        [847, 716, 0.53],
        [916, 713],
        [1002, 636, 0.05],
      ],
      7,
    ),
    artist(
      'flick',
      [
        [1030, 633],
        [1110, 653, 0.7],
        [1170, 624, 0.1],
      ],
      6,
    ),
    artist(
      'flick',
      [
        [1221, 596],
        [1264, 612, 0.55],
        [1304, 609, 0.1],
      ],
      6,
    ),
  )
  const rng = randomSource(421)
  for (let i = 0; i < 19; i++) {
    const x = 66 + rng() * 1230,
      y = 37 + rng() * 113
    if ((x >= 810 && x <= 900) || (x < 519 && y > x * 0.37 - 65)) continue
    marks.push(artist('carve', [[x, y]], 3 + rng() * 5, { pressure: 1 }))
  }
  return marks
}

function owl() {
  // Fan the sand from the ship and the tower outward into two cheeks.
  // The old lamp stays lit while its companion is uncovered on the left.
  const marks = [
    artist(
      'sweep',
      [
        [695, 510],
        [433, 487],
        [285, 440, 0.7],
      ],
      134,
      { angle: [1.57, 1.91] },
    ),
    artist('sweep', bow([649, 688, 0.7], [334, 615, 1.2], [259, 449, 0.2]), 108),
    artist(
      'sweep',
      [
        [640, 605, 0.65],
        [786, 576],
        [964, 521],
        [1075, 422, 0.47],
      ],
      141,
    ),
    artist('sweep', bow([640, 694, 0.7], [1028, 608, 1.24], [1092, 473, 0.2]), 105),
    artist('sweep', bow([685, 296, 0.76], [442, 221, 1.42], [350, 334, 0.6]), 129),
    artist('sweep', bow([584, 189, 0.25], [835, 109, 1.6], [1013, 212, 0.18]), 80),
    artist(
      'sweep',
      [
        [690, 354, 0.62],
        [775, 353],
      ],
      104,
    ),
    artist(
      'sweep',
      [
        [930, 356],
        [1002, 351],
        [1072, 331, 0.65],
      ],
      109,
    ),
    artist(
      'sweep',
      [
        [589, 447, 0.36],
        [838, 452],
        [1049, 437, 0.57],
      ],
      56,
    ),
    artist('smudge', bow([35, 132], [526, 285], [372, 615]), 111),
    artist('smudge', bow([1323, 321], [908, 378], [1027, 651]), 125),
    artist('feather', bow([902, 707], [691, 503], [473, 534]), 91),
    artist('dust', bow([67, 237], [680, -36, 1.1], [1290, 232]), 122, { pressure: 0.62 }),
    artist('dust', bow([49, 137], [203, 278, 1.7], [149, 794]), 141, { pressure: 0.51 }),
    artist('dust', bow([1308, 176], [1132, 278, 1.6], [1224, 800]), 144, { pressure: 0.52 }),
    artist('dust', bow([134, 796], [645, 900], [1229, 812]), 98, { pressure: 0.4 }),
  ]
  for (const sign of [-1, 1]) {
    const side = (x: number) => 680 + sign * x
    marks.push(
      artist('pour', bow([side(20), 285, 0.3], [side(185), 160], [side(434), 96, 0.28]), 79),
      artist('pour', bow([side(447), 86, 0.09], [side(394), 296, 1.4], [side(358), 311]), 71),
      artist('pour', bow([side(339), 218, 0.54], [side(535), 563, 1.3], [side(77), 735, 0.22]), 70),
      artist('dust', bow([side(126), 679, 0.17], [side(356), 523], [side(312), 316]), 105, { pressure: 0.26 }),
      artist('pour', bow([side(236), 584, 0.16], [side(426), 545, 0.83], [side(525), 844]), 88),
      artist('pour', circle(side(175), sunY, 108), 56, { pressure: 0.89 }),
      artist('pour', bow([side(4), 408, 0.27], [side(47), 264, 1.4], [side(332), 223, 0.1]), 42),
      artist('pour', bow([side(254), 477, 0.14], [side(86), 542], [side(4), 448, 0.3]), 29),
      artist('dust', bow([side(15), 594, 0.26], [side(243), 575], [side(363), 384, 0.19]), 76, { pressure: 0.37 }),
    )
  }
  marks.push(
    artist(
      'pour',
      [
        [680, 584, 0.07],
        [641, 462],
        [680, 434],
        [719, 462],
        [680, 584, 0.07],
      ],
      28,
    ),
    artist(
      'pour',
      [
        [680, 444],
        [680, 502, 1.5],
        [680, 568, 0.24],
      ],
      37,
    ),
  )
  for (const x of [leftEye, sun]) marks.push(artist('carve', circle(x, sunY, 41), 48, { pressure: 1 }))
  for (const x of [leftEye, sun]) {
    marks.push(
      artist('pour', circle(x, sunY, 29), 38, { pressure: 1 }),
      artist('dab', [[x, sunY]], 53, { pressure: 1 }),
    )
  }
  for (const sign of [-1, 1]) {
    const side = (x: number) => 680 + sign * x
    marks.push(
      artist('comb', bow([side(292), 404, 0.17], [side(268), 531], [side(86), 584, 0.15]), 14),
      artist('comb', bow([side(324), 436, 0.12], [side(277), 563], [side(92), 630, 0.25]), 16),
      artist('comb', bow([side(382), 574, 0.26], [side(505), 679], [side(490), 812, 0.19]), 21),
      artist('comb', bow([side(44), 286, 0.26], [side(285), 187], [side(413), 121, 0.22]), 12),
    )
  }
  for (const sign of [-1, 1]) {
    const side = (x: number) => 680 + sign * x
    marks.push(
      artist('carve', bow([side(3), 368, 0.17], [side(103), 231, 1.43], [side(314), 221, 0.12]), 15),
      artist('carve', bow([side(254), 220, 0.17], [side(374), 206], [side(428), 111, 0.08]), 11),
      artist('flick', bow([side(288), 316], [side(381), 306], [side(407), 254, 0.17]), 8),
      artist('carve', bow([side(291), 350, 0.1], [side(274), 505], [side(151), 479, 0.18]), 7),
    )
    for (let i = 0; i < 6; i++) {
      const x = 45 + i * 50,
        y = 715 - i * i * 3
      marks.push(
        artist('flick', bow([side(x), y, 0.31], [side(x + 9), y + 46, 1.6], [side(x + 40), y + 61, 0.1]), 9),
      )
    }
  }
  marks.push(artist('carve', bow([661, 489, 0.15], [668, 442, 1.6], [704, 459, 0.11]), 7))
  // Loose down feathers cross the earlier ripples, but the waterline
  // remains visible at the foot of the portrait.
  for (let i = -3; i <= 3; i++) {
    const x = 680 + i * 85,
      y = 774 - i * i * 6
    marks.push(artist('flick', bow([x - 29, y, 0.12], [x - 12, y + 35, 1.7], [x + 9, y + 44, 0.12]), 12))
    marks.push(artist('flick', bow([x + 29, y, 0.12], [x + 19, y + 24], [x + 9, y + 44, 0.15]), 11))
  }
  const stars = randomSource(225)
  for (let i = 0; i < 22; i++) {
    const x = stars() * 133 + 47,
      y = stars() * 680 + 101
    marks.push(artist('carve', [[i < 11 ? x : width - x, y]], 2 + stars() * 6, { pressure: 1 }))
  }
  // Save the catchlights until the end, so the gaze meets the camera
  // just as the arm leaves the frame.
  for (const x of [leftEye, sun]) {
    marks.push(
      artist('carve', [[x + 15, sunY + 12]], 6, { pressure: 1 }),
      artist('carve', [[x - 18, sunY - 17]], 14, { pressure: 1 }),
    )
  }
  return marks
}

// Registered regions on the glass, in the same coordinates as photo subjects.
// The rigging, lantern rail and eyes identify the late detail in each drawing.
export function performanceScenes() {
  return [
    { title: 'Open water', strokes: crossing(),
      brief: { required: 'A sailboat with a triangular sail beneath a round light', unwanted: 'A lighthouse tower with beams' },
      subject: { body: [180, 192, 710, 744], key: [375, 188, 505, 586] } },
    { title: 'The beacon', strokes: lighthouse(),
      brief: { required: 'A sailboat beside a lighthouse throwing beams', unwanted: 'A large face with two owl eyes' },
      subject: { body: [703, 105, 1000, 709], key: [710, 399, 1002, 467] } },
    { title: 'Night watch', strokes: owl(),
      brief: { required: 'An owl face with two prominent eyes', unwanted: 'An intact boat or lighthouse' },
      subject: { body: [214, 80, 1146, 777], key: [432, 279, 929, 432] } },
  ]
}

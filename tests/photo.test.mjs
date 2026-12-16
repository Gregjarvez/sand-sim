import { extendEdges } from '../src/photo/edges.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { traceContours } from '../src/photo/contours.ts'
import { schedule, toolFor } from '../src/tools/changer.ts'
import { gestures } from '../src/tools/gesture.ts'
import { applyContact, bareSeed, grains } from '../src/sand/grains.ts'
import { width, height } from '../src/sand/sand.ts'
import { pourHeight } from '../src/robot/pivot.ts'
import { aiCols, aiRows } from '../src/photo/guidance.ts'
import { clearWith, cols, rows, interpret } from '../src/photo/photo.ts'

const options = { detail: 0.85, contrast: 1.1, texture: 0.6, relief: 0, passes: 3, material: 'river' }
function image(value) {
  const pixels = new Uint8ClampedArray(cols * rows * 4).fill(255)
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const i = 4 * (y * cols + x)
      pixels.fill(value(x, y), i, i + 3)
    }
  return pixels
}

test('refinement reduces transmission error across curved highlights and shaded slopes', () => {
  const input = image((x, y) =>
    y < 80 + 30 * Math.sin(x * 0.02) || Math.abs(x - 175 - 70 * Math.cos(y * 0.04)) < 5 ? 255 : 30 + x * 0.5,
  )
  const plan = interpret(input, { ...options, reveal: false })
  assert.equal(plan.errors.length, 4)
  assert.ok(plan.errors.at(-1) < plan.errors[0] * 0.65)
  assert.ok(plan.strokes.some((s) => s.action === 'lift'))
  assert.ok(plan.strokes.every((s) => !s.clump && s.pressure > 0 && s.pressure <= 1))
  assert.deepEqual(interpret(input, { ...options, reveal: false }), plan)
})
test('blank glass stays empty and malformed pixel grids are rejected', () => {
  assert.equal(
    interpret(
      image(() => 255),
      { ...options, contrast: 0.5 },
    ).strokes.length,
    0,
  )
  assert.throws(() => interpret(new Uint8ClampedArray(), options), /Invalid image size/)
})

test('a framed photograph opens the light on the measured bed before the normal detail passes', () => {
  const moon = image((x, y) => Math.hypot(x - 145, y - 109) < 72 ? 255 : 28)
  const plan = interpret(moon, { ...options, reveal: false })
  const opening = plan.strokes.findIndex(stroke => stroke.expression?.gather)
  assert.ok(opening > 0 && opening <= 7)
  assert.ok(plan.strokes.slice(0, opening).every(stroke => stroke.action === 'pour'))
  assert.equal(plan.errors.length, options.passes + 1)
  assert.ok(plan.errors.at(-1) < 0.05)
  assert.ok(plan.errors.at(-1) < plan.errors[0])
  for (const skip of [{ passes: 0 }, { palette: 'natural' }, { previous: plan.strokes.slice(0, 2) }]) {
    const result = interpret(moon, { ...options, passes: 1, ...skip })
    assert.ok(!result.strokes.some(stroke => stroke.expression?.gather))
  }
})

test('raised details stay on a textured foreground bank, away from matching sky silhouettes', () => {
  const input = image((x, y) => {
    if (y < 55 || y > 180) return 255
    if ((y === 57 || y === 178) && x % 8 === 0) return 155
    return 44
  })
  const { strokes } = interpret(input, { ...options, relief: 0.6 })
  const accents = strokes.filter((s) => s.clump)
  assert.ok(accents.length >= 5)
  assert.ok(accents.every(({ points: [[, y]] }) => y > 700 && y < 730))
})

test('the fitted image continues diagonal light into odd margins in either orientation', () => {
  for (const transpose of [false, true]) {
    const [width, height] = transpose ? [41, 80] : [80, 41]
    const index = (x, y) => 4 * (transpose ? x * width + y : y * width + x)
    const input = new Uint8ClampedArray(width * height * 4).fill(255)
    for (let y = 10; y < 30; y++)
      for (let x = 0; x < 80; x++) {
        const i = index(x, y)
        input.fill(x > 20 + y ? 210 : 30, i, i + 3)
      }
    const result = input.slice()
    extendEdges(result, width, height, transpose ? 20 : 80, transpose ? 80 : 20)
    for (let y = 0; y < 41; y++) {
      assert.equal(result[index(0, y)], 30)
      assert.equal(result[index(79, y)], 210)
      if (y >= 10 && y < 30) for (let x = 0; x < 80; x++) assert.equal(result[index(x, y)], input[index(x, y)])
    }
    assert.ok(result[index(26, 0)] > 120)
    assert.ok(result[index(53, 40)] < 120)
  }
})

test('matching aspect ratios and white photographs need no correction', () => {
  const pixels = image((x, y) => (x + y) % 256)
  const copy = pixels.slice()
  extendEdges(copy, cols, rows, cols, rows)
  assert.deepEqual(copy, pixels)
  const white = image(() => 255)
  extendEdges(white, cols, rows, 1, rows)
  assert.ok(white.every((value) => value === 255))
})

test('the AI planner rejects misaligned maps and leaves white glass clear', () => {
  const count = aiCols * aiRows
  const pixels = new Uint8ClampedArray(count * 4).fill(255)
  const focus = new Float32Array(count).fill(1)
  const contour = new Float32Array(count)
  assert.throws(() => interpret(pixels, options, { focus, contour: contour.subarray(1) }), /AI maps/)
  assert.deepEqual(interpret(pixels, options, { focus, contour }).strokes, [])
  assert.deepEqual(interpret(pixels, { ...options, regions: [] }, { focus, contour }).strokes, [])
})

test('the Director carves the early subject before finishing the wide pours', () => {
  const count = aiCols * aiRows
  const pixels = new Uint8ClampedArray(count * 4).fill(255)
  const focus = new Float32Array(count)
  const contour = new Float32Array(count)
  // Two shaded discs. The local map favours the left one, the director
  // asks to start on the right. Both have a thin highlight to open up.
  for (let i = 0; i < count; i++) {
    const x = i % aiCols, y = Math.floor(i / aiCols)
    const dx = x - (x < 340 ? 170 : 510)
    const r = Math.hypot(dx, y - 231)
    if (r < 128 && Math.abs(dx) > 4) pixels.fill(42, i * 4, i * 4 + 3)
    focus[i] = x < 340 ? Math.max(0, 1 - r / 120) : 0
    contour[i] = Number(Math.abs(r - 128) < 2)
  }
  const maps = { focus, contour }
  const settings = { ...options, passes: 1, detail: 0.35 }
  const regions = [{ label: 'Right', x: 75, y: 50, radius: 15, order: 'early' }]
  const directed = { ...settings, regions }
  const plan = interpret(pixels, directed, maps)
  const { samples } = gestures(plan.strokes)
  const { exchanges } = schedule(samples, 'sleeve', pourHeight)
  assert.deepEqual(exchanges.slice(0, 3).map(e => e.to.attachment), ['diffuser', 'blade', 'diffuser'])
  assert.ok(exchanges[1].end < 15, 'includes the initial pickup and tool change')
  assert.ok(exchanges[0].to.x > 680 && exchanges[1].to.x > 680)
  assert.ok(samples.some(s => s.attachment === 'diffuser' && s.x < 680 && s.t > exchanges[1].end))
  assert.equal(plan.errors.length, 2)
  assert.ok(plan.errors[1] < plan.errors[0])
  assert.deepEqual(interpret(pixels, directed, maps), plan)

  const automatic = interpret(pixels, { ...settings, regions: [] }, maps)
  assert.ok(automatic.strokes[0].points[0][0] < 680)
  const local = interpret(pixels, { ...settings, reveal: false }, maps)
  const lastWide = local.strokes.findLastIndex(s => toolFor(s) === 'diffuser')
  assert.ok(local.strokes.findIndex(s => s.action !== 'pour') > lastWide)
  const broad = interpret(pixels, { ...directed, passes: 0 }, maps)
  assert.ok(broad.strokes.every(s => toolFor(s) === 'diffuser'))
})

test('a late region is drawn through every pass after the rest of the picture', () => {
  const count = aiCols * aiRows
  const pixels = new Uint8ClampedArray(count * 4).fill(255)
  const focus = new Float32Array(count)
  const contour = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const x = i % aiCols, y = Math.floor(i / aiCols)
    const dx = x - (x < 340 ? 170 : 510)
    const r = Math.hypot(dx, y - 231)
    if (r < 128 && Math.abs(dx) > 4) pixels.fill(42 + (x % 7) * 9, i * 4, i * 4 + 3)
    focus[i] = Math.max(0, 1 - r / 120)
    contour[i] = Number(Math.abs(r - 128) < 2)
  }
  const regions = [
    { label: 'Left', x: 25, y: 50, radius: 15, order: 'early' },
    { label: 'Right', x: 75, y: 50, radius: 15, order: 'late' },
  ]
  const plan = interpret(pixels, { ...options, passes: 3, detail: 0.5, regions }, { focus, contour })
  // The late zone is within 184 px of the right region's centre.
  const distances = s => s.points.map(([x, y]) => Math.hypot(x - 1020, y - 462))
  const first = plan.strokes.findIndex(s => Math.min(...distances(s)) < 120)
  const rest = plan.strokes.slice(first)
  assert.ok(first > 0, 'the rest of the picture is drawn first')
  // Its refinements may lift its own spill within a coarse pour outside it.
  assert.ok(rest.every(s => Math.max(...distances(s)) < 250), 'nothing returns outside after the late region starts')
  assert.ok(rest.some(s => s.action === 'lift'), 'the late region is refined too')
  assert.ok(plan.strokes.slice(0, first).every(s => Math.min(...distances(s)) > 150), 'the late zone stays empty until then')
})

test('the final detail pass prioritises the subject and separates dark and bright sides', () => {
  const focus = new Float32Array(aiCols * aiRows)
  const contour = new Float32Array(focus.length)
  const luma = new Float32Array(focus.length)
  for (const x of [100, 200]) {
    for (let y = 80; y < 160; y++) {
      const i = y * aiCols + x
      focus[i] = Number(x === 200)
      contour[i] = 0.9
      luma[i + 2] = 1
    }
  }
  const { dark, light } = traceContours({ focus, contour }, luma, 1 / 360, 0.6)
  assert.equal(dark.length, 1)
  assert.equal(light.length, 1)
  assert.equal(toolFor(dark[0]), 'micro')
  assert.equal(toolFor(light[0]), 'suction')
  assert.equal(dark[0].points.length, 80)
  assert.ok(dark[0].points.every(([x]) => x > 397 && x < 401))
  assert.ok(light[0].points.every(([x]) => x > 401))
  assert.ok(dark[0].points[0][2] < dark[0].points[1][2])
})

test('photo palettes select minerals by tone and refine the mixed transmission', () => {
  const input = image(x => x < 110 ? 45 : x < 224 ? 125 : 182)
  for (const [palette, expected] of [['duo', ['basalt', 'quartz']], ['natural', ['basalt', 'quartz', 'river']]]) {
    const { strokes, errors } = interpret(input, { ...options, palette })
    assert.deepEqual([...new Set(strokes.filter(s => s.action === 'pour').map(s => s.material))].sort(), expected)
    assert.ok(strokes.every(s => s.action === 'pour' || !s.material))
    assert.ok(errors.at(-1) < errors[0])
  }
})

test('a warm skyline and its dark silhouettes use exactly the original one-sand drawing', () => {
  const pixels = image(() => 0)
  for (let i = 0; i < cols * rows; i++) {
    const x = i % cols, y = Math.floor(i / cols)
    const lamp = Math.abs(x - 219) < 3 && y >= 60
    const skyline = y > 145 + 15 * Math.sin(Math.floor(x / 16))
    pixels.set(lamp ? [12, 11, 16] : skyline ? [97, 52, 21] : [255, 180, 58], i * 4)
  }
  const settings = {
    ...options, passes: 1,
    regions: [
      { label: 'Lamp', x: 64, y: 48, radius: 7, order: 'early', material: 'basalt' },
      { label: 'Sunset', x: 30, y: 22, radius: 14, order: 'natural', material: 'desert' },
      { label: 'Tower', x: 32, y: 84, radius: 8, order: 'natural', material: 'garnet' },
    ],
    marks: [{ action: 'pour', material: 'starry', tool: 'finger', radius: 4, pressure: 0.4, points: [[880, 290]] }],
  }
  const original = interpret(pixels, settings)
  assert.ok(original.strokes.some(s => s.action === 'pour'))
  assert.ok(original.strokes.every(s => !s.material))
  for (const palette of ['mono', 'auto']) assert.deepEqual(interpret(pixels, { ...settings, palette }), original)
  assert.equal(settings.marks[0].material, 'starry')
})

test('one distinct feature earns one run of broad pours, even against a background of the same brightness', () => {
  const pixels = image(() => 88)
  for (let i = 0; i < cols * rows; i++) {
    const x = i % cols, y = Math.floor(i / cols)
    if (Math.hypot(x - 85, y - 115) < 29) pixels.set([213, 55, 45], i * 4)
    if (Math.hypot(x - 255, y - 115) < 20) pixels.set([42, 52, 200], i * 4)
  }
  const blue = { label: 'Blue', x: 75, y: 50, radius: 9, order: 'natural', material: 'starry' }
  const red = { label: 'Red', x: 25, y: 50, radius: 9, order: 'natural', material: 'garnet' }
  const settings = { ...options, palette: 'auto', material: 'quartz', regions: [blue, red] }
  const { strokes, errors, accentRegion } = interpret(pixels, settings)
  assert.equal(accentRegion, 1)
  const pours = strokes.filter(s => s.action === 'pour')
  const accent = pours.filter(s => s.material)
  assert.ok(accent.length && accent.length < pours.length)
  assert.ok(accent.every(s => s.material === 'garnet' && toolFor(s) === 'diffuser'))
  assert.ok(accent.every(s => s.points.every(([x, y]) => Math.hypot(x - 340, y - 462) < 130)))
  assert.equal(pours.indexOf(accent.at(-1)) - pours.indexOf(accent[0]) + 1, accent.length)
  assert.ok(errors.at(-1) < errors[0], 'refinement accounts for the Look sand underneath the accent')
  // A coloured photograph alone never requests a colour. A mismatched
  // hue, a broad region or the base sand itself cannot add an accent.
  const ignored = [{ ...red, material: 'starry' }, { ...red, radius: 30 }, { ...red, material: 'quartz' }]
  for (const regions of [[], ignored]) {
    const plan = interpret(pixels, { ...settings, regions, passes: 0 })
    assert.ok(plan.strokes.every(s => !s.material))
  }
})

test('colour match distinguishes mineral hues and keeps gravel for clumps', async () => {
  const { layerOrder, pigment } = await import('../src/sand/mineral.ts')
  const input = image(() => 0)
  for (let i = 0; i < cols * rows; i++)
    input.set(pigment[layerOrder[Math.floor(i % cols * layerOrder.length / cols)]], 4 * i)
  const { strokes } = interpret(input, { ...options, palette: 'full' })
  const used = new Set(strokes.filter(s => s.action === 'pour').map(s => s.material))
  assert.deepEqual(used, new Set(layerOrder.filter(kind => kind !== 'gravel')))
})

test('colour match leaves out a sand that would cover only a sliver', async () => {
  const { pigment } = await import('../src/sand/mineral.ts')
  const input = image(() => 0)
  // Desert everywhere, with a starry stripe across 2% of the width.
  for (let i = 0; i < cols * rows; i++) input.set(pigment[i % cols < cols * 0.02 ? 'starry' : 'desert'], 4 * i)
  const { strokes } = interpret(input, { ...options, palette: 'full' })
  const used = new Set(strokes.filter(s => s.action === 'pour').map(s => s.material))
  assert.ok(used.has('desert'))
  assert.ok(!used.has('starry'))
})

test('a region can pin a sand for mixed palettes and mono ignores it', () => {
  const input = image(x => (x % 40 < 20 ? 60 : 150))
  const regions = [{ label: 'Rose', x: 75, y: 50, radius: 20, order: 'natural', material: 'garnet' }]
  const pours = interpret(input, { ...options, palette: 'natural', regions }).strokes.filter(s => s.action === 'pour')
  const centre = s => s.points.reduce(([u, v], [x, y]) => [u + x / s.points.length, v + y / s.points.length], [0, 0])
  // The region sits at 75% across, half way down, with a 272 px radius.
  const distance = s => Math.hypot(centre(s)[0] - 1020, centre(s)[1] - 462)
  const inside = pours.filter(s => distance(s) < 200)
  assert.ok(inside.length > 0)
  assert.ok(inside.every(s => s.material === 'garnet'))
  assert.ok(pours.filter(s => distance(s) > 272).every(s => s.material !== 'garnet'))
  const mono = interpret(input, { ...options, regions }).strokes
  assert.ok(mono.every(s => !s.material))
})


test('photo corrections push connected highlights and reserve suction for difficult local corrections', () => {
  const line = [[10, 10], [20, 10], [30, 10]]
  assert.equal(toolFor(clearWith({ action: 'lift', tool: 'finger', radius: 12, points: line }, 16)), 'blade')
  assert.equal(toolFor(clearWith({ action: 'lift', tool: 'finger', radius: 3, points: line }, 4)), 'stylus')
  assert.equal(toolFor(clearWith({ action: 'lift', tool: 'finger', radius: 6, points: line }, 8)), 'stylus')
  assert.equal(toolFor(clearWith({ action: 'lift', tool: 'finger', radius: 6, points: line }, 8, 0.7)), 'suction')
  // A single tap would push a ring, so it stays with suction.
  assert.equal(toolFor(clearWith({ action: 'lift', tool: 'finger', radius: 12, points: [[10, 10]] }, 16)), 'suction')

  const count = aiCols * aiRows
  const pixels = new Uint8ClampedArray(count * 4).fill(255)
  const focus = new Float32Array(count), contour = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const x = i % aiCols, y = Math.floor(i / aiCols)
    const head = Math.hypot(x - aiCols / 2, y - aiRows * 0.3) / (aiRows * 0.15)
    const inside = head < 1 || (Math.abs(x - aiCols / 2) < aiCols * 0.18 && y > aiRows * 0.42)
    const v = inside ? 60 + 80 * Math.sin(x * 0.05) ** 2 + (head < 1 ? 60 * (1 - head) : 0) : 200 - y * 0.2
    pixels.fill(v, 4 * i, 4 * i + 3)
    focus[i] = inside ? 1 : 0.1
    contour[i] = Number(Math.abs(head - 1) < 0.03)
  }
  const plan = interpret(pixels, { ...options, relief: 0.35, palette: 'mono' }, { focus, contour })
  const { samples } = gestures(plan.strokes)
  const time = {}
  for (let i = 1; i < samples.length; i++)
    if (!samples[i].start) time[samples[i].attachment] = (time[samples[i].attachment] ?? 0) + samples[i].t - samples[i - 1].t
  const total = Object.values(time).reduce((a, b) => a + b)
  assert.ok(time.blade > 0 && time.stylus > 0)
  assert.ok(time.blade + time.stylus > 1.5 * time.suction)
  assert.ok(time.suction < 0.18 * total)
  const bed = grains(width, height, bareSeed())
  let poured = 0, lifted = 0
  for (const [i, s] of samples.entries()) {
    const before = bed.count
    applyContact(bed, s, samples[i - 1] ?? s)
    if (s.action === 'pour') poured += bed.count - before
    if (s.action === 'lift') lifted += before - bed.count
  }
  assert.ok(lifted < 0.08 * poured, lifted + ' of ' + poured)
  assert.ok(plan.errors.at(-1) < plan.errors[0] * 0.75)
})

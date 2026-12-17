// What each tool does to the sand, against what the real one would do.
import assert from 'node:assert/strict'
import test from 'node:test'
import { bladeEdge, bristleDepth, feltEdge, wedge } from '../src/engine/blade.ts'
import { applyContact, bareSeed, grainHeight, grains, repose } from '../src/sand/grains.ts'
import { height, width } from '../src/sand/sand.ts'
import { mouthRadius, sprays } from '../src/sand/tips.ts'
import { clusters, inFlight } from '../src/tools/clumps.ts'
import { gestures } from '../src/tools/gesture.ts'
import { landings, pourHeight } from '../src/tools/throw.ts'
import { film, robot } from './fixtures/scene.mjs'

const tau = 2 * Math.PI
const line = [[320, 460], [1000, 460]]
// An even bed with this many grains on every pixel.
function layer(per) {
  let state = 5
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const packed = new Uint32Array(Math.round(width * height * per))
  for (let i = 0; i < packed.length; i++)
    packed[i] = Math.floor(random() * ((width - 1) * 16 - 1)) | Math.floor(random() * ((height - 1) * 16 - 1)) << 16
  return grains(width, height, { packed, state: 99 })
}
function play(bed, ...strokes) {
  const { samples } = gestures(strokes)
  samples.forEach((s, i) => applyContact(bed, s, samples[i - 1] ?? s))
  return bed
}
// Grains on each pixel of a rectangle.
function depth(bed, x0, y0, x1, y1) {
  let sum = 0
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += bed.coverage[y * width + x]
  return sum / 256 / (x1 - x0) / (y1 - y0)
}
const across = (bed, from, to, x0 = 500, x1 = 850) =>
  Array.from({ length: to - from }, (_, i) => depth(bed, x0, from + i, x1, from + i + 1))
const blade = (radius, more = {}, rest = {}) =>
  ({ tool: 'palm', radius, points: line, ...rest, expression: { angle: [Math.PI / 2], lip: true, ...more } })

test('a pour on one spot piles up at the angle of repose and keeps every grain', () => {
  const bed = grains(width, height, bareSeed())
  const tap = { tool: 'finger', action: 'pour', radius: 12, points: [[600, 400]] }
  play(bed, tap)
  const one = bed.count
  play(bed, ...Array(15).fill(tap))
  assert.ok(Math.abs(bed.count / (16 * one) - 1) < 0.02, 'the outlet has to feed a full pile too')
  assert.equal(bed.spilled, 0)
  // Feed it until its sides are long enough to measure.
  play(bed, ...Array(45).fill(tap))
  const tall = [0, 12, 24].map(d => depth(bed, 600 + d, 396, 604 + d, 404) * grainHeight)
  const angle = Math.atan((tall[0] - tall[2]) / 24) * 360 / tau
  assert.ok(Math.abs(angle - 34) < 3, 'the pile stands at ' + angle)
  // No side is steeper anywhere, so nothing is left to slide.
  const columns = width / 4, { loads } = bed
  let steepest = 0
  for (let i = 0; i < loads.length; i++) if (i % columns) steepest = Math.max(steepest, Math.abs(loads[i] - loads[i - 1]))
  assert.ok(steepest <= repose + 2)
  assert.ok(tall[0] > 15, 'a heap, not a flat disc')
})

test('a square lip clears its own length, and the same lip edge-on draws a thin line', () => {
  const clear = angle => {
    const rows = across(play(layer(2), blade(90, { angle: [angle] })), 300, 620)
    return rows.filter(v => v < 1).length
  }
  const face = clear(Math.PI / 2), edge = clear(0)
  assert.ok(Math.abs(face - 180) < 9, `square on ${face}`)
  assert.ok(Math.abs(edge - 2 * bladeEdge(90)) < 5, `edge-on ${edge}`)
})

test('a blade pushes a ridge ahead, spills at both ends and leaves a bank where it stops', () => {
  const bed = layer(2), count = bed.count
  play(bed, blade(90, { gather: true }))
  assert.equal(bed.count, count)
  assert.ok(depth(bed, 500, 400, 900, 520) < 0.02, 'the glass behind it')
  // The sand it has not lost at the ends waits against the leading face.
  const load = depth(bed, 1000, 440, 1060, 480) * 60
  assert.ok(load > 400, 'ridge ' + load)
  const rest = depth(bed, 1000 + 8 + Math.ceil(1.4 * wedge(load)), 440, 1120, 480)
  assert.ok(Math.abs(rest - 2) < 0.2, 'the bed beyond the wedge is still flat ' + rest)
  for (const y of [354, 550]) assert.ok(depth(bed, 500, y, 850, y + 16) > 2.3, 'a windrow along each end')
})

test('the film under a blade depends on its pressure, and not on the number of steps', () => {
  const film = (pressure, steps = 100) => {
    const bed = layer(2)
    const at = i => ({ tool: 'palm', x: 320 + 680 * i / steps, y: 460, r: 90, heading: 0, angle: Math.PI / 2, pressure, velocity: 900, touch: pressure, lip: true, start: !i })
    for (let i = 0; i <= steps; i++) applyContact(bed, at(i), at(Math.max(0, i - 1)))
    return depth(bed, 450, 400, 880, 520)
  }
  const [light, half, firm] = [0.25, 0.5, 1].map(p => film(p))
  assert.ok(light > half + 0.15 && half > firm + 0.15 && light < 2, `${light} ${half} ${firm}`)
  assert.ok(firm < 0.02)
  for (const steps of [25, 400]) assert.ok(Math.abs(film(0.5, steps) / half - 1) < 0.15, steps + ' steps: ' + film(0.5, steps))
})

test('a blade that turns on the spot sweeps a round patch without losing sand', () => {
  const bed = layer(2), count = bed.count
  const at = (angle, start) => ({ tool: 'palm', x: 680, y: 460, r: 90, heading: 0, angle, pressure: 1, touch: 1, gather: true, lip: true, start })
  let last = at(0, true)
  for (let i = 1; i <= 40; i++) {
    const next = at(i * tau / 80)
    applyContact(bed, next, last)
    last = next
  }
  assert.equal(bed.count, count)
  for (let k = 0; k < 16; k++) {
    // After half a turn the load lies in front of both ends.
    if (k % 8 < 4) continue
    const x = Math.round(680 + 55 * Math.cos(k * tau / 16)), y = Math.round(460 + 55 * Math.sin(k * tau / 16))
    assert.ok(depth(bed, x - 8, y - 8, x + 8, y + 8) < 0.6, 'missed at ' + k)
  }
})

test('strokes saved before the thin lip keep their rounded felt edge', () => {
  const start = strokes => {
    const bed = play(layer(2), strokes)
    // The trailing side of a contact that has only just landed and moved on.
    return across(bed, 455, 465, 300, 320)[5]
  }
  const { lip, ...saved } = blade(90).expression
  assert.ok(lip)
  const old = start({ ...blade(90), expression: saved })
  const thin = start(blade(90))
  assert.ok(old < 0.6 && thin > 1.6, `felt reaches back ${feltEdge(90)} px: ${old} ${thin}`)
})

test('a stylus scrapes to the glass between two ridges, and a ball leaves a thin film', () => {
  const groove = tip => {
    const bed = layer(2), count = bed.count
    play(bed, { tool: 'finger', tip, radius: 14, points: line, expression: {} })
    assert.equal(bed.count, count)
    return across(bed, 430, 490)
  }
  const stylus = groove('stylus'), ball = groove('ball')
  for (const rows of [stylus, ball]) {
    assert.ok(Math.max(...rows.slice(0, 16)) > 3 && Math.max(...rows.slice(-16)) > 3, 'a ridge on either side')
    assert.ok(rows[30] < 0.1)
  }
  const film = rows => [...rows.slice(19, 24), ...rows.slice(36, 41)].reduce((a, b) => a + b) / 10
  assert.ok(film(stylus) < 0.1 && film(ball) > 0.1 && film(ball) < 1.2, `${film(stylus)} ${film(ball)}`)
})

test('the tines of a rake keep their grooves through a turn', () => {
  const bed = layer(2), count = bed.count
  const points = Array.from({ length: 25 }, (_, i) => [680 + 160 * Math.cos(i * tau / 48), 300 + 160 * Math.sin(i * tau / 48)])
  play(bed, { tool: 'finger', tip: 'rake', radius: 44, points, expression: {} })
  assert.equal(bed.count, count)
  for (let k = 4; k < 21; k += 2) {
    const angle = k * tau / 48
    const ray = r => {
      const x = Math.round(680 + r * Math.cos(angle)), y = Math.round(300 + r * Math.sin(angle))
      return depth(bed, x - 2, y - 2, x + 3, y + 3)
    }
    for (const r of [124, 160, 196]) assert.ok(ray(r) < 0.9, `groove ${r} at ${k}: ${ray(r)}`)
    for (const r of [142, 178]) assert.ok(ray(r) > 2, `ridge ${r} at ${k}: ${ray(r)}`)
  }
})

test('a brush thins nothing away, draws soft streaks and does not drag the bed sideways', () => {
  const bed = layer(2), count = bed.count, before = bed.coverage.slice()
  play(bed, { tool: 'blend', radius: 60, pressure: 0.6, points: line, expression: {} })
  assert.equal(bed.count, count)
  const rows = across(bed, 408, 512)
  const flat = { coverage: before }
  const spread = list => {
    const mean = list.reduce((a, b) => a + b) / list.length
    return Math.sqrt(list.reduce((a, b) => a + (b - mean) ** 2, 0) / list.length) / mean
  }
  assert.ok(Math.min(...rows) > 0.8, 'a blade would reach the glass')
  assert.ok(spread(rows) > 1.6 * spread(across(flat, 408, 512)), 'tufts leave streaks')
  const middle = list => list.reduce((a, v, i) => a + v * i, 0) / list.reduce((a, b) => a + b)
  assert.ok(Math.abs(middle(across(bed, 380, 540)) - middle(across(flat, 380, 540))) < 1, 'no drift')
})

test('suction takes sand inside its rim only, and the jar holds all of it', () => {
  const bed = layer(2), count = bed.count
  play(bed, { tool: 'finger', action: 'lift', radius: 20, points: line })
  assert.ok(bed.lifted > 40000)
  assert.equal(bed.count + bed.lifted, count)
  assert.ok(depth(bed, 500, 450, 850, 470) < 0.02)
  for (const y of [428, 482]) assert.ok(Math.abs(depth(bed, 500, y, 850, y + 10) - 2) < 0.1, 'no ridge and no loss outside')
  bed.reset()
  assert.equal(bed.lifted, 0)
})

test('a mouth opens with its mark, and loose sand fans out below it', () => {
  for (const tool of Object.keys(sprays)) {
    const sizes = { micro: [3, 4, 6], precision: [9, 15, 24], gravel: [8, 14, 22], diffuser: [42, 80, 140] }[tool]
    const mouths = sizes.map(r => mouthRadius(tool, r))
    assert.ok(mouths.every((m, i) => !i || m > mouths[i - 1]), tool + ' opens with its mark')
    // A lump must fit through the chute. Nine loose grains in ten land
    // inside this circle, and so fan out below the other mouths.
    if (tool === 'gravel') assert.ok(mouths.every((m, i) => m >= 0.95 * sizes[i]))
    else assert.ok(mouths.every((m, i) => m <= sprays[tool] * sizes[i] * Math.sqrt(2 * Math.log(10)) * 1.2), tool)
  }
})

test('a lump falls whole under gravity, breaks on the glass and comes to rest in its mark', () => {
  const stroke = { tool: 'finger', action: 'pour', clump: true, radius: 18, points: [[300, 460], [900, 460]] }
  const { samples } = gestures([stroke])
  const landed = landings(samples), chute = clusters()
  let seen = 0
  samples.forEach((s, i) => {
    const prev = s.start ? s : samples[i - 1]
    const lump = chute.shed(s, Math.hypot(s.x - prev.x, s.y - prev.y), i + 1, landed[i])
    if (lump.length < 2) return
    seen++
    const { at, fall, x, y } = landed[i]
    const air = u => lump.map(p => inFlight(p, at - fall * (1 - u))).filter(Boolean)
    assert.equal(air(0.5).length, 1, 'one piece in the air')
    assert.ok(Math.abs(air(0.0001)[0].z - pourHeight) < 0.1)
    assert.ok(Math.abs(air(0.5)[0].z / pourHeight - 0.75) < 0.01)
    const hit = lump.map(p => inFlight(p, at))
    assert.ok(hit.every(p => p && Math.hypot(p.x - x, p.y - y) < 1e-6 && p.z === 0), 'the crumbs start where it lands')
    for (const p of lump) {
      const rest = inFlight(p, at + 1)
      assert.ok(rest.x === p.x && rest.y === p.y && !rest.z)
    }
  })
  assert.ok(seen > 5)
})

// The solid parts of a tool that touch the glass, measured in its own frame.
const machine = robot()
function print(stroke, top = 3) {
  const plan = film([stroke], { scout: false })
  const { samples } = plan.path
  const p = plan.path.pose(plan.clock.firstContact + (samples[0].t + samples.at(-1).t) / 2)
  const { arm } = machine
  arm.move(p, 0.7, 'river', { quaternion: { x: 0, y: 0, z: 0, w: 1 } }, 0)
  arm.group.updateMatrixWorld(true)
  let wide = 0, deep = 0, low = Infinity
  const part = machine.bodies.find(b => b.name === p.changer.mounted)
  const [sin, cos] = [Math.sin(p.heading), Math.cos(p.heading)]
  for (const { mesh } of part.parts) {
    let shown = true
    for (let node = mesh; node; node = node.parent) shown &&= node.visible
    if (!shown) continue
    const { position } = mesh.geometry.attributes, v = mesh.position.clone()
    const points = []
    // Every hair of the brush is one instance of a single mesh.
    for (let k = 0; k < (mesh.count ?? 1); k++) {
      const place = mesh.matrixWorld.clone(), own = place.clone().identity()
      mesh.getMatrixAt?.(k, own)
      place.multiply(own)
      for (let i = 0; i < position.count; i++)
        points.push(v.fromBufferAttribute(position, i).applyMatrix4(place).sub(arm.group.position).toArray())
    }
    const floor = Math.min(...points.map(q => q[2]))
    low = Math.min(low, floor)
    if (floor > 1.6) continue
    for (const [x, y, z] of points) {
      if (z > top) continue
      const u = x - p.x, w = -y - p.y
      wide = Math.max(wide, Math.abs(w * cos - u * sin))
      deep = Math.max(deep, Math.abs(u * cos + w * sin))
    }
  }
  return { wide, deep, low, tool: p.changer.mounted, r: p.r }
}

test('each working end is drawn on the glass and as wide as its contact', () => {
  const near = (a, b, slack, label) => assert.ok(Math.abs(a - b) <= slack, `${label}: drawn ${a}, contact ${b}`)
  for (const r of [60, 100, 136]) {
    const lip = print(blade(r))
    near(lip.wide, r, 2, 'lip')
    assert.ok(lip.deep < 8, 'a lip is thin ' + lip.deep)
    near(lip.low, 0, 0.6, 'lip height')
  }
  const { lip: _, ...soft } = blade(80).expression
  const felt = print({ ...blade(80), expression: soft })
  near(felt.wide, 80, 2, 'felt')
  near(felt.deep, feltEdge(80), 2, 'felt')
  const pad = print({ tool: 'palm', radius: 60, points: line })
  near(pad.wide, 54, 2, 'pad')
  near(pad.deep, 54, 2, 'pad')
  for (const r of [7, 24]) near(print({ tool: 'finger', radius: r, points: line, expression: {} }).wide, r, 1, 'stylus')
  for (const r of [14, 24]) near(print({ tool: 'finger', tip: 'ball', radius: r, points: line, expression: {} }, 17).wide, 1.08 * r, 1, 'ball')
  const brush = print({ tool: 'blend', radius: 60, points: line, expression: {} })
  near(brush.wide, 60, 4, 'brush')
  near(brush.deep, bristleDepth(60), 5, 'brush')
  for (const r of [6, 20, 50]) {
    const cup = print({ tool: 'finger', action: 'lift', radius: r, points: line })
    assert.equal(cup.tool, 'suction')
    assert.ok(cup.wide > 0.8 * r && cup.wide < 1.15 * r + 1.5, `suction ${r}: ${cup.wide}`)
  }
})

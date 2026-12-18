import { bladeThickness } from '../engine/blade.ts'
import { fidelity } from './fidelity.ts'
import { tones } from './tone.ts'
import { gestures } from '../tools/gesture.ts'
import { applyContact, type grains } from '../sand/grains.ts'
import { artist } from '../drawing/artist.ts'
import { curve } from '../drawing/curve.ts'
import { details, order } from './details.ts'
import { readLight, whipSilhouettes } from './ribbons.ts'
import { blur, cols, count, depthOf, even, flood, isolines, lengthOf, limbs, pieces, rows, span, tidy } from './shapeField.ts'
import { bankSpill, transfers } from './transfer.ts'
import { closeLight, findOpening, findOpenings, islandOf, layGround, openLight, skimBank, veil } from '../drawing/opening.ts'
import { traceContours } from './contours.ts'
import { height, width, type Point, type Stroke } from '../sand/sand.ts'
import type { Guidance } from './guidance.ts'
import { emphasis, type Region } from './region.ts'
import { clearTray } from './continuity.ts'
import { hasShading, shade } from './shading.ts'

export { blur, depthOf } from './shapeField.ts'

// Pour simple tapered shapes directly onto glass. Carve silhouettes out
// of a bed, and keep continuous light and shade for detailed storyboards.

// seconds is how long the scene may take to draw, tool changes included.
// The hand never moves faster to fit it. Less time means fewer marks.
// What is left for the hand once the tools have been changed.
const hands = 0.7

export type HandOptions = {
  orbit?: boolean
  fidelity?: boolean
  contrast: number
  seconds: number
  // Where the director wants the detail, and marks drawn last.
  regions?: Region[]
  marks?: Stroke[]
  // Strokes played on the tray before this scene.
  previous?: Stroke[]
  // Last fitted picture, when advancing through a storyboard.
  before?: Uint8ClampedArray
  // Start on clean glass.
  clear?: boolean
}

// Grains per pixel of glass for each tone of the drawing, clear to black.
type Bed = ReturnType<typeof grains>
const depths = [0, 0.32, 0.85, 1.75, 3.6]

export function handwork(pixels: Uint8ClampedArray, options: HandOptions, guidance: Guidance | undefined, bed: Bed) {
  return drawHand(prepareHand(pixels, options, guidance), options, bed)
}

// Compute tone and contours once for the different routes into a scene.
export function prepareHand(pixels: Uint8ClampedArray, options: HandOptions, guidance?: Guidance,
  mode: 'performance' | 'storyboard' = 'performance') {
  const { luma } = tones(pixels, cols, rows)
  const focus = guidance?.focus ?? new Float32Array(count).fill(0.5)
  const contour = guidance?.contour ?? new Float32Array(count)
  // Where the director asks the eye to go.
  const wanted = new Float32Array(count)
  for (const region of options.regions ?? []) for (let i = 0; i < count; i++)
    wanted[i] = Math.max(wanted[i], 0.6 * emphasis((i % cols + 0.5) * 2, (Math.floor(i / cols) + 0.5) * 2, region))
  // Simplify the setting and keep the drawing for the subject.
  const crisp = blur(luma, 1, 1), loose = blur(luma, 4)
  const around = blur(luma, 16)
  const prior = options.before && tones(options.before, cols, rows).luma
  // A shaded illustration has detail on both sides of the silhouette
  // threshold. A simpler image can also need the old shadows lifted.
  // Leave the special white-card entrances to the storyboard.
  const shaded = options.fidelity || mode === 'storyboard' && (options.orbit || hasShading(luma, loose) ||
    (prior && luma.some(v => v < 1) && hasShading(prior)))
  const threshold = shaded ? 0.035 : 0.09
  const changed = prior && tidy(Uint8Array.from(prior, (a, i) => Number(Math.abs(a - luma[i]) > threshold)), 6)
  if (shaded) {
    return { shaded: true as const, luma, focus, contour, wanted, crisp, loose, around, prior, changed }
  }
  // A dark shape alone on a light ground carries the picture too, even
  // where the subject map looks past it: a tree, a lamp, a distant roof.
  const attention = blur(Float32Array.from(focus, (v, i) =>
    Math.max(v, 0.75 * contour[i], Math.min(0.7, 3.2 * (around[i] - crisp[i]) - 0.2), wanted[i])), 2)
  const soft = crisp.map((v, i) => {
    const a = Math.min(1, 1.6 * attention[i])
    return a * v + (1 - a) * loose[i]
  })
  const [low, high] = split(crisp)
  // Leaves, railings and twigs crowd into one dark mass with light between.
  const field = blur(luma, 24)
  const leafy = blur(Float32Array.from(luma, (v, i) => Number(v < low || field[i] - v > 0.16)), 6)
  for (let i = 0; i < count; i++) if (leafy[i] > 0.14 && leafy[i] < 0.75) soft[i] = crisp[i]
  const tone = soft.map((v, i) => {
    const t = v + (v - around[i]) * (0.3 + 0.4 * focus[i])
    const light = t < low ? 0.32 * Math.max(0, t) / low : t < high ? 0.32 + 0.36 * (t - low) / (high - low)
      : 0.68 + 0.32 * Math.min(1, (t - high) / Math.max(0.05, 0.6 * (1 - high)))
    return 0.5 + (light - 0.5) * options.contrast / 1.1
  })
  const cuts = [0.78, 0.58, 0.36, 0.2]
  const level = Uint8Array.from(tone, t => cuts.filter(c => t < c).length)
  // The tone of the open ground. Read it beside the shapes and not through
  // them, so no halo has to be cleaned off a figure.
  const open = Float32Array.from(level, l => Number(l < 3))
  const tint = blur(Float32Array.from(tone, (t, i) => open[i] * Math.max(0, Math.min(0.8, 1.7 * (0.8 - t)))), 12)
  const cover = blur(open, 12)
  const haze = tint.map((v, i) => cover[i] > 0.04 ? v / cover[i] : 0.3)
  const film = Float32Array.from(level, (l, i) => l < 3 ? Math.max(depths[l], 0.8 * haze[i]) : depths[l])
  const lines = guidance && traceContours(guidance, luma, 1, 0.6)
  const dense = blur(Float32Array.from(level, l => depths[l]), 4, 1)
  return { shaded: false as const, luma, focus, contour, attention, leafy, level, haze, film, lines, dense, prior, changed }
}

export function drawHand(drawing: ReturnType<typeof prepareHand>, options: HandOptions, bed: Bed) {
  const { luma, focus, contour } = drawing
  const strokes: Stroke[] = []
  const sandAt = new Float32Array(count)
  function measure() {
    sandAt.fill(0)
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++)
      sandAt[(y >> 1) * cols + (x >> 1)] += bed.coverage[y * width + x] / 1024
    sandAt.set(blur(sandAt, 1, 1))
  }
  function apply(batch: Stroke[]) {
    if (!batch.length) return
    play(batch)
    strokes.push(...batch)
    measure()
  }
  const play = (batch: Stroke[]) => {
    const samples = gestures(batch).samples
    for (let i = 0; i < samples.length; i++) applyContact(bed, samples[i], samples[i - 1] ?? samples[i])
  }
  if (options.previous?.length) play(options.previous)
  measure()
  if (options.clear) apply(clearTray())
  function finish() {
    // Preserve a requested lift on a shaded picture. In a sculpted
    // silhouette the same highlight parts the sand with the fingertip.
    if (options.marks?.length) apply(options.marks.map(mark => ({
      ...mark, material: undefined, action: !drawing.shaded && mark.action === 'lift' ? undefined : mark.action,
    })))
    return { strokes }
  }
  const carried = bed.count > 0 && !options.clear
  const changed = carried ? drawing.changed : undefined
  if (changed && !changed.some(Boolean)) return finish()
  if (options.fidelity) {
    apply(fidelity(luma, bed, options.seconds, options.contrast))
    return finish()
  }
  if (drawing.shaded) {
    shade(drawing, options, carried, sandAt, apply)
    return finish()
  }
  const { attention, level, haze, film, lines, dense } = drawing
  if (!bed.count) {
    const direct = whipSilhouettes(luma.map(v => 0.5 + (v - 0.5) * options.contrast), options.seconds)
    if (direct) {
      apply(direct)
      return finish()
    }
  }
  // Use the pictures to tell an intentional hold from a missing
  // feature. Use the actual grains to decide how to make the change.
  const prior = carried ? drawing.prior : undefined
  const distanceToEdit = changed && depthOf(Uint8Array.from(changed, v => 1 - v))
  const active = (i: number) => !distanceToEdit || distanceToEdit[i] < 46
  const pools = options.seconds >= 28 ? findOpenings(luma, cols, rows) : []
  if (pools.length && pools[0].share < 0.085 && pools.reduce((sum, p) => sum + p.share, 0) < 0.12 &&
      luma.reduce((sum, t) => sum + Number(t < 0.45), 0) < count * 0.65) pools.length = 0
  const views = pools.slice(0, Math.min(8, Math.ceil(options.seconds / 8))).map(pool => ({
    pool, inside: 0, kept: 0, settled: 0, stale: 0, edited: false,
  }))
  const opening = views[0]?.pool
  const rim = new Uint8Array(count)
  if (opening) {
    // A shadow between two openings may be part of both banks.
    // Count what is already on the glass in each light separately.
    for (let i = 0; i < count; i++) {
      const x = 2 * (i % cols) + 1, y = 2 * Math.floor(i / cols) + 1
      rim[i] = 1
      for (const view of views) {
        const { pool } = view
        const dx = x - pool.x, dy = y - pool.y
        if (Math.hypot(dx, dy) > pool.reach(Math.atan2(dy, dx)) - 18) continue
        rim[i] = 0
        view.inside++
        if (!changed || changed[i]) view.edited = true
        if (sandAt[i] > 0.65) {
          if (level[i] >= 3 && (!prior || Math.abs(prior[i] - luma[i]) < 0.09)) {
            view.kept++
            if (!active(i)) view.settled++
          } else if (level[i] < 2) view.stale++
        }
        break
      }
    }
  }
  const cellOf = (x: number, y: number) =>
    Math.min(rows - 1, Math.max(0, Math.floor(y / 2))) * cols + Math.min(cols - 1, Math.max(0, Math.floor(x / 2)))
  // A graded night sky can range from charcoal to black. Count only
  // midtones between that ground and the highlights as ambiguous.
  let darkArea = 0, greyArea = 0
  for (const t of luma) {
    if (t < 0.4) darkArea++
    if (t > 0.35 && t < 0.8) greyArea++
  }
  const contrasting = darkArea > count * 0.55 && greyArea < count * 0.1
  const arcs = contrasting ? readLight(luma, opening ? rim : undefined, options.seconds, active) : undefined
  if (!opening && !carried && arcs?.marks.length) {
    const accents = details(arcs.remaining, cols, true, active)
    if (accents.marks.length < options.seconds * 3 && !arcs.remaining.some((lit, i) => lit && !accents.handled[i])) {
      const ground = veil((x, y, row) => {
        const value = luma[cellOf(x, y)]
        return 0.35 - 0.45 * (value > 0.7 ? 0.14 : value) + 0.04 * Math.sin(x / 320 + y / 280 + row / 4)
      })
      const direct = [...ground, ...arcs.marks, ...order(accents.marks)]
      if (gestures(direct).duration <= options.seconds) {
        apply(direct)
        return finish()
      }
    }
  }
  const importance = (least: number) => Float32Array.from(attention, v => (0.4 + 2.4 * v) / least)
  // Spend the hand's time where it changes the picture most. What one
  // stage leaves over goes to the next.
  let time = 0, allowance = 0
  function choose(list: Stroke[], share: number, need: (i: number) => number) {
    allowance += share * seconds
    const ranked = list.map(stroke => {
      let value = 0
      for (const [j, [x, y, w = 1]] of stroke.points.entries()) {
        const i = cellOf(x, y)
        if (!active(i)) continue
        const d = j ? span(stroke.points[j - 1] as number[], [x, y]) : stroke.radius * w
        value += d * stroke.radius * w * Math.min(1.5, Math.max(0, need(i))) * (0.6 + 3 * attention[i])
      }
      const cost = 0.3 + gestures([stroke]).samples.at(-1)!.t
      return { stroke, cost, rate: value / cost }
    }).sort((p, q) => q.rate - p.rate)
    const kept: Stroke[] = []
    for (const { stroke, cost, rate } of ranked) {
      if (rate < 80 || time + cost > allowance) continue
      time += cost
      kept.push(stroke)
    }
    return kept
  }
  // A bare tray has everything still to draw.
  const seconds = options.seconds * hands * (carried ? 1 : 1.6)
  const dark = tidy(Uint8Array.from(level, (l, i) => Number(!rim[i] && l >= 3)), 1, importance(30))
  const pinches = details(dark, cols, false, i => active(i) && sandAt[i] < 0.25)
  const leafy = drawing.leafy.slice()
  if (pinches.marks.length) {
    // Withhold the whole deposit, including its soft fringe, until the
    // edge work is over. Otherwise it would land twice.
    const near = blur(Float32Array.from(pinches.handled), 6)
    for (let i = 0; i < count; i++) {
      if (pinches.handled[i]) dark[i] = 0
      if (near[i]) leafy[i] = 0
    }
  }
  const air = depthOf(Uint8Array.from(dark, v => 1 - v))
  const room = opening ? depthOf(Uint8Array.from(rim, (v, i) => Number(!v && !dark[i]))) : air
  const area = dark.reduce((sum, m) => sum + m, 0) / count
  function soften(local = false) {
    // Interlocking shapes need a bed again. Work over the changed
    // features first, before the blade makes the new edges.
    const mixing = blur(Float32Array.from(sandAt, (v, i) =>
      Number(active(i) && !rim[i] && Math.abs(v - film[i]) > 0.72)), 28, 1)
    // A narrow, very dark line beside a new shadow may carry many
    // grains. Only mix across it if the surrounding area is also filled.
    const supply = blur(local ? sandAt.map(v => Math.min(2, v)) : sandAt, 24, 1)
    const fill = local && changed && blur(Float32Array.from(sandAt, (v, i) =>
      Number(changed[i] && dark[i] && v < 0.4)), 24, 1)
    const patch = tidy(Uint8Array.from(mixing, (m, i) =>
      Number(!rim[i] && active(i) && supply[i] > (local ? 0.55 : 0.4) && m > 0.31 && (!fill || fill[i] > 0.12))), 400)
    if (!patch.some(Boolean)) return
    const loose = hatch(patch, 44, 60, 40, 40, 700)
    apply(loose.slice(0, 6).map(line =>
      artist('smudge', curve(line), 94, { pressure: 0.78, speed: 1.35 })))
  }
  // 1. Carry the old picture forward. A newly opened pool can take
  // the previous subject with it, but only when no feature inside the
  // pool is meant to stay. Roll local changes into nearby shadows.
  let swept = false
  if (opening) {
    let outside = 0, covered = 0, closing = 0
    for (let i = 0; i < count; i++) {
      if (!rim[i]) continue
      outside++
      if (sandAt[i] > 0.35) covered++
      else if (prior && prior[i] > 0.65 && luma[i] < 0.4) closing++
    }
    const shrink = closing > 0.045 * count
    const turns = views.map(view => ({ ...view, keep: islandOf(view.pool, dark, cols) }))
      .filter(({ inside, kept, settled, stale, keep, edited }) => {
        if (!carried) return true
        if (!edited && !(shrink && views.length === 1)) return false
        if (!keep && kept >= 0.005 * inside) return false
        // A shared figure well outside the edit still has a soft edge
        // and small marks. A full turn could shave those off.
        if (!shrink && settled > Math.max(0.005 * inside, 0.2 * kept)) return false
        return stale > 0.012 * inside || shrink || covered < 0.3 * outside
      })
    if (turns.length || shrink) {
      const sample = (field: Float32Array) => (x: number, y: number) => field[cellOf(x, y)]
      const shade = sample(luma)
      const old = shrink && prior && views.length === 1 && findOpening(prior, cols, rows)
      if (old) apply([closeLight(old, opening)])
      // A wide brush may have filled the whole shadow in one visit.
      // Only top it up if patches of bare glass still show through.
      const supply = carried && (shrink || covered < 0.45 * outside) ? blur(sandAt, 20, 1) : undefined
      let missing = 0
      if (supply) for (let i = 0; i < count; i++)
        if (rim[i] && active(i) && luma[i] < 0.48 && supply[i] < 0.36) missing++
      const frame = !carried || missing > 0.025 * outside
      const keep = turns.find(turn => turn.pool === opening)?.keep
      const ground = frame ? layGround(opening, shade, keep, supply && sample(supply)) : []
      if (prior && turns.some(view => view.keep)) soften()
      const cuts = turns.map(({ pool, keep }) => openLight(pool, keep))
      if (frame && views.length === 1) cuts.push(...skimBank(opening, shade))
      apply([...ground, ...cuts])
      swept = true
    }
  }
  if (carried && !swept) {
    // Banking only the outer part of a changing figure can leave its
    // old eyes inside the new shadow. Fill those cuts before moving
    // the surplus. A disappearing figure can go straight to the bank.
    if (opening && changed?.some((v, i) => v && dark[i])) soften(true)
    let clear = air
    let held: Float32Array | undefined
    if (changed && opening) {
      // The realised silhouette may stand a few grains proud of the
      // source. Leave the existing fringe intact outside this edit.
      const clearance = depthOf(Uint8Array.from(sandAt, (v, i) => Number(rim[i] || v < 0.24 || active(i))))
      held = depthOf(Uint8Array.from(sandAt, (v, i) =>
        Number(rim[i] || v < 0.24 || active(i) && (changed[i] || !dark[i]))))
      clear = air.map((d, i) => Math.max(0, Math.min(d, clearance[i] - 6)))
      for (let i = 0; i < count; i++) room[i] = Math.min(room[i], clear[i])
    }
    const moved = transfers({ sand: sandAt, film, rim, cols, active, changed, pools: views.map(view => view.pool), clear, held })
    apply(moved)
    if (prior && !moved.length && !opening) soften()
  }
  // A broad ground can be opened in the light areas. On an isolated
  // silhouette keep the sand within the reach of the blade instead.
  const ground = Float32Array.from(haze, (v, i) => {
    if (!active(i) || pinches.handled[i]) return 0
    if (area < 0.17 || carried) return v
    const d = air[i]
    const dose = d ? Math.max(0, 1.08 - 0.036 * d) : level[i] === 4 ? 1.88 : 1.36
    return Math.max(dose, v)
  })
  const undercoat = blur(ground, 8, 1)
  if (!opening) apply(throws(undercoat, sandAt))
  time = gestures(strokes).samples.at(-1)?.t ?? 0
  allowance = Math.min(time, 0.25 * seconds)
  // 2. Lay a bed wherever something dark will stand, well past its outline,
  // so nothing can be recognised in it yet. A second handful goes over the
  // deepest shadows.
  const loosely = (test: (i: number) => boolean, radius: number) =>
    Uint8Array.from(blur(Float32Array.from(level, (_, i) => Number(!rim[i] && !pinches.handled[i] && test(i))), radius), v => Number(v > 0.5))
  const beds = [
    { mask: loosely(i => level[i] >= 3 || leafy[i] > 0.2, 2), depth: 1.85, margin: 17, least: 45, share: 0.18 },
    { mask: loosely(i => level[i] >= 4, 3), depth: 2.8, margin: 8, least: 90, share: 0.08 },
  ]
  for (const { mask, depth, margin, least, share } of beds) {
    // Judge a shape by the sand inside it and not by the edge a finger has
    // run along, nor by thin spots, which are part of the look.
    const inside = blur(Float32Array.from(mask, (m, i) => m * sandAt[i]), 5), part = blur(Float32Array.from(mask), 5)
    const short = (i: number) => inside[i] < 0.5 * depth * part[i]
    // Read whole shapes. One that was only grazed is left standing, but a
    // figure that has changed is laid and carved afresh.
    const missing = blur(Float32Array.from(mask, (m, i) => Number(m && active(i) && short(i))), 8), whole = blur(Float32Array.from(mask), 8)
    const todo = tidy(Uint8Array.from(mask, (m, i) => Number(m && missing[i] > (attention[i] > 0.4 ? 0.25 : 0.5) * whole[i])), 1, importance(least))
    if (!todo.some(Boolean)) continue
    // What already stands in the picture keeps its detail.
    const done = depthOf(Uint8Array.from(mask, (m, i) => Number(!(carried && m && !todo[i]))))
    const near = depthOf(Uint8Array.from(todo, v => 1 - v))
    const patch = Uint8Array.from(blur(Float32Array.from(near, (d, i) => Number(!rim[i] && d < margin && done[i] > 4)), 7), v => Number(v > 0.45))
    apply(order(choose(hatch(patch, 24, 23, 0, 32, 1400).map((points): Stroke => {
      const need = points.map(([x, y]) => Math.max(0, depth - sandAt[cellOf(x, y)]))
      return { action: 'pour', grip: 'throw', tool: 'finger', radius: 48, speed: 1.9, points,
        pressure: Math.max(0.1, Math.min(1, need.reduce((sum, v) => sum + v, 0) / points.length / 6.2)) }
    }), share, i => depth - sandAt[i])))
  }
  // 3. Bank each loose layer against the nearest silhouette. Cut the
  // remaining lights with a fingertip once the broad passes are done.
  const over = () => {
    const spill = blur(sandAt, 2, 1)
    return (i: number) => spill[i] - film[i]
  }
  // Work from the loose bed into the silhouette. With the blade tilted,
  // the excess travels along the front face to the trailing corner.
  const lights = Uint8Array.from(level, (l, i) => Number(l < 2 && !rim[i]))
  if (opening) {
    // The pool itself is finished, including its dark edge. Independent
    // lights in the bank (stars, foam, reflections) still need carving.
    const sky = Uint8Array.from(luma, v => Number(v > 0.8))
    for (let i = 0; i < count; i++) if (rim[i] && sky[i]) lights[i] = 1
  }
  if (arcs?.marks.length) {
    apply(arcs.marks)
    for (let i = 0; i < count; i++) if (arcs.handled[i]) lights[i] = 0
  }
  const cutsInBed = details(lights, cols, true, active)
  for (let i = 0; i < count; i++) if (cutsInBed.handled[i]) lights[i] = 0
  const distance = depthOf(lights)
  const broad = flood(lights, i => distance[i] >= 25)
  const pockets = Uint8Array.from(lights, (v, i) => Number(cutsInBed.handled[i] || v && !broad[i]))
  const gap = blur(air, 2, 1)
  const at = (x: number, y: number) => cellOf(x * 2 + 1, y * 2 + 1)
  for (const [offset, share] of [[39, 0.16], [17, 0.16], [8, 0.1]]) {
    const extra = over()
    const field = blur(Float32Array.from(level, (l, i) =>
      l < 3 && !rim[i] && !pockets[i] && active(i) ? Math.max(0, extra(i)) : 0), Math.round(offset * 0.65), 1)
    const banks: Stroke[] = []
    for (const ring of isolines(gap, offset)) {
      if (ring.points.length < 4 * offset) continue
      const enough = ([x, y]: [number, number]) => field[at(x, y)] > (offset > 15 ? 0.08 : 0.18)
        && room[at(x, y)] > offset * 0.4
      const complete = ring.closed && ring.points.filter(enough).length > 0.23 * ring.points.length
        && (!prior || ring.points.every(([x, y]) => active(at(x, y))))
        && (!opening || ring.points.every(([x, y]) => room[at(x, y)] > 2))
      const cuts = complete ? [ring.points] : pieces(ring.points, enough)
      for (const cut of cuts) {
        if (lengthOf(cut) < 2 * offset) continue
        const line = even({ points: cut, closed: complete }, 18).points
        if (line.length < 4) continue
        let side = 0
        for (let j = 1; j < line.length; j++) {
          const [x, y] = line[j], [a, b] = line[j - 1]
          side += air[at(x + (y - b), y - (x - a))] - air[at(x - (y - b), y + (x - a))]
        }
        if (side < 0) line.reverse()
        // Run on over the opening so the last grains can leave the
        // blade onto the bank. Lifting at the seam leaves a dark hook.
        if (complete) {
          let n = 0
          for (let i = 0; i < line.length; i++)
            if (field[at(...line[i])] < field[at(...line[n])]) n = i
          line.push(...line.splice(0, n))
          line.push(...line.slice(0, Math.ceil(offset * 1.4)))
        }
        const skew = 0.83
        const size = 2 * offset / (bladeThickness + (1 - bladeThickness) * Math.cos(skew))
        const pressure = line.map(([x, y]) => {
          const i = at(x, y)
          const ratio = field[i] / (field[i] + film[i] + 0.001)
          return level[i] === 0 ? 1 : Math.min(0.54, 0.6 * ratio ** 1.4)
        })
        // Fit the tip to the actual bend rather than assuming a straight bank.
        const path: Point[] = line.map(([x, y], j) => {
          const [a, b] = line[Math.max(0, j - 1)], [c, d] = line[Math.min(line.length - 1, j + 1)]
          const angle = Math.atan2(d - b, c - a) + Math.PI / 2 + skew
          const dx = Math.cos(angle) * (1 - bladeThickness), dy = Math.sin(angle) * (1 - bladeThickness)
          let lo = 0, hi = size * 0.7
          for (let m = 0; m < 7; m++) {
            const r = (lo + hi) / 2
            let distance = Infinity
            for (let step = -3; step <= 3; step++) {
              const t = step * r / 3
              distance = Math.min(distance, room[at(x + t * dx, y + t * dy)])
            }
            if (distance > r * bladeThickness - 0.3) lo = r
            else hi = r
          }
          return [2 * x + 1, 2 * y + 1, 2 * lo / size]
        })
        banks.push(artist('gather', path, size, { lip: false, pressure, skew, speed: 1.6 }))
      }
    }
    apply(choose(banks, share, i => field[i]))
  }
  const crumbs = bankSpill(sandAt, distance, cols, i => !!broad[i] && !level[i] && active(i))
  apply(choose(crumbs, 0.04, () => 1))
  // Follow the centre of narrow negative shapes. Trace what the
  // illustration asks for, not the outline of each residual pile.
  const extra = over()
  const debris = Float32Array.from(sandAt, (v, i) =>
    broad[i] && !level[i] && distance[i] > 3 && active(i) ? Math.min(3, v) : 0)
  const near = blur(debris, 8, 1), wide = blur(debris, 20, 1)
  const paths = cutsInBed.marks
  for (const limb of limbs(lights, distance, 38)) {
    const { points, radii } = even(limb)
    let path: Point[] = [], radius = 0
    const end = () => {
      const mid = path[Math.floor(path.length / 2)]
      const enclosed = pockets[cellOf(mid[0], mid[1])]
      // Enter a crease at its wide end and turn the fingertip into the
      // narrow seam. Pulling out leaves a hoop in the open part.
      if (!enclosed && path[0][2]! < path.at(-1)![2]!) path.reverse()
      const tapers = path.at(-1)![2]! < Math.min(30, 0.77 * radius)
      if (radius > 3 && (enclosed || tapers || radius < 22) &&
          (path.length >= 3 || enclosed && radius > 5)) {
        for (const p of path) p[2] = p[2]! / radius
        paths.push(artist('carve', path, radius, {
          pressure: enclosed ? 1 : [0.42, 0.98, 1, 1, 1], speed: 1.55,
        }))
      }
      path = []
      radius = 0
    }
    for (const [j, [x, y]] of points.entries()) {
      const i = at(x, y)
      const need = distance[i] < 6 ? extra(i) : distance[i] < 14 ? near[i] : wide[i]
      if (!active(i) || !pockets[i] && (distance[i] > 36 || need < 0.052 || level[i] > 0)) {
        if (path.length) end()
        continue
      }
      const r = 2 * Math.max(0.5, Math.min(distance[i] + 0.5, radii![j]))
      path.push([2 * x + 1, 2 * y + 1, r])
      radius = Math.max(radius, r)
    }
    if (path.length) end()
  }
  apply(order(choose(paths, 0.08, i => rim[i] ? sandAt[i] : Math.max(extra(i), near[i], wide[i]))))
  // 4. With the finger still down, cut the lights into the dark shapes.
  const runs = (list: Stroke[], test: (i: number) => boolean) => list.flatMap(({ points }) => {
    const out: Stroke[] = []
    let run: Point[] = []
    const close = () => {
      const ring = even({ points: run.map(([x, y]) => [x, y]), closed: false })
      if (lengthOf(ring.points) > 26) out.push({ tool: 'finger', radius: 3,
        points: ring.points.map(([x, y], i, all) => [x, y, i && i < all.length - 1 ? 1 : 0.6]) })
      run = []
    }
    for (const p of points) {
      if (test(cellOf(p[0], p[1]))) run.push(p)
      else if (run.length) close()
    }
    if (run.length) close()
    return out
  })
  if (lines) apply(order(choose(runs(lines.light, i => active(i) && !rim[i] && dense[i] > 1.6 && contour[i] > 0.2)
    .map(line => artist('carve', line.points, 3.4, { speed: 1.4, pressure: 1 })), 0.1, i => 4 * contour[i] * (0.3 + focus[i]))))
  // 5. Pinch in small isolated details and the few dark lines too
  // thin to leave standing.
  apply(order(choose(pinches.marks, 0.06, i => depths[level[i]] - sandAt[i])))
  if (lines) {
    const ink = runs(lines.dark, i => active(i) && !rim[i] && sandAt[i] < 0.8 && level[i] >= 2 && contour[i] > 0.3 && focus[i] > 0.35)
    apply(order(choose(ink.map(line => ({ ...line, action: 'pour', grip: 'stream', pressure: 0.75, speed: 1.4 })),
      0.06, i => 4 * contour[i] * focus[i])))
  }
  return finish()
}

// Cover each patch back and forth without lifting.
function hatch(mask: Uint8Array, radius: number, gap: number, least: number, bridge = 30, reach = Infinity): Point[][] {
  const out: Point[][] = []
  const todo = tidy(mask, 1)
  for (let s = 0; s < count; s++) {
    if (!todo[s]) continue
    const patch = flood(todo, i => i === s)
    let left = cols, top = rows, right = 0, bottom = 0
    for (let i = 0; i < count; i++) if (patch[i]) {
      todo[i] = 0
      const x = i % cols, y = Math.floor(i / cols)
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    const tall = bottom - top > right - left
    const across = tall ? right - left : bottom - top, along = tall ? [top, bottom] : [left, right]
    const passes = Math.max(1, Math.ceil((across - gap / 2) / gap))
    // Carry on from the row before where the two overlap. Where the patch
    // forks, lift and lay the other branch on its own.
    type Branch = { points: Point[]; from: number; to: number; row: number; spent: number }
    const branches: Branch[] = []
    for (let p = 0; p < passes; p++) {
      const line = (tall ? left : top) + across * (p + 0.5) / passes
      const runs: [number, number][] = []
      for (let a = along[0]; a <= along[1]; a++) {
        let hit = false
        for (let b = -8; b <= 8 && !hit; b += 4) {
          const c = Math.max(0, Math.min((tall ? cols : rows) - 1, Math.round(line + b)))
          hit = !!patch[tall ? a * cols + c : c * cols + a]
        }
        if (!hit) continue
        const run = runs.at(-1)
        if (run && a - run[1] <= bridge) run[1] = a
        else runs.push([a, a])
      }
      for (const [from, to] of runs) {
        const inset = Math.min(radius * 0.6, (to - from) / 2)
        const ends = [from + inset, (from + to) / 2, to - inset]
        let branch = branches.findLast(b => b.row === p - 1 && b.from <= to && b.to >= from)
        // One handful only goes so far.
        if (!branch || branch.spent > reach) branches.push(branch = { points: [], from, to, row: p, spent: 0 })
        const last = branch.points.at(-1)?.[tall ? 1 : 0] ?? 0
        if (branch.points.length && Math.abs(last / 2 - ends[2]) < Math.abs(last / 2 - ends[0])) ends.reverse()
        Object.assign(branch, { from, to, row: p, spent: branch.spent + to - from })
        for (const a of ends) branch.points.push(tall ? [2 * line, 2 * a] : [2 * a, 2 * line])
      }
    }
    // A finger tidies a small patch better than the side of a hand.
    if (Math.max(across, along[1] - along[0]) < least) continue
    out.push(...branches.map(b => b.points))
  }
  return out
}

// Long throws across the tray. The pressure along each one follows the
// tone below it, and a throw ends where the picture stays clear.
function throws(haze: Float32Array, sandAt: Float32Array): Stroke[] {
  const out: Stroke[] = []
  const radius = 116, gap = 96, step = 34
  // The arm swings from the shoulder, so every row shares one shallow arc.
  const arc = (x: number) => 32 * Math.sin(Math.PI * x / width) - 16
  for (let row = 0, y = gap / 3; y < height + gap / 2; y += gap, row++) {
    const samples: number[] = []
    for (let x = step / 2; x < width; x += step) {
      let need = 0
      for (const b of [-20, -10, 0, 10, 20])
        need += Math.max(0, haze[Math.max(0, Math.min(rows - 1, Math.round((y + arc(x)) / 2 + b))) * cols + (x >> 1)]
          - sandAt[Math.max(0, Math.min(rows - 1, Math.round((y + arc(x)) / 2 + b))) * cols + (x >> 1)])
      samples.push(need / 5)
    }
    for (let from = 0; from < samples.length; from++) {
      if (samples[from] < 0.12) continue
      let to = from
      // Carry on over a small clear gap with the hand nearly closed.
      while (to < samples.length && (samples[to] >= 0.12 || samples[to + 1] >= 0.12)) to++
      if (to - from > 2) {
        const points: Point[] = []
        for (let j = from; j < to; j++) points.push([j * step + step / 2, y + arc(j * step)])
        if (from === 0) points[0][0] = 0
        if (to === samples.length) points.at(-1)![0] = width
        const pressure = samples.slice(from, to).map(s => Math.min(1, s * gap / (radius * 4.2)))
        if (row % 2) {
          points.reverse()
          pressure.reverse()
        }
        out.push(artist('dust', points, radius, { pressure, speed: 1.9 }))
      }
      from = to
    }
  }
  return out
}

// Two thresholds that best separate the picture into dark, middle and light.
export function split(luma: Float32Array): [number, number] {
  const bins = 64, h = new Float64Array(bins)
  for (const l of luma) h[Math.min(bins - 1, Math.floor(l * bins))]++
  const n = new Float64Array(bins + 1), m = new Float64Array(bins + 1)
  for (let i = 0; i < bins; i++) {
    n[i + 1] = n[i] + h[i]
    m[i + 1] = m[i] + h[i] * (i + 0.5)
  }
  const part = (a: number, b: number) => n[b] > n[a] ? (m[b] - m[a]) ** 2 / (n[b] - n[a]) : 0
  let best = -1, low = 0, high = 0
  for (let a = 2; a < bins - 3; a++) for (let b = a + 3; b < bins - 1; b++) {
    const score = part(0, a) + part(a, b) + part(b, bins)
    if (score > best) {
      best = score
      low = a / bins
      high = b / bins
    }
  }
  return [low, high]
}

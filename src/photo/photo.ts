import type { PhotoPalette, Region } from '../ai/contract.ts'
import { emphasis } from '../ai/direction.ts'
import { chooseAccent } from './accent.ts'
import { traceContours } from './contours.ts'
import { tones } from './tone.ts'
import { toolFor } from '../tools/changer.ts'
import { gestures } from '../tools/gesture.ts'
import { artist } from '../drawing/artist.ts'
import { applyContact, grains, bareSeed } from '../sand/grains.ts'
import { layerOrder, mineral, pigment } from '../sand/mineral.ts'
import { findOpening, openLight, photoGround } from '../drawing/opening.ts'
import { revealZones } from './reveal.ts'
import { height, width, randomSource, type Stroke, type Point } from '../sand/sand.ts'
import type { Material } from '../tools/film.ts'

export const cols = width / 4,
  rows = height / 4
export const aiCols = width / 2,
  aiRows = height / 2
export type Guidance = { focus: Float32Array; contour: Float32Array }

export type PhotoOptions = {
  previous?: Stroke[]
  marks?: Stroke[]
  palette?: PhotoPalette
  regions?: Region[]
  detail: number
  contrast: number
  texture: number
  relief: number
  passes: number
  material: Material
  // Hold the subject's key detail back for a reveal. On unless set false.
  reveal?: boolean
}
const clamp = (v: number) => Math.max(0, Math.min(1, v))

// The AI maps are registered to the fitted image at two glass pixels per
// sample. Classic works on a four-pixel grid.
export function interpret(pixels: Uint8ClampedArray, options: PhotoOptions, guidance?: Guidance, tray?: ReturnType<typeof grains>) {
  const shift = guidance ? 1 : 2
  const scale = 1 << shift
  const cols = width >> shift,
    rows = height >> shift
  const count = cols * rows
  if (pixels.length !== count * 4) throw Error('Invalid image size')
  if (guidance && (guidance.focus.length !== count || guidance.contour.length !== count))
    throw Error('AI maps do not match the fitted image')
  // Luma, with colour that stands apart from the background turned into tone.
  const { luma } = tones(pixels, cols, rows)
  const matchPaths = options.palette === 'duo' || options.palette === 'natural' || options.palette === 'full'
  const accent = options.palette === 'auto'
    ? chooseAccent(pixels, cols, options.regions ?? [], options.material) : undefined
  const extinction = mineral[matchPaths ? 'river' : options.material].extinction[1]
  const corrections = layerOrder.map(kind => mineral[kind].extinction[1] / extinction - 1)
  const palette = options.palette === 'full' ? sandsFor(pixels, luma) : []
  const pinned = matchPaths && options.regions?.some(region => region.material)
  // Keep each continuous path on one supply. Match its optical dose to
  // the planner's reference sand before measuring the actual deposits.
  function colour(stroke: Stroke) {
    if (stroke.action !== 'pour') return
    const kind = matchPaths ? mixedSand(stroke) : stroke.material
    if (!kind) return
    stroke.material = kind
    stroke.pressure = clamp((stroke.pressure ?? 1) * extinction / mineral[kind].extinction[1])
  }
  function mixedSand(stroke: Stroke) {
    let tone = 0,
      cx = 0,
      cy = 0
    const rgb = [0, 0, 0]
    for (const [x, y] of stroke.points) {
      const u = Math.min(cols - 1, Math.max(0, x >> shift))
      const v = Math.min(rows - 1, Math.max(0, y >> shift))
      const index = v * cols + u
      tone += luma[index]
      cx += x / stroke.points.length
      cy += y / stroke.points.length
      if (options.palette === 'full')
        for (let c = 0; c < 3; c++) rgb[c] += pixels[4 * index + c] / stroke.points.length
    }
    tone /= stroke.points.length
    let kind: Material = options.palette === 'duo' ? (tone < 0.46 ? 'basalt' : 'quartz')
      : tone < 0.3 ? 'basalt' : tone < 0.64 ? 'river' : 'quartz'
    if (options.palette === 'full') kind = nearest(rgb, palette)
    // A director's pinned sand wins where its region is the strongest.
    if (pinned) {
      let strongest = 0.2,
        choice: Material | null | undefined
      for (const region of options.regions!) {
        const weight = emphasis(cx, cy, region)
        if (weight > strongest) {
          strongest = weight
          choice = region.material
        }
      }
      if (choice) kind = choice
    }
    return kind
  }
  const edges = new Float32Array(luma.length)
  // Edge normals steer the tip along boundaries. Use a wider baseline than
  // the final nozzle so the directions survive grain-scale texture.
  const normalX = new Float32Array(count)
  const normalY = new Float32Array(count)
  const target = luma.map((v, i) => {
    const x = i % cols,
      y = Math.floor(i / cols)
    const neighbours =
      (luma[x ? i - 1 : i] +
        luma[x < cols - 1 ? i + 1 : i] +
        luma[y ? i - cols : i] +
        luma[y < rows - 1 ? i + cols : i]) /
      4
    edges[i] = Math.abs(v - neighbours)
    if (guidance) {
      const { focus, contour } = guidance
      const left = i - Math.min(x, 2),
        right = i + Math.min(cols - 1 - x, 2)
      const up = i - cols * Math.min(y, 2),
        down = i + cols * Math.min(rows - 1 - y, 2)
      const dx = luma[right] - luma[left],
        dy = luma[down] - luma[up]
      const length = Math.hypot(dx, dy) + 0.04
      normalX[i] = dx / length
      normalY[i] = dy / length
      const surround = (luma[left] + luma[right] + luma[up] + luma[down]) / 4
      // Protect highlights and simplify background noise. A predicted
      // contour can survive even if adjacent colours have equal luminance.
      const edge = contour[i]
      const sharp = (v - surround) * (0.22 + 0.6 * focus[i] + 1.45 * edge)
      const ink = edge * Math.max(0, 0.14 - length * 0.28) * (1 - v)
      const smooth = 0.55 * (1 - edge) * (1 - focus[i])
      const tone = v + smooth * (neighbours - v) + options.texture * (sharp - ink)
      const light = v === 1 ? 1 : clamp(0.5 + (tone - 0.45) * options.contrast * 1.05)
      // Leave more glass exposed in the lights. Midtones still retain
      // their gradient while brighter regions stop collecting stray sand.
      return -Math.log(0.025 + 0.975 * light * light * (3 - 2 * light)) / extinction
    }
    // Keep pure highlights clear even at low contrast.
    if (v === 1) return 0
    const light = clamp(0.5 + (v - 0.5) * options.contrast + (v - neighbours) * options.texture) ** 1.35
    return -Math.log(0.025 + 0.975 * light) / extinction
  })
  const bed = tray ?? grains(width, height, bareSeed())
  const strokes: Stroke[] = []
  // Artist plans supply regions even when the director leaves placement
  // to the local subject map. Keep manual conversions in whole passes.
  const directed = guidance && options.regions !== undefined && options.passes > 0
  const measured = new Float32Array(target.length)
  const errors: number[] = []
  function measure(record: boolean) {
    measured.fill(0)
    const channels = bed.layers.flatMap((data, n) => [{ data, correction: corrections[n] }])
    for (let y = 0; y < height; y++) {
      const row = (y >> shift) * cols
      for (let x = 0; x < width; x++) {
        const i = y * width + x
        // Coverage includes the Look sand as well as every fixed layer.
        // Only the difference in extinction needs correcting for each layer.
        let mass = bed.coverage[i]
        for (const channel of channels) mass += channel.data[i] * channel.correction
        measured[row + (x >> shift)] += mass / (256 * scale * scale)
      }
    }
    if (!record) return
    let error = 0
    for (let i = 0; i < target.length; i++)
      error += Math.abs(Math.exp(-extinction * measured[i]) - Math.exp(-extinction * target[i]))
    errors.push(error / target.length)
  }
  function simulate(batch: Stroke[]) {
    const samples = gestures(batch).samples
    for (let i = 0; i < samples.length; i++) applyContact(bed, samples[i], samples[i - 1] ?? samples[i])
  }
  // Reconstruct the same tray and random sequence as playback. Only the
  // newly planned gestures go back to the editor, never the prefix.
  if (options.previous?.length || tray) {
    if (options.previous?.length) simulate(options.previous)
    measure(false)
  }
  function apply(batch: Stroke[], record = true) {
    simulate(batch)
    strokes.push(...batch)
    measure(record)
  }
  // Late regions are held back until the rest of the picture is done, so
  // their colour or feature arrives last instead of in every pass. Without
  // a director's plan, the setting goes down before the subject and the
  // subject's key detail lands last, for a reveal.
  const late = directed ? lateZone(options.regions!, cols, rows, scale) : undefined
  const found = revealZones(luma, edges, cols, rows, guidance?.focus, guidance?.contour)
  const zones = late ? { mask: late.mask, shares: [1 - late.share, late.share] }
    : options.regions === undefined && options.passes > 0 && options.reveal !== false ? found : undefined
  // Samples within a coarse pour of each zone, one bit per zone.
  const margins = zones && reach(zones.mask, Math.ceil(40 / scale), cols, rows)
  // Strokes per pass, before and with detail. Every pass runs: the 16 px
  // pours and the 4 px pass are what keep outlines crisp and the light
  // clean, so a shorter film comes from fewer Refinements or less Detail.
  const budget = (pass: number) => {
    const extra = guidance ? [400, 520, 610, 830, 480][pass] : pass === 3 ? 880 : 400
    return Math.round(120 + options.detail * extra)
  }
  // Leave room for the banks pushed out by the next tool. A single
  // pass still needs its full dose. With refinements, approach the
  // requested depth from below as the nozzle narrows.
  const dose = [0.6, 0.67, 0.86, 0.95, 1]
  const refinements = Array.from({ length: options.passes }, (_, i) => i + 1)
  // Walk neighbouring patches of similar required flow. Keep following
  // the same heading until a contour turns or the correction changes sign.
  function layer(pass: number, limit = budget(pass), before?: Float32Array, zone?: number) {
    const step = Math.max(1, (32 / scale) >> pass)
    const w = Math.ceil(cols / step),
      h = Math.ceil(rows / step)
    const need = new Float32Array(w * h),
      priority = new Float32Array(w * h)
    // Make the accent part of the first pour. Later passes shape its
    // shadows and edges in the Look sand without repeated bowl changes.
    const tint = pass === 0 && accent && (zone === undefined || zone === Number(accent.region.order === 'late'))
      ? { ...accent, cells: new Uint8Array(w * h) } : undefined
    const size = step * scale
    const fine = size === 2
    const opening = directed && pass === 0
    let start: Point | undefined,
      bestInterest = 0
    for (let i = 0; i < need.length; i++) {
      const x = (i % w) * step,
        y = Math.floor(i / w) * step
      let spill = false
      if (zones && zone !== undefined) {
        const centre = Math.min(rows - 1, y + (step >> 1)) * cols + Math.min(cols - 1, x + (step >> 1))
        if (zones.mask[centre] !== zone) {
          // Refinements may move what this zone's pours spilled next door.
          if (!pass || !((margins![centre] >> zone) & 1)) continue
          spill = true
        }
      }
      let want = 0,
        have = 0,
        previous = 0,
        n = 0,
        coloured = 0,
        edge = 0,
        contour = 0,
        focus = 0
      for (let v = y; v < Math.min(y + step, rows); v++)
        for (let u = x; u < Math.min(x + step, cols); u++) {
          const k = v * cols + u
          if (tint?.contains(k)) coloured++
          want += target[k]
          have += measured[k]
          if (before) previous += before[k]
          edge += edges[k]
          if (guidance) {
            contour = Math.max(contour, guidance.contour[k])
            focus += guidance.focus[k]
          }
          n++
        }
      // Between diffuser runs, only carve glass that just received sand.
      if (before && (have <= want || have <= previous)) continue
      want /= n
      have /= n
      focus /= n
      // Keep a sweep from carrying colour outside the feature, even if
      // the surrounding glass calls for exactly the same depth.
      if (tint && coloured > n / 2) tint.cells[i] = 1
      // A last micro pass is reserved for the network's contours and
      // fine structure within the subject, never individual grain noise.
      if (fine && contour + focus * Math.min(0.5, edge * 4) < 0.18) continue
      const diff = want - have
      if (spill && diff >= 0) continue
      const change = Math.abs(Math.exp(-extinction * want) - Math.exp(-extinction * have))
      if (change < (pass === 0 ? 0.02 : 0.045 + (0.1 - options.detail * 0.09) / step) || Math.abs(diff) < 0.045)
        continue
      priority[i] = change * (1 + (8 * edge) / n) * (want < 0.1 ? 1.7 : 1)
      priority[i] *= 1 + (1.6 * focus + 3.4 * contour) * Math.min(1, 8 / size)
      const cx = (x + step / 2) * scale,
        cy = (y + step / 2) * scale
      let interest = focus + contour
      for (const region of options.regions ?? []) {
        const weight = emphasis(cx, cy, region)
        priority[i] *= 1 + 2 * weight
        interest += weight * (region.order === 'early' ? 3 : region.order === 'late' ? -3 : 1)
      }
      if (opening && interest > bestInterest) {
        bestInterest = interest
        start = [cx, cy]
      }
      need[i] = diff > 0 ? diff : diff / have
    }
    // Keep the opening feature reachable as a separate set of strokes,
    // even when its tones connect to a sweep across the entire background.
    const feature =
      start &&
      Uint8Array.from(need, (_, i) => {
        const dx = ((i % w) + 0.5) * size - start[0]
        const dy = (Math.floor(i / w) + 0.5) * size - start[1]
        return Number(dx * dx + dy * dy < (5 * size) ** 2)
      })
    const random = randomSource(5172 + step)
    const paths: { stroke: Stroke; rank: number }[] = []
    for (let i = 0; i < need.length; i++) {
      if (!need[i]) continue
      const points: Point[] = []
      const lift = need[i] < 0
      let at = i,
        dx = pass % 2 ? 0 : 1,
        dy = 1 - dx,
        total = 0,
        rank = 0
      while (at >= 0) {
        const x = at % w,
          y = Math.floor(at / w)
        points.push([
          Math.min(width - 2, x * size + size * (fine ? 0.5 : 0.42 + 0.16 * random())),
          Math.min(height - 2, y * size + size * (fine ? 0.5 : 0.42 + 0.16 * random())),
        ])
        const centre =
          Math.min(rows - 1, y * step + (step >> 1)) * cols + Math.min(cols - 1, x * step + (step >> 1))
        const value = need[at]
        total += Math.abs(value)
        rank += priority[at]
        need[at] = 0
        // Break at roughly one tray width even on a single connected tone.
        if (opening && points.length >= w) break
        let best = Infinity,
          next = -1
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            if (x + a < 0 || x + a >= w || y + b < 0 || y + b >= h) continue
            const k = at + a + b * w
            if (feature && feature[k] !== feature[at]) continue
            if (tint && tint.cells[k] !== tint.cells[at]) continue
            const ratio = need[k] / value
            if (!(ratio > 0.52 && ratio < 1.9)) continue
            const cost = Math.abs(1 - ratio) + 0.27 * ((dx - a) ** 2 + (dy - b) ** 2) + 0.18 * Math.abs(a * b)
            const across = guidance
              ? Math.abs(a * normalX[centre] + b * normalY[centre]) * (0.24 + guidance.contour[centre])
              : 0
            if (cost + across < best) {
              best = cost + across
              next = k
            }
          }
        dx = (next % w) - x
        dy = Math.floor(next / w) - y
        at = next
      }
      const tap = points.length === 1
      const radius = size * (lift ? 0.72 : pass ? 1.04 : options.passes ? 0.96 : 1.23)
      const mean = total / points.length
      const load = options.passes ? Math.max(dose[pass], 1 - 0.17 * Math.max(0, options.passes - pass)) : 1
      const pressure = lift ? (tap ? mean : 1 - (1 - mean) ** 0.12) : (mean * size * load) / (4.2 * radius)
      const stroke: Stroke = {
        action: lift ? 'lift' : 'pour',
        tool: 'finger',
        radius,
        pressure: clamp(pressure),
        points,
      }
      if (tint?.cells[i] && !lift) stroke.material = tint.material
      if (lift) {
        // Shape the first feature with the same blade for the whole
        // visit. Later passes have a choice of finer tools.
        clearWith(stroke, size, mean, !!before)
        // Start transformations with broad connected sweeps through excess
        // sand. The next measurement sees their banks before adding detail.
        if ((tray || options.previous?.length) && pass === 0 && stroke.tool === 'palm') {
          const force = Math.min(1, mean * 1.2)
          Object.assign(stroke, artist('sweep', points, radius, { pressure: [force * 0.7, force, force, force * 0.65] }))
        }
      }
      paths.push({ stroke, rank: rank / Math.sqrt(points.length) })
    }
    // A finite detail budget keeps busy photographs playable. Strong,
    // connected edges take precedence over isolated low-contrast noise.
    const selected = paths
      .sort((a, b) => b.rank - a.rank)
      .slice(0, limit)
      .map((p) => p.stroke)
    // Start with the tool already on the arm to save a trip to the rack.
    const mounted = strokes.at(-1) && toolFor(strokes.at(-1)!)
    const batches = new Map<string, Stroke[]>(mounted ? [[mounted, []]] : [])
    for (const stroke of selected) {
      colour(stroke)
      const tool = toolFor(stroke)
      if (!batches.has(tool)) batches.set(tool, [])
      batches.get(tool)!.push(stroke)
    }
    const batch: Stroke[] = []
    for (const group of batches.values())
      batch.push(...route(group, batch.at(-1) ?? strokes.at(-1), options.regions, start))
    return batch
  }
  function stage(zone?: number, share = 1) {
    const limit = (pass: number) => Math.max(1, Math.round(budget(pass) * share))
    const base = layer(0, limit(0), undefined, zone)
    const first = limit(1)
    let earlyCuts = 0
    if (directed) {
      // Time actual moves, including taps and travel. Shape the first feature
      // promptly, then allow longer sweeps to avoid constant rack changes.
      const starts = gestures(base).samples.filter((s) => s.start)
      // Borrow a few marks from the first refinement for each visit. Keep
      // most of that pass for balancing the picture once the base is down.
      const perVisit = Math.round(first / 30)
      let from = 0
      for (let i = 1; i < starts.length; i++) {
        if (starts[i].t - starts[from].t < (earlyCuts ? 22 : 4)) continue
        if (starts.at(-1)!.t - starts[i].t < 6) break
        const before = measured.slice()
        apply(base.slice(from, i), false)
        const cuts = layer(1, perVisit, before, zone)
        if (cuts.length) apply(cuts, false)
        earlyCuts += cuts.length
        from = i
        if (earlyCuts >= first / 4) break
      }
      apply(base.slice(from))
    } else apply(base)
    for (const pass of refinements)
      apply(layer(pass, pass === 1 ? first - earlyCuts : limit(pass), undefined, zone))
    // Each stage finishes its own fine detail, so a late reveal stays last.
    if (contours) {
      apply(layer(4, limit(4), undefined, zone))
      const within = (stroke: Stroke) => zone === undefined || zoneOf(stroke) === zone
      const dark = contours.dark.filter(within),
        light = contours.light.filter(within)
      dark.forEach(colour)
      const ink = route(dark, strokes.at(-1), options.regions)
      const scratches = light.map(line => clearWith(line, 4))
      apply(ink.concat(route(scratches, ink.at(-1) ?? strokes.at(-1), options.regions)))
    }
  }
  const contours =
    guidance && options.passes === 3 && options.detail > 0
      ? traceContours(guidance, luma, options.detail, options.texture)
      : undefined
  // A contour belongs to the zone holding most of its points.
  function zoneOf(stroke: Stroke) {
    const count = [0, 0, 0]
    for (const [x, y] of stroke.points) {
      const u = Math.min(cols - 1, Math.max(0, x >> shift))
      const v = Math.min(rows - 1, Math.max(0, y >> shift))
      count[zones!.mask[v * cols + u]]++
    }
    return count.indexOf(Math.max(...count))
  }
  // Make the first light with the palm. Measure the resulting bank before
  // any detail pass so its grains count toward the finished photograph.
  // Respect existing work, directed regions and the order of coloured pours.
  if (!bed.count && options.passes > 0 && !matchPaths && !accent && !options.regions?.length) {
    const pool = findOpening(luma, cols, rows)
    if (pool) {
      const wash = photoGround(pool, target, cols)
      if (wash.length) apply([...wash, openLight(pool)], false)
    }
  }
  if (zones) zones.shares.forEach((share, zone) => share > 0 && stage(zone, share))
  else stage()
  // Reserve relief for small bright flecks against dark textured material.
  // Space the deposits so a continuous light edge cannot turn into a wall.
  const accents: Stroke[] = []
  if (options.relief > 0) {
    const candidates = []
    // Bias relief toward foreground details. The upper part of a photo
    // tends to contain distant silhouettes where clumps obscure fine lines.
    for (let i = Math.floor(rows * 0.53) * cols; i < target.length - cols * 5; i++) {
      const x = i % cols
      if (x < 5 || x >= cols - 5 || measured[i] < 0.48 || edges[i] < 0.032) continue
      const prominence = luma[i] - (luma[i - 2] + luma[i + 2] + luma[i - 2 * cols] + luma[i + 2 * cols]) / 4
      // A broad light patch beside a solid bank is a better place for
      // relief than a thin alternating pattern (hair, needles or lettering).
      if (prominence < 0.05 || luma[i] > 0.79) continue
      let bright = 0,
        dark = 0
      for (let v = -5; v <= 5; v++)
        for (let u = -5; u <= 5; u++) {
          const value = luma[i + v * cols + u]
          if (value > 0.85) bright++
          if (value < 0.35) dark++
        }
      // Avoid covering the subject's fine contours with a raised clump.
      if (guidance && guidance.contour[i] > 0.35) continue
      if (dark >= 45 && bright >= 16)
        candidates.push({ i, prominence, score: prominence * (i / target.length) ** 3 })
    }
    for (const { i, prominence } of candidates.sort((a, b) => b.score - a.score)) {
      const x = ((i % cols) + 0.5) * scale,
        y = (Math.floor(i / cols) + 0.5) * scale
      if (accents.some(({ points: [[u, v]] }) => Math.hypot(x - u, y - v) < 14)) continue
      accents.push({
        action: 'pour',
        tool: 'finger',
        clump: true,
        radius: 5 + Math.sqrt(options.relief) * Math.min(16, prominence * 56),
        pressure: 0.68,
        points: [[x, y]],
      })
      if (accents.length >= Math.ceil(options.relief * 115)) break
    }
  }
  accents.forEach(colour)
  const marks = (options.marks ?? []).map(mark => {
    const stroke = { ...mark }
    if (!matchPaths) delete stroke.material
    else if (!stroke.material || (options.palette === 'duo' && stroke.material === 'river')) colour(stroke)
    return stroke
  })
  const accentRegion = accent && strokes.some(s => s.material) ? options.regions?.indexOf(accent.region) : undefined
  // Where the camera frames the finished subject and its key detail.
  const subject = found && { body: bounds(found.mask, 1, cols, scale), key: bounds(found.mask, 2, cols, scale) }
  const finish = route(accents, strokes.at(-1), options.regions).concat(marks)
  // A film worker keeps this tray for the next scene, including the final accents.
  if (tray && finish.length) simulate(finish)
  return { strokes: strokes.concat(finish), errors, accentRegion, subject }
}

// The glass rectangle around the samples in a zone or any later one.
export type Box = [number, number, number, number]
function bounds(mask: Uint8Array, zone: number, cols: number, scale: number): Box {
  const box: Box = [width, height, 0, 0]
  for (let k = 0; k < mask.length; k++) {
    if (mask[k] < zone) continue
    const x = (k % cols) * scale,
      y = Math.floor(k / cols) * scale
    box[0] = Math.min(box[0], x)
    box[1] = Math.min(box[1], y)
    box[2] = Math.max(box[2], x + scale)
    box[3] = Math.max(box[3], y + scale)
  }
  return box[2] > box[0] ? box : [0, 0, width, height]
}

// Mark every sample within a distance of each zone, one bit per zone.
function reach(mask: Uint8Array, radius: number, cols: number, rows: number) {
  const across = new Uint8Array(mask.length),
    out = new Uint8Array(mask.length)
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      let bits = 0
      for (let u = Math.max(0, x - radius); u <= Math.min(cols - 1, x + radius); u++) bits |= 1 << mask[y * cols + u]
      across[y * cols + x] = bits
    }
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      let bits = 0
      for (let v = Math.max(0, y - radius); v <= Math.min(rows - 1, y + radius); v++) bits |= across[v * cols + x]
      out[y * cols + x] = bits
    }
  return out
}

// Work connected paths with the side of the hand or a fingertip. A
// solitary tap would push a ring. At the middle scale a deep correction
// can also leave two banks too large for the fine pass to redistribute.
export function clearWith(stroke: Stroke, size: number, fraction = 0, early = false) {
  if (!early && (stroke.points.length === 1 || (size === 8 && fraction > 0.5))) return stroke
  delete stroke.action
  if (size >= 16) stroke.tool = 'palm'
  else stroke.tip = 'stylus'
  return stroke
}

// Gravel is coarse and lumpy. Keep it for clumps and pinned regions rather
// than matching it to a smooth colour.
const matchable = layerOrder.filter(kind => kind !== 'gravel')

function nearest(rgb: number[], candidates: readonly Material[]) {
  let best = Infinity,
    kind = candidates[0]
  for (const candidate of candidates) {
    const [r, g, b] = pigment[candidate]
    const error = (r - rgb[0]) ** 2 + (g - rgb[1]) ** 2 + (b - rgb[2]) ** 2
    if (error < best) {
      best = error
      kind = candidate
    }
  }
  return kind
}

// The sands a colour match needs, by share of the shaded picture. A sand
// that would cover only a sliver costs a trip to the carousel for little colour, so its paths
// go to the nearest sand that stays.
export function sandsFor(pixels: Uint8ClampedArray, luma: Float32Array, minimum = 0.04): Material[] {
  const share = new Map<Material, number>(matchable.map(kind => [kind, 0]))
  let total = 0
  for (let i = 0; i < luma.length; i += 3) {
    // Clear highlights receive no sand.
    if (luma[i] > 0.92) continue
    const kind = nearest([pixels[4 * i], pixels[4 * i + 1], pixels[4 * i + 2]], matchable)
    share.set(kind, share.get(kind)! + 1)
    total++
  }
  const kept = matchable.filter(kind => share.get(kind)! >= minimum * total)
  return kept.length ? kept : matchable
}

// Cells closer to a late region than to any other, within nine tenths of
// its radius. Returns nothing when no late region covers the picture.
export function lateZone(regions: Region[], cols: number, rows: number, scale: number) {
  if (!regions.some(region => region.order === 'late')) return
  const mask = new Uint8Array(cols * rows)
  let count = 0
  for (let k = 0; k < mask.length; k++) {
    const x = ((k % cols) + 0.5) * scale,
      y = (Math.floor(k / cols) + 0.5) * scale
    let later = 0,
      other = 0
    for (const region of regions) {
      const weight = emphasis(x, y, region)
      if (region.order === 'late') later = Math.max(later, weight)
      else other = Math.max(other, weight)
    }
    if (later > 0.1 && later > other) {
      mask[k] = 1
      count++
    }
  }
  if (!count || count === mask.length) return
  return { mask, share: Math.min(0.85, Math.max(0.15, count / mask.length)) }
}

// Route each pass before simulating it so the preview and replay use the
// same stream of random grains. Prefer a nearby stroke with the same tool.
function route(remaining: Stroke[], previous?: Stroke, regions?: Region[], start?: Point) {
  // Preserve pass and tool dependencies. Within one batch, group the
  // strokes by the strongest matching region before routing nearby marks.
  if (regions?.length) {
    const groups: Stroke[][] = [[], [], []]
    for (const stroke of remaining) {
      const [x,y] = stroke.points[Math.floor(stroke.points.length / 2)]
      let best = 0, group = 1
      for (const region of regions) {
        const weight = emphasis(x, y, region)
        if (weight > best) {
          best = weight
          group = region.order === 'early' ? 0 : region.order === 'late' ? 2 : 1
        }
      }
      groups[group].push(stroke)
    }
    const batch: Stroke[] = []
    for (const group of groups) batch.push(...route(group, batch.at(-1) ?? previous, undefined, start))
    return batch
  }
  const ordered: Stroke[] = []
  while (remaining.length) {
    const [x, y] = previous?.points.at(-1) ?? start ?? [0, 0]
    let best = Infinity,
      index = 0,
      reverse = false
    for (let j = 0; j < remaining.length; j++) {
      const { points, action } = remaining[j]
      for (let side = 0; side < 2; side++) {
        const [u, v] = points[side ? points.length - 1 : 0]
        // Finish the current mineral before crossing to another bowl.
        // A tray diagonal exceeds every possible saving in travel distance.
        const reload = previous?.action === 'pour' && action === 'pour' && previous.material !== remaining[j].material
        const cost = (x - u) ** 2 + (y - v) ** 2 + (action === previous?.action ? 0 : 120 ** 2)
          + (reload ? width ** 2 + height ** 2 : 0)
        if (cost < best) {
          best = cost
          index = j
          reverse = !!side
        }
      }
    }
    previous = remaining.splice(index, 1)[0]
    if (reverse) previous.points.reverse()
    ordered.push(previous)
  }
  return ordered
}

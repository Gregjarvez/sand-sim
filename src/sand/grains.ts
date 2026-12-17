import { bladeEdge, bladeReach, bristleDepth, momentum, rollBlade, tuft } from '../engine/blade.ts'
import type { Contact as Sample } from '../tools/gesture.ts'
import { sprays, teeth, tine, type Tip } from './tips.ts'
import { banks, layerOrder, mineral, streamFlow } from './mineral.ts'
import type { Material } from './material.ts'
import type { Tool } from '../tools/changer.ts'
import type { Grip } from './sand.ts'
import type { Sweep } from '../engine/tray.ts'
import { cell, unit, initialSand, parcelSize } from './pour.ts'
import type { Landing } from '../tools/throw.ts'
export type Contact = Sweep['tool']

// How long a dose from a standing outlet takes to spread and settle.
const rollTime = 0.24
// The longest a thrown dose stays in motion after its first grains land.
export const runTime = 0.7

export const bareSeed = () => ({ packed: new Uint32Array(), state: 74823 })

export type Hand = { grip: Grip; heading: number; handful: number }
const lanes = 17
const hash = (n: number) => (Math.imul(n ^ (n >>> 13), 0x5bd1e995) >>> 0) / 4294967296

// A layer of one grain per pixel stands this many pixels tall. Dry sand
// slides once a face is steeper than 34 degrees, so this is the most that
// a cell can hold above the one beside it.
export const grainHeight = 0.79
export const repose = Math.round(Math.tan(34 * Math.PI / 180) * cell / grainHeight * cell * cell)
// Grains a burnisher leaves under its rounded rim, for each pixel of rise.
const rise = cell * cell / grainHeight

// One linked-list entry per physical grain. Coordinates are sixteenths of a
// pixel. A cell only accelerates contact queries, it doesn't store the art.

export function grains(width: number, height: number, seed = initialSand(width, height)) {
  const columns = Math.ceil(width / cell),
    rows = Math.ceil(height / cell)
  const heads = new Int32Array(columns * rows)
  const loads = new Uint32Array(heads.length)
  const count = seed.packed.length
  let x = new Uint16Array(count),
    y = new Uint16Array(count),
    next = new Int32Array(count)
  // Zero follows the film material. Explicit pours keep their own optical
  // mass through rolling, contacts and recycling. Allocate only on demand.
  let kinds = new Uint8Array(0)
  const layers: Int32Array[] = []
  // Stack RGBA banks vertically, with unpinned grains in channel zero.
  let composition: Float32Array | undefined
  // A bare pane grows its own supply. Picked-up grains go back into
  // the reservoir and are reused before allocating another block.
  let used = count,
    free = -1,
    active = count
  // What the suction tip has taken into its jar, and what fell past the rim.
  let lifted = 0, spilled = 0
  function allocate() {
    active++
    if (free !== -1) {
      const id = free
      free = next[id]
      return id
    }
    if (used === x.length) {
      const size = Math.max(16384, used * 2)
      const xx = new Uint16Array(size),
        yy = new Uint16Array(size),
        links = new Int32Array(size)
      xx.set(x)
      yy.set(y)
      links.set(next)
      if (layers.length) {
        const grown = new Uint8Array(size)
        grown.set(kinds)
        kinds = grown
      }
      x = xx
      y = yy
      next = links
    }
    return used++
  }
  // Fixed point splat. Removing a grain subtracts exactly what it contributed,
  // including after thousands of passes and at the lip of the tray.
  const total = new Int32Array(width * height)
  const xmax = (width - 1) * unit - 1,
    ymax = (height - 1) * unit - 1
  let state = 0
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const bucket = (qx: number, qy: number) =>
    Math.floor(qx / (cell * unit)) + columns * Math.floor(qy / (cell * unit))
  function splat(qx: number, qy: number, sign: number, coverage: Int32Array = total) {
    const i = (qy >> 4) * width + (qx >> 4)
    const u = qx & 15,
      v = qy & 15
    coverage[i] += sign * (16 - u) * (16 - v)
    coverage[i + 1] += sign * u * (16 - v)
    coverage[i + width] += sign * (16 - u) * v
    coverage[i + width + 1] += sign * u * v
  }
  function stamp(id: number, qx: number, qy: number, sign: number) {
    splat(qx, qy, sign)
    if (composition) {
      const k = kinds[id]
      composition[4 * (bucket(qx, qy) + (k >> 2) * loads.length) + (k & 3)] += sign
    }
    if (kinds[id]) splat(qx, qy, sign, layers[kinds[id] - 1])
  }
  let left = 0,
    top = 0,
    right = width,
    bottom = height
  function link(id: number, qx: number, qy: number) {
    const index = bucket(qx, qy)
    next[id] = heads[index]
    heads[index] = id
    loads[index]++
    x[id] = qx
    y[id] = qy
    stamp(id, qx, qy, 1)
  }
  // Let a grain roll down the steepest face until the slope can hold it.
  // `held` says whether a tool is standing in the way.
  const spot = { x: 0, y: 0 }
  function roll(qx: number, qy: number, held?: (x: number, y: number) => boolean) {
    const span = cell * unit
    for (let n = 0; n < 48; n++) {
      const here = bucket(qx, qy), load = loads[here]
      if (load < repose) break
      const i = here % columns, j = (here - i) / columns
      let steepest = repose, dx = 0, dy = 0
      const first = Math.floor(8 * random())
      for (let m = 0; m < 8; m++) {
        const k = (first + m) & 7
        const u = k < 3 ? -1 : k < 5 ? 0 : 1, v = k < 3 ? k - 1 : k < 5 ? 2 * k - 7 : k - 6
        if (i + u < 0 || i + u >= columns || j + v < 0 || j + v >= rows) continue
        const drop = (load - loads[here + u + v * columns]) * (u && v ? Math.SQRT1_2 : 1)
        if (drop <= steepest || held?.((i + u + 0.5) * cell, (j + v + 0.5) * cell)) continue
        steepest = drop
        dx = u
        dy = v
      }
      if (!dx && !dy) break
      qx = Math.max(0, Math.min(xmax, qx + dx * span))
      qy = Math.max(0, Math.min(ymax, qy + dy * span))
    }
    spot.x = qx
    spot.y = qy
    return spot
  }
  let touched = new Int32Array(4096)
  const previous = new Float32Array(Math.ceil(count / parcelSize) * 4)
  let pouring = false
  let landed = count
  const rolling: (Landing & { cx: number; cy: number; ids: number[] })[] = []
  function reset() {
    rolling.length = 0
    used = active = count
    lifted = spilled = 0
    free = -1
    heads.fill(-1)
    loads.fill(0)
    total.fill(0)
    kinds.fill(0)
    composition?.fill(0)
    for (const layer of layers) layer?.fill(0)
    for (let i = 0; i < count; i++) {
      const q = seed.packed[i]
      link(i, q & 65535, q >>> 16)
    }
    landed = count
    pouring = false
    state = seed.state
    left = top = 0
    right = width
    bottom = height
  }
  function dirty(qx: number, qy: number) {
    const px = qx >> 4,
      py = qy >> 4
    left = Math.min(left, px)
    right = Math.max(right, px + 2)
    top = Math.min(top, py)
    bottom = Math.max(bottom, py + 2)
  }
  // During preparation, update the splats of moving parcels only. The
  // spatial index for drawing stays intact. Before the first contact the
  // grains have returned to their indexed coordinates on the settled bed.
  function deposit(target = count, field?: Float32Array) {
    if (!field && !pouring && target === count && landed === count) return
    for (let first = 0, j = 0; first < Math.max(landed, target); first += parcelSize, j += 4) {
      const dx = field?.[j] ?? 0
      const dy = field?.[j + 1] ?? 0
      const scale = field?.[j + 2] ?? 1
      const twist = field?.[j + 3] ?? 0
      const last = Math.min(first + parcelSize, count)
      if (last <= Math.min(landed, target)) {
        if (
          pouring
            ? dx === previous[j] &&
              dy === previous[j + 1] &&
              scale === previous[j + 2] &&
              twist === previous[j + 3]
            : dx === 0 && dy === 0 && scale === 1 && twist === 0
        )
          continue
      }
      for (let i = first; i < last; i++) {
        const p = seed.packed[i]
        const a = (p & 65535) + 8,
          b = (p >>> 16) + 8
        const qx = xmax - Math.abs(xmax - Math.abs(Math.round(dx + a * scale - b * twist - 8)))
        const qy = ymax - Math.abs(ymax - Math.abs(Math.round(dy + b * scale + a * twist - 8)))
        if (i < landed && i < target && qx === x[i] && qy === y[i]) continue
        if (i < landed) {
          splat(x[i], y[i], -1)
          loads[bucket(x[i], y[i])]--
          dirty(x[i], y[i])
        }
        if (i < target) {
          x[i] = qx
          y[i] = qy
          splat(qx, qy, 1)
          loads[bucket(qx, qy)]++
          dirty(qx, qy)
        }
      }
    }
    if (field) previous.set(field.subarray(0, 4 * Math.ceil(target / parcelSize)))
    landed = target
    pouring = !!field
  }
  function bounds() {
    const area = { left, top, right, bottom }
    left = width
    top = height
    right = bottom = 0
    return area
  }
  // Reserve the final positions in the contact index so saturation and
  // later edits are independent of frame rate. Move both optical depth and
  // relief for the exposure, then restore the index's exact contributions.
  function expose(time: number, paint: () => void) {
    while (rolling.length && time - rolling[0].at >= runTime) rolling.shift()
    if (!rolling.length) return paint()
    function project(sign: number) {
      for (const { at, x: hitX, y: hitY, lag, run, cx, cy, ids } of rolling) {
        for (const id of ids) {
          // Different grains lose momentum at different rates. Use a
          // stable hash so playback never consumes the drawing's RNG.
          const jitter = (Math.imul(id, 0x9e3779b1) >>> 0) / 4294967296
          // The first bounce costs each grain part of its speed. A slower
          // one stops sooner, so it left the moving outlet later.
          const speed = 0.4 + 0.6 * jitter
          const thrown = speed * speed
          // A metered dose arrives over several frames, even for a tap.
          const delay = lag ? lag * (1 - thrown) : 0.18 * rollTime * jitter
          const age = time - at - delay
          const remaining = 1 - age / Math.max(rollTime * (0.48 + 0.34 * jitter), run * speed)
          if (remaining <= 0) continue
          const px = x[id]
          const py = y[id]
          if (age < 0) {
            stamp(id, px, py, -sign)
            loads[bucket(px, py)] -= sign
            dirty(px, py)
            continue
          }
          const pull = 0.82 * remaining * remaining
          const slide = thrown * remaining * remaining
          const qx = Math.max(0, Math.min(xmax, Math.round(px + (cx - px) * pull + (hitX - cx) * slide)))
          const qy = Math.max(0, Math.min(ymax, Math.round(py + (cy - py) * pull + (hitY - cy) * slide)))
          if (qx === px && qy === py) continue
          stamp(id, px, py, -sign)
          stamp(id, qx, qy, sign)
          loads[bucket(px, py)] -= sign
          loads[bucket(qx, qy)] += sign
          dirty(px, py)
          dirty(qx, qy)
        }
      }
    }
    project(1)
    try {
      paint()
    } finally {
      project(-1)
    }
  }
  // Dose is per distance travelled
  // so drawing slowly or exporting at another frame rate adds no extra mass.
  function sprinkle(
    cx: number,
    cy: number,
    r: number,
    distance: number,
    flow: number,
    attachment: Tool = 'diffuser',
    impact?: Landing,
    material?: Material,
    hand?: Hand,
  ) {
    // Narrow bores constrain the spray and suppress long bounces. Keep
    // the metered dose independent of which cartridge distributes it.
    const spread = attachment in sprays ? sprays[attachment as keyof typeof sprays] : sprays.diffuser
    const stray = attachment === 'micro' ? 0.003 : attachment === 'precision' ? 0.012 : 0.025
    if (material && !layers.length) {
      kinds = new Uint8Array(x.length)
      composition = new Float32Array(4 * banks * loads.length)
      for (let i = 0; i < loads.length; i++) composition[4 * i] = loads[i]
    }
    // Fine grains travel farther before friction arrests them. Preserve
    // the historic footprint of pours that follow Look.
    const runout = material ? mineral[material].runout : 1
    const kind = material ? layerOrder.indexOf(material) + 1 : 0
    if (kind) layers[kind - 1] ??= new Int32Array(total.length)
    const ids: number[] | undefined = impact === undefined ? undefined : []
    const dose = flow * 4.2 * r * (distance || r * 0.92) * (hand?.grip === 'stream' ? streamFlow : 1)
    const n = Math.floor(dose + random())
    for (let i = 0; i < n; i++) {
      const angle = 2 * Math.PI * random()
      let ox: number, oy: number
      if (hand?.grip === 'throw' && random() < 0.65) {
        // Sand leaves between the fingers in lanes that hold their place
        // across the whole throw, so it lands as streaks and not as mist.
        const lane = Math.floor(random() * lanes)
        const centre = (hash(hand.handful + lane * 7919) * 2 - 1) * 0.92
        const loose = random() < 0.16
        const side = r * (loose ? 1.5 * (random() + random() - 1) : centre + (0.05 + 0.16 * hash(hand.handful + lane * 104729)) * (random() + random() - 1) * 2)
        const along = r * 0.5 * (random() - 0.5)
        ox = Math.cos(hand.heading) * along - Math.sin(hand.heading) * side
        oy = Math.sin(hand.heading) * along + Math.cos(hand.heading) * side
      } else {
        // A poured stream piles up across its whole width and stops at a
        // firm edge, with a few grains rolling clear of the foot.
        const reach = hand?.grip === 'stream'
          ? random() < 0.985 ? r * Math.sqrt(random()) * 0.97 + (random() - 0.5) * (0.6 + 0.06 * r) : r * (1 + 0.5 * random() * random()) + 2 * random()
          : Math.sqrt(-2 * Math.log(1 - random())) * r * runout * (random() < 1 - stray ? spread : 0.92)
        ox = reach * Math.cos(angle)
        oy = reach * Math.sin(angle)
      }
      const fellX = Math.round((cx + ox) * unit)
      const fellY = Math.round((cy + oy) * unit)
      if (fellX < 0 || fellY < 0 || fellX > xmax || fellY > ymax) {
        spilled++
        continue
      }
      // A pour onto a full pile runs down its sides and makes it wider.
      const { x: qx, y: qy } = roll(fellX, fellY)
      const id = allocate()
      if (layers.length) kinds[id] = kind
      ids?.push(id)
      link(id, qx, qy)
      dirty(qx, qy)
    }
    if (ids?.length && impact) rolling.push({ ...impact, x: impact.x * unit, y: impact.y * unit, cx: cx * unit, cy: cy * unit, ids })
  }
  // Lift contacts out first, then let them roll. A grain pushed into another
  // bucket inside the search region must never be swept twice in one step.
  function push(
    cx: number,
    cy: number,
    r: number,
    dx: number,
    dy: number,
    tool: Contact,
    pressure = 1,
    lift = false,
    velocity?: number,
    angle?: number,
    gather = false,
    tip?: Tip,
    turn = 0,
    lip = true,
  ) {
    // A new contact takes ownership of the grains and can recycle IDs.
    rolling.length = 0
    const blend = tool === 'blend'
    const throwScale = velocity === undefined ? 1 : 0.55 + 1.25 * momentum(velocity)
    // A blade is a thin lip, and a brush a long oval of bristles. Both have
    // a direction. Every other tip is round.
    const blade = tool === 'palm' && angle !== undefined
    const brush = blend && angle !== undefined
    const felt = blade && !lip
    if (blade && lip) r = Math.min(r, bladeReach)
    const pad = blade ? bladeEdge(r, lip) : brush ? bristleDepth(r) : r
    const axisX = blade || brush ? Math.cos(angle!) : 0, axisY = blade || brush ? Math.sin(angle!) : 0
    // Odds of catching a grain at one touch. A patch that is shorter along
    // the path has fewer touches to carry the sand the same distance.
    const loose = velocity === undefined ? 0.32 : pressure * 0.44
    const odds = loose / (1 - loose)
    const distance = Math.sqrt(dx * dx + dy * dy)
    const touches = brush ? Math.min(1, (distance || 0.29 * r) / (0.29 * pad)) : 1
    // How far the face of a blade moves forwards at its middle, and along it.
    const ahead = blade ? dy * axisX - dx * axisY : 0
    const slide = blade ? dx * axisX + dy * axisY : 0
    const crossing = blade ? Math.abs(ahead) + r * Math.abs(turn) : 0
    const deepest = pad + crossing
    const spanX = blade || brush ? Math.hypot(r * axisX, deepest * axisY) + Number(blade) * pad : r
    const spanY = blade || brush ? Math.hypot(r * axisY, deepest * axisX) + Number(blade) * pad : r
    const l = Math.max(0, Math.floor((cx - spanX) / cell)),
      h = Math.min(columns - 1, Math.floor((cx + spanX) / cell))
    const t = Math.max(0, Math.floor((cy - spanY) / cell)),
      b = Math.min(rows - 1, Math.floor((cy + spanY) / cell))
    // Which part of a blade meets a point: the face that moves over it in
    // this step, the end of the lip as it slides lengthways, or the whole
    // lip as it lands. Each grain meets the face once in a pass, so the
    // film behind it does not depend on the length of the steps.
    const face = 1, end = 2, under = 3
    function part(s: number, n: number, margin: number) {
      if (Math.abs(s) > r + margin) return 0
      const front = ahead + s * turn, m = front < 0 ? -n : n
      if (front && m <= pad + margin && m > (pressure === 1 ? Math.min(-pad, pad - Math.abs(front)) : pad - Math.abs(front)) - margin) return face
      if (Math.abs(n) > pad + margin) return 0
      if (slide && (slide < 0 ? -s : s) > r - Math.abs(slide) - margin) return end
      return distance || turn ? 0 : under
    }
    // Distance from the middle of a contact, where the rim is at one.
    const half = r - pad
    const along = (u: number, v: number) => Math.max(-half, Math.min(half, u * axisX + v * axisY))
    function radial(u: number, v: number) {
      if (felt) {
        const s = along(u, v)
        return ((u - s * axisX) ** 2 + (v - s * axisY) ** 2) / (pad * pad)
      }
      if (!brush) return (u * u + v * v) / (r * r)
      return ((u * axisX + v * axisY) / r) ** 2 + ((v * axisX - u * axisY) / pad) ** 2
    }
    // A pitched blade holds the pile on its leading face. The normal
    // component of travel carries grains forward, the rest slips along
    // the face towards the low corner. Never choose a side at rest.
    // When the wrist turns, the two ends move at different speeds and can
    // even go opposite ways. Use the speed of the face beside each grain.
    const collecting = blade && gather && (Math.abs(ahead) > 1e-6 || Math.abs(turn) > 1e-6)
    // A square pass carries the load, keeping spill along the blade
    // small. Turning the wrist lets it run off the low corner.
    const square = collecting ? Math.max(0, 1 - 3 * Math.abs(slide) / (distance || 1)) : 0
    // An oblique edge also slides along the grains that it passes over, and
    // so catches more of them at the same pressure.
    const bite = (collecting ? 5 - 2 * square : 2.4) * Math.sqrt(r / 60)
    const margin = cell * Math.SQRT1_2
    const rim = (1 + margin / pad) ** 2
    let moved = 0
    for (let j = t; j <= b; j++)
      for (let i = l; i <= h; i++) {
        const cellId = j * columns + i
        const cu = (i + 0.5) * cell - cx, cv = (j + 0.5) * cell - cy
        if (!loads[cellId]) continue
        if (blade && !felt ? !part(cu * axisX + cv * axisY, cv * axisX - cu * axisY, margin) : radial(cu, cv) > rim) continue
        let prev = -1
        for (let id = heads[cellId]; id !== -1;) {
          const after = next[id],
            u = x[id] / unit - cx,
            v = y[id] / unit - cy
          const s = u * axisX + v * axisY
          // A flat hand catches the upper layers and leaves some grains below.
          const fraction = blade && !felt ? (part(s, v * axisX - u * axisY, 0) ? 0 : 1) : radial(u, v)
          let chance = 0
          if (fraction < 1) {
            if (lift) chance = pressure * Math.min(1, 2.4 * (1 - fraction))
            else if (blend) {
              const o = brush ? odds * tuft(s) : odds
              chance = o / (1 + o)
              if (touches < 1) chance = 1 - (1 - chance) ** touches
            } else {
              const firm = blade || tool === 'finger' ? Math.min(1, (1 - fraction) * 4.6) : 0.84 - 0.45 * fraction
              // A grazing contact catches only loose grains at the centre.
              // Interpolate into the full contact profile near firm pressure.
              const fade = Math.max(0, (pressure - 0.55) / 0.45)
              chance = pressure === 1 ? firm : pressure * (1 - fraction) ** 2 * (1 - fade) + fade * firm
              if (blade && !felt && chance < 1) chance = 1 - (1 - chance) ** bite
              // The rounded underside of a burnisher rides over a thin film
              // towards its rim. A flat ceramic tip scrapes down to the glass.
              if (tip === 'ball' && loads[cellId] <= 0.08 * r * fraction * fraction * rise) chance = 0
            }
          }
          if (chance >= 1 || (chance > 0 && random() < chance)) {
            if (prev === -1) heads[cellId] = after
            else next[prev] = after
            loads[cellId]--
            stamp(id, x[id], y[id], -1)
            dirty(x[id], y[id])
            if (lift) {
              next[id] = free
              free = id
              active--
              lifted++
            } else {
              if (moved === touched.length) {
                const more = new Int32Array(2 * moved)
                more.set(touched)
                touched = more
              }
              touched[moved++] = id
            }
          } else prev = id
          id = after
        }
      }
    if (!moved) return
    const drag = distance ? Math.min(1, (r * 0.22) / distance) : 0
    const held = (px: number, py: number) => {
      const u = px - cx, v = py - cy
      if (!blade || felt) return radial(u, v) < rim
      const s = u * axisX + v * axisY, n = v * axisX - u * axisY
      if (Math.abs(s) > r) return false
      // Sand rolls back onto neither the tool nor the glass just behind it.
      return Math.abs(n) < pad + margin || (n * (ahead + s * turn) < 0 && Math.abs(n) < 4 * cell)
    }
    // Visit the grains in a scattered order. Laying them back row by row
    // would let the first rows fill the hollows and push the rest one way.
    const stride = moved % 7919 ? 7919 : 7907
    for (let m = 0, at = 0; m < moved; m++, at = (at + stride) % moved) {
      const id = touched[at]
      const px = x[id] / unit,
        py = y[id] / unit
      const s = felt ? along(px - cx, py - cy) : blade ? (px - cx) * axisX + (py - cy) * axisY : 0
      const ox = cx + axisX * s, oy = cy + axisY * s
      let nx = px - cx + dx * drag * 0.46,
        ny = py - cy + dy * drag * 0.46
      if (felt) {
        nx = px - ox + (dx - slide * axisX) * 0.75
        ny = py - oy + (dy - slide * axisY) * 0.75
        if (collecting && Math.abs(s) < half) {
          nx = dx - slide * axisX
          ny = dy - slide * axisY
        }
      } else if (blade) {
        // Only the normal component pushes the bank. Friction also carries
        // some sand along the edge when the blade travels obliquely.
        const n = (py - cy) * axisX - (px - cx) * axisY
        const met = part(s, n, 0)
        const side = Math.sign(met === face ? ahead + s * turn : n)
        const off = met === end ? Math.sign(slide) * random() : 0
        nx = axisX * off - axisY * side
        ny = axisY * off + axisX * side
      }
      let norm = Math.sqrt(nx * nx + ny * ny)
      if (norm < 0.001) {
        const a = 6.2831853 * random()
        nx = Math.cos(a)
        ny = Math.sin(a)
        norm = 1
      }
      nx /= norm
      ny /= norm
      // Project to the contact boundary. Friction carries a wedge ahead of
      // the finger. Loose grains slip sideways and roll down crowded banks.
      const kind = kinds[id]
      const runout = kind ? mineral[layerOrder[kind - 1]].runout : 1
      const reach = pad + 0.25 + random() * (0.65 + (0.046 + 0.04 * square) * r) * runout * throwScale
      const ax = blend ? px + dx * drag : ox + nx * reach + slide * axisX * 0.32
      const ay = blend ? py + dy * drag : oy + ny * reach + slide * axisY * 0.32
      const deep = blend ? Math.min(1, loads[bucket(x[id], y[id])] / (2.5 * cell * cell)) : 0
      let qx = x[id],
        qy = y[id],
        score = Infinity
      const spread = (blend ? r * 0.8 : collecting ? 1.4 + (0.05 + 0.03 * square) * r : 2.7 + 0.32 * r) * throwScale
      for (let k = 0; k < 5; k++) {
        const out = blend ? 0 : spread * runout * random() * random()
        const side = spread * (1 - 0.95 * square) * (random() - 0.5) * (k === 0 ? 0.18 : 1.27)
        let sx: number, sy: number
        if (brush) {
          // Bristles flick the grains of a thin layer along the pass, and few
          // reach another tuft. A ridge parts around them to both sides.
          const flick = spread * (random() - 0.5)
          const stray = 1.8 * spread * (random() - 0.5) * Math.max(deep, random() * random() * 0.55)
          sx = axisY * flick + axisX * stray
          sy = -axisX * flick + axisY * stray
        } else {
          sx = blend ? spread * (random() - 0.5) : nx * out - ny * side
          sy = blend ? spread * (random() - 0.5) : ny * out + nx * side
        }
        // Reflect overshoot at the frame instead of losing grains off glass.
        const mx = Math.abs(Math.round((ax + sx) * unit)),
          my = Math.abs(Math.round((ay + sy) * unit))
        const tx = mx > xmax ? 2 * xmax - mx : mx,
          ty = my > ymax ? 2 * ymax - my : my
        if (tx < 0 || ty < 0 || tx > xmax || ty > ymax) continue
        const ux = tx / unit - cx,
          uy = ty / unit - cy
        const trapped = !blend && (blade && !felt
          ? Math.abs(ux * axisX + uy * axisY) < r && Math.abs(uy * axisX - ux * axisY) < pad : radial(ux, uy) < 1)
        // Under a tuft there is less room for sand than in the gap beside it.
        const crowd = brush ? loads[bucket(tx, ty)] * (1 + 0.1 * tuft(ux * axisX + uy * axisY)) : loads[bucket(tx, ty)]
        const cost = crowd + out * 2.1 + (trapped ? 1000 : 0)
        if (cost < score) {
          score = cost
          qx = tx
          qy = ty
        }
      }
      const rest = roll(qx, qy, blend ? undefined : held)
      link(id, rest.x, rest.y)
      dirty(rest.x, rest.y)
    }
  }
  // Branch a settled, single-sand storyboard tray without replaying the film.
  // Reversing each bucket preserves the contact order when reset links grains
  // at the head. The next partial pickup must draw the same random numbers.
  function settledSeed() {
    if (layers.length || pouring || rolling.length) throw Error('Expected a settled, single-sand tray')
    const packed = new Uint32Array(active)
    let i = active
    for (const head of heads)
      for (let id = head; id !== -1; id = next[id]) packed[--i] = x[id] | y[id] << 16
    return { packed, state }
  }
  reset()
  return {
    settledSeed,
    push,
    sprinkle,
    expose,
    reset,
    deposit,
    coverage: total,
    layers,
    get composition() { return composition },
    loads,
    bounds,
    get count() {
      return active
    },
    get lifted() {
      return lifted
    },
    get spilled() {
      return spilled
    },
    get x() {
      return x
    },
    get y() {
      return y
    },
  }
}

// Playback and the photo planner must agree on both the displaced grains
// and RNG state. Only playback supplies a landing to animate the runout.
export function applyContact(
  bed: Pick<ReturnType<typeof grains>, 'push' | 'sprinkle'>,
  s: Sample,
  prev: Sample,
  impact?: Landing,
) {
  if (s.start) prev = s
  if (s.action === 'pour') {
    bed.sprinkle(s.x, s.y, s.r, Math.hypot(s.x - prev.x, s.y - prev.y), s.touch, s.attachment, impact, s.material,
      s.grip && { grip: s.grip, heading: s.heading, handful: s.handful ?? 0 })
  } else if (s.action === 'lift') {
    bed.push(s.x, s.y, s.r, 0, 0, 'finger', s.touch, true)
  } else if (s.tool === 'finger' && s.tip === 'rake') {
    // Teeth sweep arcs when the bar turns, even about a fixed centre. Keep
    // each step shorter than a tooth so that no groove has gaps.
    const ends = teeth.map(index => [tine(prev, index), tine(s, index)] as const)
    let steps = 1
    for (const [a, b] of ends) steps = Math.max(steps, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / (2 * b.r)))
    for (let k = 1; k <= steps; k++) for (const [a, b] of ends) {
      const u = k / steps, dx = (b.x - a.x) / steps, dy = (b.y - a.y) / steps
      bed.push(a.x + (b.x - a.x) * u, a.y + (b.y - a.y) * u, b.r, dx, dy, s.tool, s.pressure, false, s.velocity)
    }
  } else if (s.tool === 'palm' && s.angle !== undefined) {
    // Every step clears the glass up to the last one.
    rollBlade(prev, s, (a, b) => {
      bed.push(b.x, b.y, b.r, b.x - a.x, b.y - a.y, s.tool, b.pressure, false, s.velocity && b.velocity, b.angle, s.gather,
        undefined, b.angle! - (a.angle ?? b.angle!), !!s.lip)
    }, 2, 2)
  } else if (s.tool === 'blend') {
    const dx = s.x - prev.x, dy = s.y - prev.y, angle = s.angle ?? s.heading + Math.PI / 2
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (0.29 * bristleDepth(s.r))))
    for (let k = 1; k <= steps; k++)
      bed.push(prev.x + dx * k / steps, prev.y + dy * k / steps, s.r, dx / steps, dy / steps, s.tool, s.pressure, false,
        s.velocity, angle)
  } else {
    bed.push(s.x, s.y, s.r, s.x - prev.x, s.y - prev.y, s.tool, s.pressure, false, s.velocity,
      undefined, false, s.tip)
  }
}

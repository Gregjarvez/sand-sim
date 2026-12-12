import type { Sweep } from '../engine/tray.ts'
import { cell, unit, initialSand } from './pour.ts'
export type Contact = Sweep['tool']

// One linked-list entry per physical grain. Coordinates are sixteenths of a
// pixel. A cell only accelerates contact queries, it doesn't store the art.

export function grains(width: number, height: number, seed = initialSand(width, height)) {
  const columns = Math.ceil(width / cell),
    rows = Math.ceil(height / cell)
  const heads = new Int32Array(columns * rows)
  const loads = new Uint32Array(heads.length)
  const count = seed.packed.length
  const x = new Uint16Array(count),
    y = new Uint16Array(count),
    next = new Int32Array(count)
  // Fixed point splat. Removing a grain subtracts exactly what it contributed,
  // including after thousands of passes and at the lip of the tray.
  const coverage = new Int32Array(width * height)
  const xmax = (width - 1) * unit - 1,
    ymax = (height - 1) * unit - 1
  let state = 0
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const bucket = (qx: number, qy: number) =>
    Math.floor(qx / (cell * unit)) + columns * Math.floor(qy / (cell * unit))
  function splat(qx: number, qy: number, sign: number) {
    const i = (qy >> 4) * width + (qx >> 4)
    const u = qx & 15,
      v = qy & 15
    coverage[i] += sign * (16 - u) * (16 - v)
    coverage[i + 1] += sign * u * (16 - v)
    coverage[i + width] += sign * (16 - u) * v
    coverage[i + width + 1] += sign * u * v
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
    splat(qx, qy, 1)
  }
  let landed = count
  function reset() {
    heads.fill(-1)
    loads.fill(0)
    coverage.fill(0)
    for (let i = 0; i < count; i++) {
      const q = seed.packed[i]
      link(i, q & 65535, q >>> 16)
    }
    landed = count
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
  // No pad touches the tray until the last bounce. Leave the spatial
  // index intact, adding and subtracting only the landed optical mass.
  function deposit(order: Uint32Array, target: number) {
    const sign = target < landed ? -1 : 1
    for (let i = Math.min(landed, target); i < Math.max(landed, target); i++) {
      const k = order[i]
      splat(x[k], y[k], sign)
      loads[bucket(x[k], y[k])] += sign
      dirty(x[k], y[k])
    }
    landed = target
  }
  function bounds() {
    const area = { left, top, right, bottom }
    left = width
    top = height
    right = bottom = 0
    return area
  }
  // Lift contacts out first, then let them roll. A grain pushed into another
  // bucket inside the search region must never be swept twice in one step.
  function push(cx: number, cy: number, r: number, dx: number, dy: number, tool: Contact, pressure = 1) {
    const blend = tool === 'blend'
    const l = Math.max(0, Math.floor((cx - r) / cell)),
      h = Math.min(columns - 1, Math.floor((cx + r) / cell))
    const t = Math.max(0, Math.floor((cy - r) / cell)),
      b = Math.min(rows - 1, Math.floor((cy + r) / cell))
    let moved = -1
    for (let j = t; j <= b; j++)
      for (let i = l; i <= h; i++) {
        const cellId = j * columns + i
        let prev = -1
        for (let id = heads[cellId]; id !== -1;) {
          const after = next[id],
            u = x[id] / unit - cx,
            v = y[id] / unit - cy
          const d2 = u * u + v * v
          // A flat hand catches the upper layers and leaves some grains below.
          const fraction = d2 / (r * r)
          const firm = tool === 'finger' ? Math.min(1, (1 - fraction) * 4.6) : 0.84 - 0.45 * fraction
          // A grazing contact catches only loose grains at the centre.
          // Interpolate into the full contact profile near firm pressure.
          const fade = Math.max(0, (pressure - 0.55) / 0.45)
          const chance = blend
            ? 0.32
            : pressure === 1
              ? firm
              : pressure * (1 - fraction) ** 2 * (1 - fade) + fade * firm
          const touch = fraction < 1 && (chance >= 1 || random() < chance)
          if (touch) {
            if (prev === -1) heads[cellId] = after
            else next[prev] = after
            next[id] = moved
            moved = id
            loads[cellId]--
            splat(x[id], y[id], -1)
            dirty(x[id], y[id])
          } else prev = id
          id = after
        }
      }
    const distance = Math.sqrt(dx * dx + dy * dy)
    const drag = distance ? Math.min(1, (r * 0.22) / distance) : 0
    while (moved !== -1) {
      const id = moved
      moved = next[id]
      const px = x[id] / unit,
        py = y[id] / unit
      let nx = px - cx + dx * drag * 0.46,
        ny = py - cy + dy * drag * 0.46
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
      const reach = r + 0.25 + random() * (0.65 + 0.046 * r)
      const ax = blend ? px + dx * drag : cx + nx * reach
      const ay = blend ? py + dy * drag : cy + ny * reach
      let qx = x[id],
        qy = y[id],
        score = Infinity
      const spread = blend ? r * 0.8 : 2.7 + 0.32 * r
      for (let k = 0; k < 5; k++) {
        const out = blend ? 0 : spread * random() * random()
        const side = spread * (random() - 0.5) * (k === 0 ? 0.18 : 1.27)
        const sx = blend ? spread * (random() - 0.5) : nx * out - ny * side
        const sy = blend ? spread * (random() - 0.5) : ny * out + nx * side
        // Reflect overshoot at the frame instead of losing grains off glass.
        const mx = Math.abs(Math.round((ax + sx) * unit)),
          my = Math.abs(Math.round((ay + sy) * unit))
        const tx = mx > xmax ? 2 * xmax - mx : mx,
          ty = my > ymax ? 2 * ymax - my : my
        if (tx < 0 || ty < 0 || tx > xmax || ty > ymax) continue
        const ux = tx / unit - cx,
          uy = ty / unit - cy
        const trapped = !blend && ux * ux + uy * uy < r * r
        const cost = loads[bucket(tx, ty)] + out * 2.1 + (trapped ? 1000 : 0)
        if (cost < score) {
          score = cost
          qx = tx
          qy = ty
        }
      }
      link(id, qx, qy)
      dirty(qx, qy)
    }
  }
  reset()
  return { push, reset, deposit, coverage, loads, bounds, count, x, y }
}

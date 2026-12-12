// One linked-list entry per physical grain. Coordinates are sixteenths of a
// pixel. A cell only accelerates contact queries, it doesn't store the art.
const cell = 4,
  unit = 16
export type Contact = 'finger' | 'palm' | 'blend'

export function grains(width: number, height: number) {
  const columns = Math.ceil(width / cell),
    rows = Math.ceil(height / cell)
  const heads = new Int32Array(columns * rows)
  const loads = new Uint32Array(heads.length)
  const count = Math.floor(width * height * 1.18)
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
  // Deposit a fixed number of grains from an uneven pour. Sample a
  // stratified set of overlapping eddies once, before any contact.
  const probability = new Float32Array(heads.length)
  function pour() {
    for (let span = 64; span >= 2; span /= 2) {
      const stride = Math.ceil(columns / span) + 1
      const lattice = Float32Array.from({ length: stride * (1 + Math.ceil(rows / span)) }, () => random() - 0.5)
      const weight = 0.24 * (span / 16) ** 0.42
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < columns; i++) {
          const k = Math.floor(i / span) + Math.floor(j / span) * stride
          const u = (i % span) / span,
            v = (j % span) / span
          probability[j * columns + i] +=
            weight *
            ((1 - v) * ((1 - u) * lattice[k] + u * lattice[k + 1]) +
              v * ((1 - u) * lattice[k + stride] + u * lattice[k + stride + 1]))
        }
    }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        const x = i / columns,
          y = j / rows
        const edge = Math.min(x, 1 - x, y, 1 - y)
        const sweep = y + 0.21 * (x - 0.5) ** 2 + 0.035 * Math.sin(7 * x + 3 * y)
        const k = j * columns + i
        probability[k] = Math.max(
          0.15,
          0.57 +
            probability[k] +
            0.07 * Math.sin(sweep * 25) +
            0.034 * Math.sin(sweep * 86) +
            0.6 * Math.exp(-edge * 49),
        )
      }
  }
  pour()
  function reset() {
    heads.fill(-1)
    loads.fill(0)
    coverage.fill(0)
    state = 915033
    for (let i = 0; i < count;) {
      const px = Math.floor(random() * xmax),
        py = Math.floor(random() * ymax)
      if (random() < probability[bucket(px, py)]) link(i++, px, py)
    }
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
  return { push, reset, coverage, bounds, count, x, y }
}

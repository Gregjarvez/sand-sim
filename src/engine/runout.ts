// A shallow layer of dry sand on glass. Each moving parcel carries a
// small group of grains. Exchange momentum on a grid, then move the
// parcels themselves. Mass never diffuses through the grid or the walls.
export type Impacts = {
  time: Float64Array
  x: Float32Array
  y: Float32Array
  vx: Float32Array
  vy: Float32Array
}

const hz = 60
const recordHz = hz / 2
const cellSize = 12
const drag = 12
// The grid stores depth relative to the mean layer. This coefficient
// converts a change in relative depth per pixel into pixels/s².
const pressure = 41400

// Impacts are ordered by time. Area is how much glass one parcel covers
// at the mean depth. Each returned word holds x and y in 1/16 pixels.
export function runout(width: number, height: number, impacts: Impacts, area: number, end: number) {
  const { time } = impacts
  const x = impacts.x.slice(),
    y = impacts.y.slice()
  const vx = impacts.vx.slice(),
    vy = impacts.vy.slice()
  const start = time[0] ?? end
  const last = time[time.length - 1] ?? end
  const settle = Math.max(1 / hz, end - last)
  const duration = end - start
  const cols = Math.max(1, Math.round(width / cellSize)),
    rows = Math.max(1, Math.round(height / cellSize))
  const stride = cols + 1
  const sx = cols / width,
    sy = rows / height
  const n = stride * (rows + 1)
  const mass = new Float32Array(n),
    mx = new Float32Array(n),
    my = new Float32Array(n)
  const volume = area * sx * sy
  const frames: Uint32Array[] = [new Uint32Array(0)]
  const motion = [{ speed: 0, centre: width / 2 }]
  let active = 0

  function add(k: number, weight: number, u: number, v: number) {
    mass[k] += weight
    mx[k] += weight * u
    my[k] += weight * v
  }

  function step(t: number) {
    const previous = active
    while (active < time.length && time[active] <= t) active++
    mass.fill(0)
    mx.fill(0)
    my.fill(0)
    // Particle-in-cell transfer with bilinear weights. Resting parcels
    // stay in the grid so the next wave can pick them back up.
    for (let i = 0; i < active; i++) {
      const gx = x[i] * sx,
        gy = y[i] * sy
      const k = (gx | 0) + (gy | 0) * stride
      const a = gx - (gx | 0),
        b = gy - (gy | 0)
      add(k, (1 - a) * (1 - b), vx[i], vy[i])
      add(k + 1, a * (1 - b), vx[i], vy[i])
      add(k + stride, (1 - a) * b, vx[i], vy[i])
      add(k + stride + 1, a * b, vx[i], vy[i])
    }
    for (let k = 0; k < n; k++) {
      if (!mass[k]) continue
      const side = k % stride === 0 || k % stride === cols
      const rim = k < stride || k >= n - stride
      mx[k] = side ? 0 : mx[k] / mass[k]
      my[k] = rim ? 0 : my[k] / mass[k]
      // Boundary nodes collect half a cell in the wall-normal direction.
      mass[k] *= volume * (side ? 2 : 1) * (rim ? 2 : 1)
    }
    // Differentiate at grid nodes, then interpolate the acceleration.
    // Differentiating a bilinear sample directly would jump at cell
    // boundaries and leave little square patterns in the settled bed.
    for (let k = 0; k < n; k++) {
      if (k % stride !== 0 && k % stride !== cols)
        mx[k] -= ((mass[k + 1] - mass[k - 1]) * sx * pressure) / (2 * drag)
      if (k >= stride && k < n - stride)
        my[k] -= ((mass[k + stride] - mass[k - stride]) * sy * pressure) / (2 * drag)
    }

    // A moving layer slips over polished glass. As the supply runs out,
    // static friction returns and the last ridges come to rest.
    const friction = 530 + 3100 * Math.max(0, (t - last) / settle) ** 3
    for (let i = 0; i < active; i++) {
      const dt = i < previous ? 1 / hz : t - time[i]
      const gx = x[i] * sx,
        gy = y[i] * sy
      const k = (gx | 0) + (gy | 0) * stride
      const a = gx - (gx | 0),
        b = gy - (gy | 0)
      const p = (1 - a) * (1 - b),
        q = a * (1 - b),
        r = (1 - a) * b,
        s = a * b
      const j = k + stride
      const u = p * mx[k] + q * mx[k + 1] + r * mx[j] + s * mx[j + 1]
      const v = p * my[k] + q * my[k + 1] + r * my[j] + s * my[j + 1]
      // The gradient of the local free surface drives avalanches. A
      // fraction of the velocity difference is lost in grain collisions.
      let ax = vx[i] + dt * drag * (u - vx[i])
      let ay = vy[i] + dt * drag * (v - vy[i])
      const speed = Math.sqrt(ax * ax + ay * ay)
      const loss = friction * dt
      if (speed <= loss) {
        vx[i] = vy[i] = 0
        continue
      }
      const keep = Math.min(890, speed - loss) / speed
      ax *= keep
      ay *= keep
      let px = x[i] + ax * dt,
        py = y[i] + ay * dt
      if (px <= 0 || px >= width) {
        px = px <= 0 ? -px : 2 * width - px
        ax *= -0.24
      }
      if (py <= 0 || py >= height) {
        py = py <= 0 ? -py : 2 * height - py
        ay *= -0.24
      }
      x[i] = Math.max(0, Math.min(width - 0.001, px))
      y[i] = Math.max(0, Math.min(height - 0.001, py))
      vx[i] = ax
      vy[i] = ay
    }
  }

  // Keep only the trajectories that have reached the tray. Two 16-bit
  // coordinates per parcel are enough to seek either way without stepping
  // the simulation again. Interpolate on the film clock between records.
  for (let f = 1; f <= Math.ceil(duration * recordHz); f++) {
    step(start + (f - 0.5) / recordHz)
    step(start + f / recordHz)
    const frame = new Uint32Array(active)
    let energy = 0,
      moment = 0
    for (let i = 0; i < active; i++) {
      frame[i] = Math.round(x[i] * 16) | (Math.round(y[i] * 16) << 16)
      const e = vx[i] * vx[i] + vy[i] * vy[i]
      energy += e
      moment += x[i] * e
    }
    frames.push(frame)
    motion.push({ speed: Math.sqrt(energy / time.length), centre: energy ? moment / energy : width / 2 })
  }

  return { frames, start, recordHz, motion }
}

// Both solvers start with the same individual grains, to 1/16 pixel.
// The stream continues from the last accepted grain in the 2D fallback.
export const cell = 4,
  unit = 16
export const parcelSize = 24
export const supply = (width: number, height: number) => Math.floor(width * height * 1.18)

export function pour(width: number, height: number) {
  const columns = Math.ceil(width / cell),
    rows = Math.ceil(height / cell)
  const count = supply(width, height)
  const xmax = (width - 1) * unit - 1,
    ymax = (height - 1) * unit - 1
  let state = 0
  const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296
  const bucket = (qx: number, qy: number) =>
    Math.floor(qx / (cell * unit)) + columns * Math.floor(qy / (cell * unit))
  // Deposit a fixed number of grains from an uneven pour. Sample a
  // stratified set of overlapping eddies once, before any contact.
  const probability = new Float32Array(columns * rows)
  function distribution() {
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
  distribution()
  return (link: (i: number, qx: number, qy: number) => void) => {
    state = 915033
    for (let i = 0; i < count;) {
      const px = Math.floor(random() * xmax),
        py = Math.floor(random() * ymax)
      if (random() < probability[bucket(px, py)]) link(i++, px, py)
    }
    return state
  }
}

// A stationary seed for standalone trays. The film instead initializes
// its drawing surface from the final frame of the moving pour.
export function initialSand(width: number, height: number) {
  const packed = new Uint32Array(supply(width, height))
  const state = pour(width, height)((i, x, y) => (packed[i] = x | (y << 16)))
  return { packed, state }
}

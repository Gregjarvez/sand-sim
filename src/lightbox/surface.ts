// Loop subdivision of the skinned control cage. Build the weights once so
// that the moving silhouette and rest-space skin detail use the same surface.
export function subdivide(count: number, triangles: number[]) {
  const adjacent = Array.from({ length: count }, () => new Set<number>())
  const edges = new Map<number, number>()
  const rows = Array.from({ length: count }, () => [] as number[])
  const indices: number[] = []
  function split(a: number, b: number, opposite: number) {
    const key = Math.min(a, b) * count + Math.max(a, b)
    const id = edges.get(key)
    if (id !== undefined) {
      rows[id].push(opposite, 1 / 8)
      return id
    }
    adjacent[a].add(b)
    adjacent[b].add(a)
    edges.set(key, rows.length)
    return rows.push([a, 3 / 8, b, 3 / 8, opposite, 1 / 8]) - 1
  }
  for (let i = 0; i < triangles.length; i += 3) {
    const a = triangles[i],
      b = triangles[i + 1],
      c = triangles[i + 2]
    const ab = split(a, b, c),
      bc = split(b, c, a),
      ca = split(c, a, b)
    indices.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca)
  }
  adjacent.forEach((neighbors, i) => {
    const beta = neighbors.size === 0 ? 0 : neighbors.size === 3 ? 3 / 16 : 3 / (8 * neighbors.size)
    rows[i].push(i, 1 - neighbors.size * beta)
    for (const n of neighbors) rows[i].push(n, beta)
  })
  // Open boundary at the far end of the arm.
  for (const i of edges.values()) if (rows[i].length === 6) rows[i] = [rows[i][0], 0.5, rows[i][2], 0.5]
  function update(src: Float32Array, dst: { [index: number]: number }) {
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i]
      let x = 0,
        y = 0,
        z = 0
      for (let j = 0; j < row.length; j += 2) {
        const k = row[j] * 3,
          w = row[j + 1]
        x += src[k] * w
        y += src[k + 1] * w
        z += src[k + 2] * w
      }
      dst[i * 3] = x
      dst[i * 3 + 1] = y
      dst[i * 3 + 2] = z
    }
  }
  return { indices, count: rows.length, update }
}

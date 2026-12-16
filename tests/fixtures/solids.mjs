import { InstancedMesh, Matrix4, Mesh, Vector3 } from 'three'

// Overlaps measured between the meshes the film renders. Every mesh is cut
// into convex pieces, so a reshaped part or a new prop is always checked at
// its real size. Depths are in glass pixels (2.36 px per mm).

const point = new Vector3()

// Keep each corner once. Rounded boxes repeat theirs for every face.
function hull(list) {
  const seen = new Map()
  for (const p of list) seen.set(p.map(v => Math.round(v * 50)).join(), p)
  const out = new Float64Array(seen.size * 3)
  let i = 0
  for (const p of seen.values()) for (const v of p) out[i++] = v
  return out
}

// Hollow and bent shapes are grids of vertices. Cut each into short spans
// so a bowl stays open and a handle keeps its gap.
function grid(points, across, down, stepX, stepY) {
  const pieces = []
  for (let y = 0; y < down - 1; y += stepY)
    for (let x = 0; x < across - 1; x += stepX) {
      const cell = []
      for (let j = y; j <= Math.min(down - 1, y + stepY); j++)
        for (let i = x; i <= Math.min(across - 1, x + stepX); i++) cell.push(points[j * across + i])
      pieces.push(cell)
    }
  return pieces
}

function cut(geometry) {
  const { position } = geometry.attributes
  const points = Array.from({ length: position.count }, (_, i) => [position.getX(i), position.getY(i), position.getZ(i)])
  const p = geometry.parameters ?? {}
  switch (geometry.type) {
    case 'LatheGeometry':
      return grid(points, p.points.length, p.segments + 1, 1, Math.ceil(p.segments / 20))
    case 'TorusGeometry':
      return grid(points, p.tubularSegments + 1, p.radialSegments + 1, Math.ceil(p.tubularSegments / 12), p.radialSegments)
    case 'TubeGeometry':
      return grid(points, p.radialSegments + 1, p.tubularSegments + 1, p.radialSegments, Math.ceil(p.tubularSegments / 12))
    case 'PlaneGeometry':
      return grid(points, p.widthSegments + 1, p.heightSegments + 1, Math.ceil(p.widthSegments / 9), Math.ceil(p.heightSegments / 9))
    case 'ExtrudeGeometry': {
      // The base of the lightbox is a frame around the open pane.
      geometry.computeBoundingBox()
      const { min, max } = geometry.boundingBox
      const inner = p.shapes.holes[0].getPoints()
      const x0 = Math.min(...inner.map(q => q.x)), x1 = Math.max(...inner.map(q => q.x))
      const y0 = Math.min(...inner.map(q => q.y)), y1 = Math.max(...inner.map(q => q.y))
      return [[min.x, x0, min.y, max.y], [x1, max.x, min.y, max.y], [x0, x1, min.y, y0], [x0, x1, y1, max.y]]
        .map(([a, b, c, d]) => [a, b].flatMap(x => [c, d].flatMap(y => [min.z, max.z].map(z => [x, y, z]))))
    }
  }
  // A length of moulding: pairs of points along its section. Stand each
  // facet on the table, so a hollow in the section stays hollow.
  const paired = points.length % 2 === 0 && points.every(([, y, z], i) => y === points[i ^ 1][1] && z === points[i ^ 1][2])
  if (geometry.type === 'BufferGeometry' && paired)
    return Array.from({ length: points.length / 2 - 1 }, (_, i) =>
      points.slice(2 * i, 2 * i + 4).flatMap(([x, y, z]) => [[x, y, z], [x, y, 0]]))
  if (!geometry.type.startsWith('Buffer') || !geometry.index) return [points]
  // An imported model can have any shape. Use its triangles.
  const { index } = geometry
  return Array.from({ length: index.count / 3 }, (_, i) => [0, 1, 2].map(j => points[index.getX(3 * i + j)]))
}

const cuts = new Map()
function pieces(mesh) {
  if (!cuts.has(mesh.geometry)) cuts.set(mesh.geometry, cut(mesh.geometry).map(hull))
  const base = cuts.get(mesh.geometry)
  if (!(mesh instanceof InstancedMesh)) return base
  // A row of teeth or tufts wraps one solid, so treat it as that solid.
  const all = [], m = new Matrix4()
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m)
    for (const solid of base)
      for (let k = 0; k < solid.length; k += 3) all.push(point.fromArray(solid, k).applyMatrix4(m).toArray())
  }
  return [hull(all)]
}

// Glazes, contact shadows, steam and glows have no body.
export const solid = node => node instanceof Mesh && !node.material.transparent && node.material.type !== 'ShadowMaterial'

// One thing that can be hit. `nodes` picks meshes; everything below a
// group belongs to it unless another body claims it first.
export function body(name, meshes) {
  return {
    name,
    visible: true,
    parts: meshes.map(mesh => ({
      mesh, shapes: pieces(mesh).map(local => ({ local, world: new Float64Array(local.length), box: new Float64Array(6) })),
      box: new Float64Array(6), stale: true, shown: true,
    })),
    box: new Float64Array(6),
  }
}

function clear(box) {
  box[0] = box[1] = box[2] = Infinity
  box[3] = box[4] = box[5] = -Infinity
}
function include(box, other) {
  for (let i = 0; i < 3; i++) {
    if (other[i] < box[i]) box[i] = other[i]
    if (other[i + 3] > box[i + 3]) box[i + 3] = other[i + 3]
  }
}
function shown(node) {
  for (; node; node = node.parent) if (!node.visible) return false
  return true
}

// Bring a body into the world after its scene graph has moved.
export function place(item) {
  clear(item.box)
  for (const part of item.parts) {
    const { mesh } = part
    part.shown = shown(mesh)
    if (!part.shown) continue
    const m = mesh.matrixWorld.elements
    clear(part.box)
    for (const shape of part.shapes) {
      const { local, world, box } = shape
      clear(box)
      for (let i = 0; i < local.length; i += 3) {
        const x = local[i], y = local[i + 1], z = local[i + 2]
        for (let k = 0; k < 3; k++) {
          const v = m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]
          world[i + k] = v
          if (v < box[k]) box[k] = v
          if (v > box[k + 3]) box[k + 3] = v
        }
      }
      include(part.box, box)
    }
    include(item.box, part.box)
  }
  return item
}

const apart = (a, b, margin) =>
  a[0] > b[3] + margin || b[0] > a[3] + margin || a[1] > b[4] + margin ||
  b[1] > a[4] + margin || a[2] > b[5] + margin || b[2] > a[5] + margin

// Support point of a - b, grown by the margin so that near misses are
// measured by the same search as overlaps.
let margin = 0
function support(a, b, dx, dy, dz) {
  let best = -Infinity, i = 0, low = Infinity, j = 0
  for (let k = 0; k < a.length; k += 3) {
    const d = a[k] * dx + a[k + 1] * dy + a[k + 2] * dz
    if (d > best) { best = d; i = k }
  }
  for (let k = 0; k < b.length; k += 3) {
    const d = b[k] * dx + b[k + 1] * dy + b[k + 2] * dz
    if (d < low) { low = d; j = k }
  }
  const n = margin / (Math.hypot(dx, dy, dz) || 1)
  return [a[i] - b[j] + dx * n, a[i + 1] - b[j + 1] + dy * n, a[i + 2] - b[j + 2] + dz * n]
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const minus = a => [-a[0], -a[1], -a[2]]

// Gilbert-Johnson-Keerthi: grow a simplex around the origin, if it fits.
function enclose(a, b) {
  let d = [a[0] - b[0] || 1, a[1] - b[1], a[2] - b[2]]
  let s = [support(a, b, ...d)]
  d = minus(s[0])
  for (let i = 0; i < 48; i++) {
    const p = support(a, b, ...d)
    if (dot(p, d) < 1e-9) return
    s.unshift(p)
    const A = s[0], ao = minus(A)
    if (s.length === 2) {
      const ab = sub(s[1], A)
      d = cross(cross(ab, ao), ab)
      if (dot(d, d) < 1e-12) d = cross(ab, [1, 0.3, 0.1])
    } else {
      if (s.length === 4) {
        const [, B, C, D] = s
        const faces = [[B, C, D], [C, D, B], [D, B, C]]
        const open = faces.find(([p, q, r]) => {
          let n = cross(sub(p, A), sub(q, A))
          if (dot(n, sub(r, A)) > 0) n = minus(n)
          return dot(n, ao) > 1e-12
        })
        if (!open) return s
        s = [A, open[0], open[1]]
      }
      const [, B, C] = s
      const ab = sub(B, A), ac = sub(C, A), n = cross(ab, ac)
      if (dot(cross(n, ac), ao) > 0) {
        s = [A, C]
        d = cross(cross(ac, ao), ac)
      } else if (dot(cross(ab, n), ao) > 0) {
        s = [A, B]
        d = cross(cross(ab, ao), ab)
      } else d = dot(n, ao) > 0 ? n : minus(n)
      if (dot(d, d) < 1e-12) d = n
    }
  }
}

// Expanding polytope: the shortest way back out of the overlap.
function depth(a, b, s) {
  const points = [...s]
  let faces = []
  function face(i, j, k) {
    let n = cross(sub(points[j], points[i]), sub(points[k], points[i]))
    const l = Math.hypot(...n)
    if (l < 1e-9) return
    n = n.map(v => v / l)
    const d = dot(n, points[i])
    return d < 0 ? { i: [i, k, j], n: minus(n), d: -d } : { i: [i, j, k], n, d }
  }
  faces = [[0, 1, 2], [0, 1, 3], [0, 2, 3], [1, 2, 3]].map(f => face(...f)).filter(Boolean)
  let best = 0
  for (let step = 0; step < 40; step++) {
    const near = faces.reduce((m, f) => (f.d < m.d ? f : m), { d: Infinity })
    if (near.d === Infinity) return best
    best = near.d
    const p = support(a, b, ...near.n)
    if (dot(p, near.n) - near.d < 0.05) return best
    points.push(p)
    const edges = new Map()
    faces = faces.filter(f => {
      if (dot(f.n, sub(p, points[f.i[0]])) <= 1e-9) return true
      const [i, j, k] = f.i
      for (const [u, v] of [[i, j], [j, k], [k, i]]) {
        if (edges.has(v + ',' + u)) edges.delete(v + ',' + u)
        else edges.set(u + ',' + v, [u, v])
      }
      return false
    })
    for (const [u, v] of edges.values()) {
      const f = face(u, v, points.length - 1)
      if (f) faces.push(f)
    }
  }
  return best
}

// The deepest overlap of two placed bodies. Positive means inside each
// other, negative is the gap, down to `reach` away.
export function overlap(a, b, reach = 0) {
  if (apart(a.box, b.box, reach)) return
  let worst
  for (const p of a.parts) {
    if (!p.shown || apart(p.box, b.box, reach)) continue
    for (const q of b.parts) {
      if (!q.shown || apart(p.box, q.box, reach)) continue
      for (const s of p.shapes) {
        if (apart(s.box, q.box, reach)) continue
        for (const t of q.shapes) {
          if (apart(s.box, t.box, reach)) continue
          margin = reach + 0.01
          const simplex = enclose(s.world, t.world)
          if (!simplex) continue
          const d = depth(s.world, t.world, simplex) - margin
          if (!worst || d > worst.depth) worst = {
            depth: d, meshes: [p.mesh, q.mesh],
            at: [0, 1, 2].map(i => (Math.max(s.box[i], t.box[i]) + Math.min(s.box[i + 3], t.box[i + 3])) / 2),
          }
        }
      }
    }
  }
  return worst
}

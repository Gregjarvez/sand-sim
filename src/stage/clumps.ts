import { BufferGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, MeshStandardMaterial } from 'three'
import { boundary, elevation, variants, type Clump } from '../tools/clumps.ts'
import { left, top, type Material } from '../tools/film.ts'
import { randomSource } from '../sand/sand.ts'
import { texture } from './model.ts'
import { sandMaps } from './supply.ts'

// Radial rings keep the rough silhouette in profile as the camera tilts.
function mound(shape: number) {
  const colors: number[] = [],
    positions: number[] = [],
    uv: number[] = [],
    indices: number[] = []
  const random = randomSource(5187 + shape)
  const sides = 24,
    rings = 7
  for (let j = 0; j <= rings; j++) {
    const r = Math.sin((Math.PI * j) / (2 * rings))
    for (let i = 0; i < sides; i++) {
      const a = (i * 2 * Math.PI) / sides
      const edge = boundary(shape, a) * r
      const x = edge * Math.cos(a),
        y = edge * Math.sin(a)
      const z = elevation(shape, a, r) * (1 + (random() - 0.5) * 0.13 * r)
      positions.push(x, -y, z)
      // Occlusion at the foot and warmer exposed grains on the crown.
      const light = (0.08 + 0.78 * Math.min(1, z * 1.75)) * (0.68 + random() * 0.36)
      colors.push(light, light * 0.94, light * 0.86)
      uv.push(0.5 + x * 0.12, 0.5 - y * 0.12)
      if (!j) continue
      const here = j * sides + i,
        next = j * sides + ((i + 1) % sides)
      indices.push(here - sides, next, here)
      if (j > 1) indices.push(here - sides, next - sides, next)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

function mineralBatch(kind: Material) {
  const group = new Group()
  group.position.set(left, -top, 0)
  const map = texture(sandMaps[kind])
  const material = new MeshStandardMaterial({ map, vertexColors: true, roughness: 1, metalness: 0 })
  const transform = new Matrix4()
  const batches = Array.from({ length: variants }, (_, shape) => {
    const geometry = mound(shape)
    let mesh: InstancedMesh | undefined
    const items: Clump[] = []
    return {
      items,
      update() {
        if (items.length && (!mesh || mesh.instanceMatrix.count < items.length)) {
          if (mesh) {
            group.remove(mesh)
            mesh.dispose()
          }
          mesh = new InstancedMesh(geometry, material, Math.max(32, items.length * 2))
          mesh.castShadow = mesh.receiveShadow = true
          mesh.frustumCulled = false
          group.add(mesh)
        }
        if (!mesh) return
        mesh.count = items.length
        mesh.visible = !!items.length
        for (const [i, { x, y, r, z = 0 }] of items.entries()) {
          mesh.setMatrixAt(i, transform.makeScale(r, r, r).setPosition(x, -y, 0.04 + z))
        }
        mesh.instanceMatrix.needsUpdate = true
        items.length = 0
      },
    }
  })
  function update(pieces: Clump[], fallback: Material) {
    for (const p of pieces) if ((p.material ?? fallback) === kind) batches[p.shape].items.push(p)
    for (const batch of batches) batch.update()
  }
  return { group, update }
}

export function raisedSand() {
  const group = new Group()
  const batches = new Map<Material, ReturnType<typeof mineralBatch>>()
  function update(pieces: Clump[], fallback: Material) {
    for (const piece of pieces) {
      const kind = piece.material ?? fallback
      if (batches.has(kind)) continue
      const batch = mineralBatch(kind)
      batches.set(kind, batch)
      group.add(batch.group)
    }
    for (const batch of batches.values()) batch.update(pieces, fallback)
  }
  return { group, update }
}

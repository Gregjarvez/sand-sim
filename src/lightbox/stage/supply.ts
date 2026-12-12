import {
  Color,
  Float32BufferAttribute,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  RingGeometry,
  Vector3,
} from 'three'
import { bowl } from '../film.ts'
import { randomSource, surface } from '../sand.ts'
import { contact, finish, texture, turn } from './model.ts'
import { corners, frameHeight, frameWidth, top, walnut } from './wood.ts'

// Separate the fine mineral texture from the old photo's illumination.
// Sampling the high frequencies preserves the actual size and sharpness
// of the quartz flecks when the bowl is lit from a new direction.
function minerals() {
  const w = 212,
    h = 81
  const sample = surface(w, h)
  sample.drawImage(walnut, 68, 0, w, h, 0, 0, w, h)
  const grain = sample.getImageData(0, 0, w, h).data
  // Average the local illumination explicitly. Some Canvas backends
  // accept filter assignments but return the unblurred pixels.
  const mean = new Float32Array(w * h)
  for (let y = 6; y < h - 6; y++) {
    for (let x = 6; x < w - 6; x++) {
      let sum = 0
      for (let v = y - 6; v <= y + 6; v++) {
        for (let u = x - 6; u <= x + 6; u++) {
          const j = 4 * (u + v * w)
          sum += grain[j] + grain[j + 1]
        }
      }
      mean[x + y * w] = sum / 169
    }
  }
  const rand = randomSource(8761)
  const c = surface(264, 264)
  const image = c.createImageData(264, 264)
  const d = image.data
  for (let y = 0; y < 264; y++) {
    for (let x = 0; x < 264; x++) {
      const i = (y * 264 + x) * 4
      // Stagger the sample joins across the mound.
      const tile = Math.floor((y + 9 * Math.sin(x * 0.052) + 5 * Math.cos(x * 0.24)) / 34)
      const j = (7 + ((x + 193 + 73 * tile) % 198) + (24 + y - 34 * tile) * w) * 4
      const fleck = (grain[j] + grain[j + 1] + 17) / (mean[j / 4] + 17)
      const v = 124 * fleck + 23 * (rand() - rand())
      d[i] = v
      d[i + 1] = v * (0.51 + 0.13 * fleck)
      d[i + 2] = v * (0.18 + 0.12 * fleck)
      d[i + 3] = 255
    }
  }
  c.putImageData(image, 0, 0)
  return c.canvas
}
export const sandMap = minerals()

// A short scooping stroke compresses a bank on the far side and draws
// three shallow furrows towards the near rim. Coordinates are bowl-local.
export function mound(x: number, y: number, removed: number) {
  const r = Math.hypot(x, y) / 131
  const along = 0.57 * x - 0.82 * y
  const across = 0.82 * x + 0.57 * y
  const d = Math.hypot(across / 69, (along - 7) / 91) + 0.018 * Math.sin(x * 0.2 + y * 0.04)
  const bank = 6 * Math.exp(-((d - 0.98) ** 2) * 49)
  const scoop = 36 * Math.max(0, 1 - d * d) ** 1.45
  const fingers = 1.5 * Math.sin(0.23 * across + 0.032 * along - 0.001 * along ** 2) * Math.exp(-1.7 * d * d)
  const ripple =
    2.25 * Math.sin(0.061 * x - 0.038 * y + Math.sin(y / 31)) +
    1.5 * Math.cos(0.11 * x + 0.04 * y + 1.7 * Math.sin(y / 19)) +
    0.8 * Math.cos(y * 0.17 - x * 0.08 + Math.sin(x / 14))
  return 53 + 22 * (1 - r * r) + ripple + removed * (bank - scoop + fingers)
}

export function supplyBowl() {
  const group = new Group()
  group.position.set(bowl.x, -bowl.y, 0)
  group.scale.setScalar(bowl.radius / 150)
  contact(group, 150)
  const clay = finish('#59433d', 0.26, 0, 0.47)
  clay.bumpScale = 0.75
  const rim = finish('#bd915f', 0.29, 0.29)
  rim.bumpScale = 0.87
  turn(
    group,
    [
      [82, 1],
      [94, 3],
      [132, 20],
      [146, 44],
      [150, 57],
      [149, 63],
      [147, 66],
      [144, 67],
      [141, 67],
      [138, 65],
      [136, 61],
      [130, 51],
      [121, 41],
      [78, 13],
      [0, 10],
    ],
    clay,
    0.84,
  )
  turn(
    group,
    [
      [146, 66.5],
      [144, 67.3],
      [142, 67.3],
      [141, 66.9],
    ],
    rim,
    0.84,
  )

  const geometry = new RingGeometry(0, 132, 160, 55)
  const pos = geometry.attributes.position
  // The two terrain states share UVs. Morph both position and slope so
  // the side light tracks the changing hollow on every seek.
  for (const removed of [0, 1]) {
    const p = pos.clone()
    const normal = geometry.attributes.normal.clone()
    const n = new Vector3()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i)
      p.setZ(i, mound(x, y, removed))
      n.set(
        mound(x - 1, y, removed) - mound(x + 1, y, removed),
        mound(x, y - 1, removed) - mound(x, y + 1, removed),
        2,
      ).normalize()
      normal.setXYZ(i, n.x, n.y, n.z)
    }
    if (removed) {
      geometry.morphAttributes.position = [p]
      geometry.morphAttributes.normal = [normal]
    } else {
      geometry.setAttribute('position', p)
      geometry.setAttribute('normal', normal)
    }
  }
  const color = []
  for (let i = 0; i < pos.count; i++) {
    const edge = Math.hypot(pos.getX(i), pos.getY(i)) / 132
    const occlusion = 1 - 0.84 * edge ** 6
    color.push(occlusion, occlusion, occlusion)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(color, 3))
  const map = texture(sandMap)
  const sand = new Mesh(
    geometry,
    new MeshStandardMaterial({
      map,
      bumpMap: map,
      bumpScale: 0.8,
      roughness: 0.88,
      vertexColors: true,
      shadowSide: DoubleSide,
    }),
  )
  sand.receiveShadow = sand.castShadow = true
  // Larger, angular flecks sit just above the fine surface. Precompute
  // their two elevations to follow the same stroke as the terrain.
  const rand = randomSource(225)
  const crystals = Array.from({ length: 1400 }, () => {
    const a = rand() * Math.PI * 2,
      r = 128 * Math.sqrt(rand())
    const x = r * Math.sin(a),
      y = r * Math.cos(a)
    return [x, -y, mound(x, y, 0), 0.49 + rand() * 0.69, rand() * 0.86]
  })
  const loose = particles(crystals)
  const matrices = loose.instanceMatrix
  // Element 14 is the Z translation in a column-major instance matrix.
  const heights = crystals.map(([x, y, z], i) => [matrices.getComponent(i, 14), mound(x, -y, 1) - z])
  function scoop(amount: number) {
    if (sand.morphTargetInfluences![0] === amount) return
    sand.morphTargetInfluences![0] = amount
    heights.forEach(([z, delta], i) => {
      matrices.setComponent(i, 14, z + amount * delta)
    })
    matrices.needsUpdate = true
  }
  group.add(sand, loose)
  return { group, scoop }
}

function scatter() {
  const rand = randomSource(156)
  const grains: number[][] = []
  function sprinkle(x: number, y: number, z = 0) {
    grains.push([x, y, z, 0.43 + 1.03 * rand() ** 2, rand()])
  }
  for (let i = 0; i < 2100; i++) {
    const a = -0.52 + 2.86 * rand()
    const r = bowl.radius + 6 + 116 * rand() ** 2 + 16 * Math.sin(a * 5)
    const x = bowl.x + r * Math.cos(a),
      y = bowl.y + r * Math.sin(a)
    if (y < top - 53) sprinkle(x, y)
  }
  // Strays caught on the inside ledge, clear of the exposed pane.
  for (const [i, [x, y, length]] of corners.entries()) {
    const a = (i * Math.PI) / 2
    for (let j = 0; j < 210; j++) {
      const along = (j < 158 ? 130 : length) * rand() ** 2
      const u = rand() < 0.5 ? along : length - along
      const d = 2 + 7 * rand()
      sprinkle(x + u * Math.cos(a) + d * Math.sin(a), y + u * Math.sin(a) - d * Math.cos(a), 26 + d * 0.69)
    }
  }
  for (let i = 0; i < 870; i++) {
    const t = rand() ** 2
    const x = 220 + 550 * t + (rand() - rand()) * 170
    const y = frameHeight - 182 + 115 * t - 81 * t * t + (rand() - rand()) * (18 + 129 * rand() ** 3)
    if (y > frameHeight - top + 53) sprinkle(x, y)
    if (i % 8 === 0) sprinkle(rand() * frameWidth, frameHeight - rand() * 220)
  }
  return grains
}

export const grains = scatter()

function particles(points: number[][]) {
  const rand = randomSource(370)
  const mesh = new InstancedMesh(
    new IcosahedronGeometry(1),
    new MeshStandardMaterial({ roughness: 0.74 }),
    points.length,
  )
  const pose = new Object3D()
  const color = new Color()
  points.forEach(([x, y, z, r, tone], i) => {
    pose.position.set(x, -y, z + r * 0.7)
    pose.rotation.set(rand() * 3, rand() * 3, rand() * 3)
    pose.scale.set(r, r * 0.79, r * 1.28)
    pose.updateMatrix()
    mesh.setMatrixAt(i, pose.matrix)
    mesh.setColorAt(i, color.set('#ffcb7b').multiplyScalar(0.08 + tone ** 2))
  })
  mesh.receiveShadow = true
  return mesh
}

export function spills() {
  return particles(grains)
}

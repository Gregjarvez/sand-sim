import {
  Color,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
} from 'three'
import { bowlSurface, mound, shapeBowl, slide } from '../bowl.ts'
import { bowl, type Material } from '../film.ts'
import { height, randomSource, surface } from '../sand.ts'
import { contact, finish, texture, turn } from './model.ts'
import { corners, frameWidth, top, walnut } from './wood.ts'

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
  const details = new Float32Array(264 * 264)
  for (let y = 0; y < 264; y++) {
    for (let x = 0; x < 264; x++) {
      // Stagger the sample joins across the mound.
      const tile = Math.floor((y + 9 * Math.sin(x * 0.052) + 5 * Math.cos(x * 0.24)) / 34)
      const j = (7 + ((x + 193 + 73 * tile) % 198) + (24 + y - 34 * tile) * w) * 4
      const fleck = (grain[j] + grain[j + 1] + 17) / (mean[j / 4] + 17)
      details[y * 264 + x] = fleck + 0.18 * (rand() - rand())
    }
  }
  function image(r: number, g: number, b: number) {
    const layer = c.createImageData(264, 264)
    const d = layer.data
    for (let i = 0; i < d.length; i += 4) {
      const fleck = details[i / 4]
      const v = r * fleck
      d[i] = v
      d[i + 1] = g * fleck * (0.8 + 0.2 * fleck)
      d[i + 2] = b * fleck * (0.6 + 0.4 * fleck)
      d[i + 3] = 255
    }
    const result = surface(264, 264)
    result.putImageData(layer, 0, 0)
    return result.canvas
  }
  return { river: image(124, 79, 37), quartz: image(187, 161, 128), basalt: image(52, 51, 59) }
}
export const sandMaps = minerals()
export const grainTone = { river: '#ffcb7b', quartz: '#ffeacf', basalt: '#828494' }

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

  const geometry = bowlSurface()
  const map = texture(sandMaps.river)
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
  // Larger angular flecks roll over the much finer mineral texture.
  const rand = randomSource(225)
  const crystals = Array.from({ length: 2800 }, () => {
    const a = rand() * Math.PI * 2,
      r = 128 * Math.sqrt(rand())
    const x = r * Math.sin(a),
      y = r * Math.cos(a)
    return [x, -y, mound(x, y, 0), 0.49 + rand() * 0.69, rand() * 0.86]
  })
  const loose = particles(crystals)
  const matrices = loose.instanceMatrix
  const { position, uv } = geometry.attributes
  let previous = -1
  function scoop(amount: number, material: Material) {
    if (map.image !== sandMaps[material]) {
      map.image = sandMaps[material]
      map.needsUpdate = true
      loose.material.color.set(grainTone[material])
    }
    if (previous === amount) return
    previous = amount
    shapeBowl(sand, amount)
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i)
      const shift = slide(x, y, amount)
      uv.setXY(i, 0.5 + (x - 0.63 * shift.x) / 264, 0.5 + (y - 0.63 * shift.y) / 264)
    }
    uv.needsUpdate = true
    crystals.forEach(([x, y, , size, salt], i) => {
      const delta = slide(x, -y, amount, salt)
      const px = x + delta.x,
        py = -y + delta.y
      matrices.setComponent(i, 12, px)
      matrices.setComponent(i, 13, py)
      matrices.setComponent(i, 14, mound(px, py, amount) + size * 0.7 + delta.hop)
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
  // Grains brushed off the near rail, where the hand leaves the tray.
  const foot = top + height
  for (let i = 0; i < 870; i++) {
    const t = rand() ** 2
    const x = (220 + 550 * t + (rand() - rand()) * 170) * (frameWidth / 1080)
    const y = foot + 98 + 115 * t - 81 * t * t + (rand() - rand()) * (18 + 129 * rand() ** 3)
    if (y > foot + 53) sprinkle(x, y)
    if (i % 8 === 0) sprinkle(rand() * frameWidth, foot + 280 - rand() * 220)
  }
  return grains
}

export const grains = scatter()

function particles(points: number[][]) {
  const rand = randomSource(370)
  const mesh = new InstancedMesh(
    new IcosahedronGeometry(1),
    new MeshStandardMaterial({ color: grainTone.river, roughness: 0.74 }),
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
    mesh.setColorAt(i, color.setScalar(0.08 + tone ** 2))
  })
  mesh.receiveShadow = true
  return mesh
}

export function spills() {
  return particles(grains)
}

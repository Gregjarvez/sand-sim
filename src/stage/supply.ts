import {
  CircleGeometry,
  Color,
  Shape,
  ShapeGeometry,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
} from 'three'
import { bowlSurface, mound, shapeBowl, slide } from './bowl.ts'
import { dishRadius, bowlAt, turntable, order, type Bowls } from '../tools/reservoir.ts'
import { layerOrder, pigment } from '../sand/mineral.ts'
import { bowl, materials, left, top as glassTop, type Material } from '../tools/film.ts'
import { height, randomSource, surface } from '../sand/sand.ts'
import { contact, finish, texture, turn } from './model.ts'
import { corners, frameWidth, top, timber, walnut } from './wood.ts'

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
  return (kind: Material) => image(...pigment[kind])
}
let mapBuilder: ((kind: Material) => HTMLCanvasElement) | undefined
const cachedMaps: Partial<Record<Material, HTMLCanvasElement>> = {}
export const sandMaps = new Proxy(cachedMaps as Record<Material, HTMLCanvasElement>, {
  get(target, prop) {
    if (typeof prop !== 'string' || !layerOrder.includes(prop as Material)) return undefined
    const kind = prop as Material
    return (target[kind] ??= (mapBuilder ??= minerals())(kind))
  },
})
export const grainTone = {
  river: '#ffcb7b', quartz: '#ffeacf', basalt: '#828494',
  ivory: '#ffe9ab', marble: '#fffefa', desert: '#f39854', coral: '#ffa997', garnet: '#c85349',
  gravel: '#bba597', starry: '#9296e7',
}

export function supplyBowl(small = false) {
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

  const geometry = bowlSurface(small)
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
  const crystals = Array.from({ length: small ? 360 : 2800 }, () => {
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

// The engraved dial moves with the pottery. At the pickup point each
// label reads upright from the glass side of the table.
export function dial() {
  const r = turntable.radius
  const c = surface(4 * r, 4 * r)
  c.scale(2, 2)
  c.drawImage(timber.boards, 0, 0, 700, 600, 0, 0, r * 2, r * 2)
  c.translate(r, r)
  c.fillStyle = 'rgba(48, 18, 7, .48)'
  c.fillRect(-r, -r, r * 2, r * 2)
  c.strokeStyle = '#c09355'
  for (const radius of [48, 82, 86, 129, 239, 248]) {
    c.lineWidth = radius === 248 ? 6 : 1.5
    c.beginPath()
    c.arc(0, 0, radius, 0, Math.PI * 2)
    c.stroke()
  }
  c.fillStyle = '#f5ce84'
  for (let i = 0; i < 100; i++) {
    c.fillRect(-0.8, 239, 1.6, i % 5 ? 3 : 7)
    c.rotate(Math.PI / 50)
  }
  c.font = 'bold 10px sans-serif'
  c.textAlign = 'center'
  for (const kind of order) {
    const { x, y } = bowlAt(kind)
    c.save()
    c.rotate(-Math.atan2(x - turntable.x, y - turntable.y))
    c.fillText(materials[kind], 0, 111, 59)
    c.restore()
  }
  return c.canvas
}

export function supplyTurntable() {
  const group = new Group()
  group.position.set(left + turntable.x, -glassTop - turntable.y, 0)
  const rotor = new Group()
  group.add(rotor)
  const brass = finish('#d4a05c', 0.29, 0.65)
  const enamel = finish('#302522', 0.38, 0.24)
  const r = turntable.radius
  contact(group, r)
  turn(group, [[r - 12, 0], [r - 8, 3], [r - 8, 7], [0, 7]], enamel)
  turn(rotor, [[r - 6, 7], [r, 9], [r, 13], [r - 2, 15]], brass)
  const face = new Mesh(new CircleGeometry(r - 2, 160), new MeshStandardMaterial({ map: texture(dial()), roughness: 0.52 }))
  face.position.z = 15
  face.receiveShadow = true
  rotor.add(face)
  turn(group, [[44, 15], [44, 20], [40, 24], [0, 24]], brass)
  turn(group, [[37, 24], [35, 28], [0, 28]], enamel)
  turn(group, [[17, 28], [16, 34], [12, 36], [0, 36]], brass)
  for (let i = 0; i < 6; i++) {
    const bolt = turn(group, [[3, 28], [2, 30], [0, 30]], brass)
    bolt.position.set(28 * Math.sin(i * Math.PI / 3), 28 * Math.cos(i * Math.PI / 3), 0)
  }
  const pointer = new Shape()
  pointer.moveTo(-14, -r - 16)
  pointer.lineTo(14, -r - 16)
  pointer.lineTo(0, -r + 12)
  const index = new Mesh(new ShapeGeometry(pointer), brass)
  index.position.z = 17
  group.add(index)
  const dishes = layerOrder.map(kind => {
    const dish = supplyBowl(true)
    const { x, y } = bowlAt(kind)
    dish.group.position.set(x - turntable.x, turntable.y - y, 15)
    dish.group.scale.setScalar(dishRadius / 150)
    rotor.add(dish.group)
    return dish
  })
  function update(bowls?: Bowls) {
    group.visible = !!bowls
    if (!bowls) return
    rotor.rotation.z = bowls.angle
    layerOrder.forEach((kind, i) => dishes[i].scoop(bowls.levels[kind], kind))
  }
  return { group, update }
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
      sprinkle(x + u * Math.cos(a) + d * Math.sin(a), y + u * Math.sin(a) - d * Math.cos(a), 12 + d * 0.3)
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

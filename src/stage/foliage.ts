import {
  CatmullRomCurve3,
  DoubleSide,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SphereGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { shiftDown } from '../tools/film.ts'
import { randomSource, surface } from '../sand/sand.ts'
import { finish, texture } from './model.ts'
import { frameWidth } from './wood.ts'

// Screen-space nodes and their clearance above the boards. Side shoots and
// leaves start on an existing node, and flex about their point of attachment.
export const twigs = [
  [
    [1090, -4, 8],
    [1018, 29, 16],
    [944, 65, 18],
    [867, 93, 11],
    [789, 121, 12],
    [719, 139, 17],
    [651, 145, 24],
  ],
  [
    [944, 65, 18],
    [909, 43, 24],
    [862, 24, 19],
    [808, 13, 15],
  ],
  [
    [867, 93, 11],
    [815, 80, 26],
    [748, 72, 37],
    [693, 80, 27],
  ],
  [
    [1018, 29, 16],
    [1002, 83, 25],
    [969, 121, 14],
    [926, 144, 18],
  ],
  [
    [867, 93, 11],
    [868, 78, 34],
  ],
  [
    [862, 24, 19],
    [851, 34, 30],
  ],
]

// Shoot, node, tip and full width.
export const blades = [
  [0, 6, 541, 164, 26],
  [0, 5, 631, 117, 25],
  [0, 5, 636, 205, 27],
  [0, 4, 763, 215, 32],
  [0, 4, 699, 166, 20],
  [0, 3, 794, 171, 29],
  [0, 3, 865, 199, 31],
  [0, 2, 882, 137, 22],
  [0, 1, 987, -54, 28],
  [1, 1, 900, -57, 24],
  [1, 1, 823, 62, 23],
  [1, 2, 774, -14, 36],
  [1, 3, 726, 39, 21],
  [2, 1, 731, 59, 18],
  [2, 2, 654, 25, 24],
  [2, 3, 585, 49, 20],
  [2, 3, 600, 104, 22],
  [3, 1, 1090, 114, 28],
  [3, 1, 962, -4, 25],
  [3, 2, 1034, 191, 27],
  [3, 2, 951, 57, 24],
  [3, 3, 888, 211, 34],
  [3, 3, 960, 196, 20],
]
export const olives = [
  [882, 89, 28],
  [868, 78, 34],
  [983, 118, 23],
  [851, 34, 30],
]
export const greens = ['#819d67', '#517044', '#9aae91', '#6c8550', '#a4b99f', '#486c43']

function veins() {
  const rand = randomSource(39)
  const c = surface(192, 64)
  const gradient = c.createLinearGradient(0, 0, 0, 64)
  gradient.addColorStop(0, '#f4f2cf')
  gradient.addColorStop(0.07, '#d9e0be')
  gradient.addColorStop(0.48, '#b5b99f')
  gradient.addColorStop(0.5, '#fff8d1')
  gradient.addColorStop(0.53, '#e4ead7')
  gradient.addColorStop(0.96, '#d0d1b6')
  gradient.addColorStop(1, '#fff2c0')
  c.fillStyle = gradient
  c.fillRect(0, 0, 192, 64)
  for (let i = 0; i < 36; i++) {
    const x = i * 5 + rand() * 4
    const side = i % 2 ? 1 : -1
    c.strokeStyle = '#ffffe344'
    c.lineWidth = 0.9
    c.beginPath()
    c.moveTo(x, 32)
    c.quadraticCurveTo(x + 13, 32 + 20 * side, x + 42, 32 + 31 * side)
    c.stroke()
  }
  for (let i = 0; i < 5800; i++) {
    c.fillStyle = rand() < 0.5 ? '#fdfdc632' : '#2b361126'
    c.fillRect(rand() * 192, rand() * 64, 1.5, 1)
  }
  return texture(c.canvas)
}

export function sway(time: number) {
  return 0.006 * Math.sin(1.57 * time) + 0.004 * Math.sin(0.7 * time + 1.1)
}

export function foliage() {
  const group = new Group()
  // The sprig reaches in from the right edge of the plate.
  group.position.set(frameWidth, -shiftDown, 0)
  const rand = randomSource(881)
  const bark = finish('#9b7249', 0.83)
  const olive = finish('#5b5f27', 0.38)
  const map = veins()
  const local = ([x, y, z]: number[]) => new Vector3(x - 1080, -y, z)
  twigs.forEach((path, i) => {
    const curve = new CatmullRomCurve3(path.map(local))
    const stem = new Mesh(new TubeGeometry(curve, 40, i ? 1.23 : 2.3, 8), bark)
    stem.castShadow = stem.receiveShadow = true
    group.add(stem)
  })
  const leaves = blades.map(([branch, node, x, y, width]) => {
    const base = twigs[branch][node]
    const dx = x - base[0],
      dy = base[1] - y
    const length = Math.hypot(dx, dy)
    const bow = (rand() - 0.5) * 13
    const twist = (rand() - 0.5) * width
    const tip = 5 + 29 * rand() - base[2]
    const arch = 8 + 19 * rand()
    const geometry = new PlaneGeometry(1, 1, 24, 10)
    const { uv, position } = geometry.attributes
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i),
        v = uv.getY(i) - 0.5
      const curve = Math.sin(Math.PI * u)
      const w = Math.min(1, u * 6) * curve ** 0.89 * (1 + 0.12 * Math.sin(u * 7)) * (0.96 + 0.08 * rand())
      const roll = (v * twist * (2.1 * u - 0.75) + Math.abs(v) * 5) * w
      position.setXYZ(i, u * length, v * w * width + curve * bow, tip * u + arch * curve + roll)
    }
    geometry.computeVertexNormals()
    const color = greens[Math.floor(rand() * greens.length)]
    const leaf = new Mesh(
      geometry,
      new MeshStandardMaterial({
        color,
        map,
        bumpMap: map,
        bumpScale: 0.59,
        roughness: 0.55,
        shadowSide: DoubleSide,
      }),
    )
    leaf.castShadow = leaf.receiveShadow = true
    leaf.position.copy(local(base))
    leaf.rotation.order = 'ZYX'
    leaf.rotation.z = Math.atan2(dy, dx)
    group.add(leaf)
    return leaf
  })
  for (const [x, y, z] of olives) {
    const fruit = new Mesh(new SphereGeometry(10, 24, 16), olive)
    fruit.scale.set(0.93, 1.4, 0.91)
    fruit.position.copy(local([x, y, z]))
    fruit.rotation.z = rand() - 0.55
    fruit.castShadow = fruit.receiveShadow = true
    group.add(fruit)
  }
  function move(t: number) {
    group.rotation.z = sway(t)
    leaves.forEach((leaf, i) => {
      leaf.rotation.x = 0.064 * Math.sin(1.8 * t + i)
      leaf.rotation.y = 0.023 * Math.sin(1.1 * t + i * 2)
    })
  }
  return { group, move }
}

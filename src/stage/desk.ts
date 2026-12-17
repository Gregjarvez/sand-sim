import { CylinderGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, PlaneGeometry } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { randomSource, surface } from '../sand/sand.ts'
import { contact, finish, texture, turn } from './model.ts'
import { foliage } from './foliage.ts'

function notebook() {
  const book = new Group()
  book.position.set(205, -1985, 0)
  book.rotation.z = 0.27
  function layer(w: number, h: number, depth: number, z: number, colour: string) {
    const mesh = new Mesh(new RoundedBoxGeometry(w, h, depth, 3, 6), finish(colour, 0.79))
    mesh.position.z = z
    mesh.castShadow = mesh.receiveShadow = true
    book.add(mesh)
    return mesh
  }
  layer(453, 586, 12, 6, '#995b33')
  layer(438, 572, 33, 28, '#fff4d9')
  layer(453, 586, 12, 50, '#c79361')
  layer(17, 589, 6, 57, '#8d5737').position.x = 167
  const pencil = new Group()
  pencil.position.set(-37, 48, 67)
  pencil.rotation.z = -0.37
  for (const [r, end, length, y, color] of [
    [10, 10, 347, 0, '#c97e26'],
    [1.9, 10, 39, 193, '#fee1ab'],
    [0, 1.9, 8, 216, '#24201d'],
  ] as const) {
    const part = new Mesh(new CylinderGeometry(r, end, length, 6), new MeshStandardMaterial({ color }))
    part.position.y = y
    part.castShadow = true
    pencil.add(part)
  }
  book.add(pencil)
  return book
}

// A folded linen corner with woven blue stripes and an uneven hem.
function linen() {
  const c = surface(540, 650)
  const rand = randomSource(185)
  c.fillStyle = '#ddd1b8'
  c.fillRect(0, 0, 540, 650)
  c.fillStyle = '#505c67'
  for (const [x, w] of [
    [39, 5],
    [50, 16],
    [73, 5],
  ])
    c.fillRect(x, 0, w, 650)
  for (let i = 0; i < 650; i++) {
    c.fillStyle = rand() < 0.5 ? '#fff7e225' : '#49362125'
    c.fillRect(i, 0, 1, 650)
    c.fillRect(0, i, 540, 1)
  }
  const map = texture(c.canvas)
  const fabric = new MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.55, roughness: 1, side: DoubleSide })
  const geometry = new PlaneGeometry(540, 650, 90, 90)
  const p = geometry.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i)
    const fold = Math.sin(0.033 * x + Math.sin(y * 0.018)) + 0.5 * Math.cos(0.056 * x + y * 0.014)
    const edge = Math.min(270 - Math.abs(x), 325 - Math.abs(y))
    p.setXYZ(
      i,
      x + 8 * Math.sin(y * 0.019),
      y + 5 * fold,
      // The hem rests on the wood.
      Math.max(-5, 24 + 11 * fold + 5 * Math.sin(0.043 * y) - 15 * Math.exp(-edge / 7)),
    )
  }
  geometry.computeVertexNormals()
  const cloth = new Mesh(geometry, fabric)
  cloth.castShadow = cloth.receiveShadow = true
  cloth.rotation.z = -0.37
  // Beside the controls, clear of the robot's hand on the last knob.
  cloth.position.set(1464, -2149, 6)
  return cloth
}

function plant() {
  const plant = new Group()
  // The longest branch grows away from the elbow, which swings past here
  // when it bends to the left.
  plant.position.set(-47, 78, 0)
  plant.rotation.z = (-2 * Math.PI) / 3
  contact(plant, 132)
  turn(
    plant,
    [
      [85, 1],
      [111, 11],
      [129, 135],
      [127, 144],
      [118, 145],
      [112, 122],
    ],
    finish('#e4d4b6', 0.67),
  )
  turn(
    plant,
    [
      [115, 122],
      [0, 122],
    ],
    finish('#412410', 1),
  )
  for (const a of [-0.7, 0.9, 2.63]) {
    const branch = foliage().group
    branch.position.set(0, 0, 130)
    branch.rotation.set(0, 0.34, a, 'ZYX')
    branch.scale.set(0.69, 1.05, 1)
    plant.add(branch)
  }
  return plant
}

export function deskProps() {
  const morning = new Group()
  morning.add(plant(), linen())
  return { morning, rain: notebook() }
}

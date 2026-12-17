import {
  BufferGeometry,
  CanvasTexture,
  EquirectangularReflectionMapping,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector2,
} from 'three'
import { randomSource, surface } from '../sand/sand.ts'
import { corners, frameHeight, frameWidth, railWidth, timber } from './wood.ts'

export function texture(image: HTMLCanvasElement) {
  const map = new CanvasTexture(image)
  map.colorSpace = SRGBColorSpace
  return map
}

// Softbox, window and bounced light from the luminous pane. A small studio
// probe gives even the narrow glaze and metal edges something to reflect.
export function studio() {
  const c = surface(256, 128)
  c.fillStyle = '#1a1112'
  c.fillRect(0, 0, 256, 128)
  c.fillStyle = '#6c6a6c'
  c.fillRect(0, 16, 256, 64)
  c.fillStyle = '#312325'
  c.fillRect(8, 23, 86, 54)
  c.fillStyle = '#fff4db'
  for (const x of [18, 35, 52]) c.fillRect(x, 29, 15, 34)
  c.fillStyle = '#ffd396'
  c.fillRect(121, 23, 6, 62)
  c.fillRect(160, 74, 78, 24)
  c.fillStyle = '#fffaf1'
  c.fillRect(179, 51, 5, 12)
  c.fillRect(185, 51, 4, 12)
  const map = texture(c.canvas)
  map.mapping = EquirectangularReflectionMapping
  return map
}

export function turn(parent: Group, profile: number[][], material: Material, wobble = 0) {
  const geometry = new LatheGeometry(
    profile.map(([r, z]) => new Vector2(r, z)),
    160,
  )
  geometry.rotateX(Math.PI / 2)
  const pos = geometry.attributes.position
  for (let i = 0; i < pos.count && wobble; i++) {
    if (profile[i % profile.length][0] === 0) continue
    const a = geometry.attributes.uv.getX(i) * 2 * Math.PI
    const dr = wobble * (Math.sin(3 * a) + 0.35 * Math.cos(7 * a) + 0.13 * Math.sin(16 * a))
    pos.setX(i, pos.getX(i) + dr * Math.sin(a))
    pos.setY(i, pos.getY(i) - dr * Math.cos(a))
    pos.setZ(i, pos.getZ(i) + wobble * Math.sin(5 * a))
  }
  const mesh = new Mesh(geometry, material)
  mesh.castShadow = mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

// Fired clay and oxidised metal have small pits, streaks of mineral colour
// and concentric tool marks that follow the wheel, in the vessel's own UVs.
function throwingMarks() {
  const rand = randomSource(347)
  const c = surface(768, 144)
  const image = c.createImageData(c.canvas.width, c.canvas.height)
  const d = image.data
  for (let y = 0; y < c.canvas.height; y++) {
    const ridge = 6 * Math.sin(y * 0.74) + 9 * rand()
    for (let x = 0; x < c.canvas.width; x++) {
      const i = (y * c.canvas.width + x) * 4
      const fleck = rand() < 0.013 ? -115 : rand() < 0.018 ? 55 : 0
      const glaze = 205 + 43 * (rand() - rand()) + ridge + 11 * Math.sin(0.13 * x + Math.sin(y / 6)) + fleck
      d[i] = glaze
      d[i + 1] = glaze - 3
      d[i + 2] = glaze - 8
      d[i + 3] = 255
    }
  }
  c.putImageData(image, 0, 0)
  return c.canvas
}
const marks = throwingMarks()

export function finish(color: string, roughness: number, metalness = 0, glaze = 0) {
  const map = texture(marks)
  const parameters = { color, map, bumpMap: map, bumpScale: 0.26, roughness, metalness }
  return glaze
    ? new MeshPhysicalMaterial({ ...parameters, clearcoat: glaze, clearcoatRoughness: 0.16 })
    : new MeshStandardMaterial(parameters)
}

export function contact(parent: Group, radius: number, opacity = 0.9, z = 0.2) {
  const c = surface(128, 128)
  const falloff = c.createRadialGradient(64, 64, 0, 64, 64, 64)
  falloff.addColorStop(0, '#0e0603')
  falloff.addColorStop(0.61, '#0e0603fc')
  falloff.addColorStop(0.78, '#0e0603ad')
  falloff.addColorStop(1, '#0e060300')
  c.fillStyle = falloff
  c.fillRect(0, 0, 128, 128)
  const shade = new Mesh(
    new PlaneGeometry(radius * 2.6, radius * 2.6),
    new MeshBasicMaterial({ map: texture(c.canvas), transparent: true, opacity, depthWrite: false }),
  )
  shade.position.set(4, -6, z)
  parent.add(shade)
}

// Cross section in pixels from the glass outwards. The rolled inner lip,
// recessed groove, worn face and raised outside edge are all separate
// facets. The face is low enough for the head to work right up to the edge
// of the glass with its jaws and shutter rod over the frame.
export const railFace = 15.5
const moulding = [
  [0, 11],
  [2, 12.5],
  [8, 14],
  [10, 15.2],
  [11, 14.4],
  [12, 15],
  [15, railFace],
  [40, railFace],
  [43, 24],
  [45, 26.5],
  [48, 26.5],
  [50, 25],
  [railWidth, 22],
  [railWidth, 0],
]

// The inside wall of the tray is hidden from directly overhead. A camera
// at an angle looks under the lip and needs it.
export function rails(wall = false) {
  const profile = wall ? [[0, 0], ...moulding] : moulding
  return corners.map(([x, y, length], side) => {
    const positions = [],
      uv = [],
      indices = []
    const span = length + 2 * railWidth
    for (const [d, z] of profile) {
      const i = positions.length / 3
      positions.push(-d, d, z, length + d, d, z)
      uv.push((railWidth - d) / span, d / railWidth, 1 - (railWidth - d) / span, d / railWidth)
      if (i) indices.push(i - 2, i - 1, i, i, i - 1, i + 1)
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const map = texture(timber.rails[side])
    const rail = new Mesh(
      geometry,
      new MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.68, roughness: 0.48 }),
    )
    rail.position.set(x, -y, 0)
    rail.rotation.z = (-side * Math.PI) / 2
    rail.receiveShadow = true
    return rail
  })
}

export function bench() {
  const table = new Group()
  const map = texture(timber.boards)
  const wood = new MeshStandardMaterial({ map, bumpMap: map, bumpScale: 2.5, roughness: 0.78 })
  wood.color.setRGB(1.15, 1.22, 1.35)
  const desk = new Mesh(new PlaneGeometry(frameWidth, frameHeight), wood)
  desk.position.set(frameWidth / 2, -frameHeight / 2, 0)
  desk.receiveShadow = true
  const frame = rails()
  table.add(desk, ...frame)
  return { table, frame, map }
}

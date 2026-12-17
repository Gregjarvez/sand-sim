import {
  BoxGeometry,
  CatmullRomCurve3,
  CircleGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type Material as Surface,
} from 'three'
import type { Material } from '../sand/material.ts'
import { blade, reach, travel, type Rig } from '../robot/machine.ts'
import { height, width } from '../sand/sand.ts'
import { texture, railFace } from './model.ts'
import { sandMaps } from './supply.ts'
import { left, railWidth, top } from './wood.ts'

// Heights above the glass, in table pixels. The bridge clears the candle
// flame and the rim of the bowl.
const railZ = 49
const beam = { bottom: 198, top: 238, width: 34 }

// The parts are built in the frame of the glass: x along the rails, y
// towards the far side and z up.
export function machine() {
  const group = new Group()
  group.position.set(left, -top, 0)
  const brass = new MeshStandardMaterial({ color: '#c79a55', metalness: 0.9, roughness: 0.3 })
  const steel = new MeshStandardMaterial({ color: '#8d8f96', metalness: 0.95, roughness: 0.24 })
  const anodised = new MeshStandardMaterial({ color: '#17181c', metalness: 0.55, roughness: 0.42 })
  const rubber = new MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.8 })
  const silicone = new MeshStandardMaterial({ color: '#ece6d8', roughness: 0.62, emissive: '#2a1c0c' })
  const lamp = new MeshStandardMaterial({ color: '#2a1606', emissive: '#ff9a2e', emissiveIntensity: 2.4 })

  function add(parent: Group, mesh: Mesh, x: number, y: number, z: number) {
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  const box = (
    parent: Group,
    material: Surface,
    w: number,
    d: number,
    h: number,
    x: number,
    y: number,
    z: number,
  ) => add(parent, new Mesh(new BoxGeometry(w, d, h), material), x, y, z)
  // Cylinders stand on the table unless they are laid along an axis.
  function rod(parent: Group, material: Surface, radius: number, length: number, axis: 'x' | 'y' | 'z') {
    const geometry = new CylinderGeometry(radius, radius, length, 28)
    if (axis === 'x') geometry.rotateZ(Math.PI / 2)
    if (axis === 'z') geometry.rotateX(Math.PI / 2)
    return (x: number, y: number, z: number) => add(parent, new Mesh(geometry, material), x, y, z)
  }

  // Two polished rails stand on brass feet along the long sides of the frame.
  const span = travel.right - travel.left + 200
  const middle = (travel.left + travel.right) / 2
  const sides = [railWidth / 2, -height - railWidth / 2]
  for (const y of sides) {
    rod(group, steel, 6.5, span, 'x')(middle, y, railZ)
    for (let x = travel.left - 86; x <= travel.right + 90; x += (span - 28) / 6) {
      box(group, brass, 26, 28, railZ - railFace + 1, x, y, (railZ + railFace - 1) / 2)
    }
    for (const x of [travel.left - 100, travel.right + 100]) rod(group, brass, 11, 9, 'x')(x, y, railZ)
  }

  // The bridge: a truck on each rail, two uprights and the beam between
  // them, which runs on beyond the far rail to reach the bowl.
  const bridge = new Group()
  group.add(bridge)
  for (const y of sides) {
    box(bridge, anodised, 92, 40, 30, 0, y, railZ + 4)
    for (const x of [-30, 30]) rod(bridge, brass, 9, 44, 'y')(x, y, railZ + 3)
    box(bridge, anodised, 30, 14, beam.bottom - railZ - 12, 0, y, (beam.bottom + railZ + 16) / 2)
    box(bridge, brass, 34, 18, 5, 0, y, beam.bottom - 2)
  }
  const far = -travel.far + 44,
    near = -travel.near - 54
  box(
    bridge,
    anodised,
    beam.width,
    far - near,
    beam.top - beam.bottom,
    0,
    (far + near) / 2,
    (beam.top + beam.bottom) / 2,
  )
  // A ground steel way along each side of the beam and a belt on top.
  for (const x of [-beam.width / 2 - 1, beam.width / 2 + 1]) {
    box(bridge, steel, 3, far - near - 30, 9, x, (far + near) / 2, beam.top - 12)
  }
  box(bridge, rubber, 9, far - near - 40, 2.4, 0, (far + near) / 2, beam.top + 1.2)
  box(bridge, brass, beam.width + 6, 7, beam.top - beam.bottom + 6, 0, far, (beam.top + beam.bottom) / 2)
  // The motor sits at the near end, with a brass pulley for the belt.
  box(bridge, anodised, 66, 66, 78, 0, near - 12, beam.bottom + 34)
  rod(bridge, brass, 15, 9, 'z')(0, near - 12, beam.bottom + 78)
  rod(bridge, steel, 4, 16, 'z')(0, near - 12, beam.bottom + 84)
  // The motor takes its power from the truck, so no cable drags across
  // whatever lies in front of the tray.
  const lead = new CatmullRomCurve3([
    new Vector3(28, near - 30, beam.bottom + 40),
    new Vector3(52, near - 46, beam.bottom + 10),
    new Vector3(58, near - 28, 140),
    new Vector3(50, near + 30, 88),
    new Vector3(34, sides[1] - 8, railZ + 16),
  ])
  const cable = add(bridge, new Mesh(new TubeGeometry(lead, 60, 5, 10), rubber), 0, 0, 0)

  // The carriage wraps the beam. An arm on the left carries the blade
  // and one on the right carries the dipper.
  const carriage = new Group()
  bridge.add(carriage)
  // It sits on the beam like a saddle. Nothing hangs below the beam near
  // its centre line, where the uprights pass at each end of the travel.
  const saddle = beam.top + 16 - (beam.bottom + 4)
  box(carriage, anodised, 82, 124, saddle, 0, 0, beam.bottom + 4 + saddle / 2)
  box(carriage, brass, 86, 8, saddle + 4, 0, 62, beam.bottom + 4 + saddle / 2)
  box(carriage, brass, 86, 8, saddle + 4, 0, -62, beam.bottom + 4 + saddle / 2)
  for (const [x, y] of [
    [-30, 44],
    [30, 44],
    [-30, -44],
    [30, -44],
  ]) {
    rod(carriage, steel, 4, 3, 'z')(x, y, beam.top + 15)
  }
  add(carriage, new Mesh(new SphereGeometry(3.2, 12, 8), lamp), 26, -20, beam.top + 14)
  for (const side of [-1, 1])
    box(carriage, anodised, reach - 20, 30, 18, side * (41 + (reach - 20) / 2), 0, beam.bottom + 16)
  rod(carriage, anodised, 19, 66, 'z')(-reach, 0, beam.bottom + 4)
  rod(carriage, brass, 21, 5, 'z')(-reach, 0, beam.bottom - 30)
  box(carriage, steel, 9, 9, 250, reach + 44, 0, 190)
  box(carriage, anodised, 20, 26, 18, reach + 32, 0, beam.bottom + 16)

  // The spindle slides through its housing as the blade lifts and turns.
  const tool = new Group()
  tool.position.x = -reach
  carriage.add(tool)
  rod(tool, steel, 6.5, 250, 'z')(0, 0, 54 + 125)
  box(tool, brass, blade + 12, 13, 15, 0, 0, 47)
  rod(tool, brass, 11, 18, 'z')(0, 0, 60)
  box(tool, silicone, blade, 5, 42, 0, 0, 21)

  // The dipper: a spun funnel with a short spout, on its own slide.
  const dipper = new Group()
  dipper.position.x = reach
  carriage.add(dipper)
  const funnel = new LatheGeometry(
    [
      [5, 0],
      [6.5, 2],
      [7, 26],
      [34, 74],
      [36, 80],
      [34.5, 80],
      [5.5, 27],
      [5, 0],
    ].map(([r, z]) => new Vector2(r, z)),
    48,
  ).rotateX(Math.PI / 2)
  const cup = new MeshStandardMaterial({ color: '#c79a55', metalness: 0.9, roughness: 0.3, side: DoubleSide })
  add(dipper, new Mesh(funnel, cup), 0, 0, 0)
  box(dipper, brass, 22, 16, 12, 40, 0, 62)
  const grainMap = texture(sandMaps.river)
  // Shade, but do not tint, the already coloured sand texture.
  const sand = new MeshStandardMaterial({ map: grainMap, roughness: 0.9 })
  sand.color.setScalar(0.9)
  const load = add(dipper, new Mesh(new CircleGeometry(1, 40), sand), 0, 0, 0)
  load.castShadow = false

  // Name the moving parts for the collision check.
  for (const [name, part] of Object.entries({ rails: group, bridge, cable, carriage, blade: tool, dipper })) part.name = name

  let previous: Material | undefined
  // Held is the share of a full dipper still on board, from 0 to 1.
  function move(rig: Rig, held: number, material: Material) {
    bridge.position.x = rig.bridge
    carriage.position.y = -rig.carriage
    tool.position.z = rig.lift
    tool.rotation.z = -rig.yaw
    dipper.position.z = rig.spout
    if (previous !== material) {
      previous = material
      grainMap.image = sandMaps[material]
      grainMap.needsUpdate = true
    }
    // The sand sinks down the cone as it runs out.
    load.visible = held > 0.004
    const level = 30 + 44 * Math.sqrt(Math.min(1, held))
    load.position.z = level
    load.scale.setScalar(6 + ((level - 26) * 28) / 48)
  }
  function dispose() {
    group.removeFromParent()
    const resources = new Set<{ dispose(): void }>([grainMap])
    group.traverse((node) => {
      if (node instanceof Mesh) {
        resources.add(node.geometry)
        resources.add(node.material)
      }
    })
    for (const resource of resources) resource.dispose()
  }
  // The footprint used for the soft shadows on the sand.
  return { group, move, dispose, beam, blade, width }
}

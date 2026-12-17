import { deskProps } from './desk.ts'
import { windowView } from './window.ts'
import type { Setting, Tray } from '../tools/film.ts'
import { finishRails, tableFinish } from './finishes.ts'
import {
  BackSide,
  BoxGeometry,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MirroredRepeatWrapping,
  PlaneGeometry,
} from 'three'
import { height, randomSource, surface, width } from '../sand/sand.ts'
import { rails, texture } from './model.ts'
import type { Room } from './scenery.ts'
import { scale } from '../tools/film.ts'
import { frameHeight, frameWidth, left, planks, railWidth, timber, top } from './wood.ts'

// The worktable around the overhead frame, in frame pixels with y down.
// The portrait camera sees beyond the relative crop of the overhead plate.
export const tabletop = {
  left: left - 2300,
  right: left + width + 2300,
  far: top - 3800,
  near: top + height + 3480,
  thickness: 84,
}
const tableHeight = 1790

// Plaster walls, seen far out of focus. A lamp on the far side of the room
// and the night in a window to the left give a low camera something to
// move against, without competing with the glass.
function plaster() {
  const rand = randomSource(5081)
  const c = surface(2048, 512)
  const wash = c.createLinearGradient(0, 0, 0, 512)
  wash.addColorStop(0, '#020101')
  wash.addColorStop(0.34, '#0b0706')
  wash.addColorStop(0.6, '#21140e')
  wash.addColorStop(0.78, '#150c08')
  wash.addColorStop(1, '#040202')
  c.fillStyle = wash
  c.fillRect(0, 0, 2048, 512)
  c.globalCompositeOperation = 'lighter'
  function glow(x: number, y: number, rx: number, ry: number, colour: string) {
    c.save()
    c.translate(x, y)
    c.scale(rx, ry)
    const light = c.createRadialGradient(0, 0, 0, 0, 0, 1)
    light.addColorStop(0, colour)
    light.addColorStop(1, '#0000')
    c.fillStyle = light
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }
  // The texture wraps once around the room, with the far wall in the middle.
  glow(1150, 322, 300, 160, '#8a451a9c')
  glow(1150, 336, 70, 50, '#ffb66a6e')
  glow(560, 270, 190, 210, '#1f305288')
  glow(1820, 310, 240, 130, '#55281372')
  // Small lamps and their reflections, as discs of confusion.
  for (let i = 0; i < 26; i++) {
    const x = 900 + 560 * rand(),
      y = 286 + 74 * rand() * rand()
    const r = 4 + 9 * rand()
    const disc = c.createRadialGradient(x, y, 0, x, y, r)
    const warm = rand() < 0.8
    const a = 0.1 + 0.26 * rand()
    disc.addColorStop(0, warm ? `rgba(255, 176, 96, ${a})` : `rgba(160, 190, 255, ${a * 0.7})`)
    disc.addColorStop(0.82, warm ? `rgba(255, 150, 70, ${a * 0.9})` : `rgba(130, 170, 255, ${a * 0.6})`)
    disc.addColorStop(1, '#0000')
    c.fillStyle = disc
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  c.globalCompositeOperation = 'source-over'
  for (let i = 0; i < 5200; i++) {
    c.fillStyle = rand() < 0.5 ? '#ffffff04' : '#00000014'
    c.fillRect(2048 * rand(), 512 * rand(), 1 + 3 * rand(), 1 + 2 * rand())
  }
  return c.canvas
}

// A soft, dark border that the tray leaves on the wood beneath it.
function touch() {
  const c = surface(256, 192)
  c.fillStyle = '#000'
  c.fillRect(0, 0, 256, 192)
  c.filter = 'blur(9px)'
  c.fillStyle = '#9a9a9a'
  c.fillRect(22, 22, 212, 148)
  c.filter = 'blur(3px)'
  c.fillStyle = '#ffffff'
  c.fillRect(30, 30, 196, 132)
  c.filter = 'none'
  return c.canvas
}

// Keep the overhead plate under the box and the shadow it throws to the
// lower right, and fade it into the boards laid around it.
function feather() {
  const c = surface(frameWidth / 4, frameHeight / 4)
  c.filter = 'blur(7px)'
  c.fillStyle = '#fff'
  const x = (left - railWidth - 34) / 4,
    y = (top - railWidth - 34) / 4
  c.fillRect(x, y, (width + 2 * railWidth + 124) / 4, (height + 2 * railWidth + 140) / 4)
  return c.canvas
}

export function room() {
  const group = new Group()
  const { thickness } = tabletop
  const x0 = tabletop.left,
    x1 = tabletop.right,
    y0 = tabletop.far,
    y1 = tabletop.near
  const w = x1 - x0,
    h = y1 - y0

  // Extend the boards in the wider shots without stretching the walnut
  // grain or allocating a second high-resolution photograph.
  const tileWidth = width + 1600,
    tileHeight = height + 2440
  const origin = { x: (x0 + x1 - tileWidth) / 2, y: (y0 + y1 - tileHeight) / 2 }
  const stock = planks(origin.x, origin.y, tileWidth, tileHeight, 0.5).canvas
  const map = texture(stock)
  map.wrapT = map.wrapS = MirroredRepeatWrapping
  map.repeat.set(w / tileWidth, h / tileHeight)
  map.offset.set((1 - map.repeat.x) / 2, (1 - map.repeat.y) / 2)
  map.anisotropy = 8
  const wood = new MeshStandardMaterial({ map, bumpMap: map, bumpScale: 2.5, roughness: 0.78, vertexColors: true })
  wood.color.setRGB(1.15, 1.22, 1.35)
  const boardsTop = new PlaneGeometry(w, h, 64, 80)
  const { position } = boardsTop.attributes
  const shade: number[] = []
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i) + (x0 + x1) / 2
    const y = (y0 + y1) / 2 - position.getY(i)
    // The lamps are trained on the lightbox. The far reaches of the table
    // fall into the darkness of the room.
    const dx = Math.max(0, left - 80 - x, x - left - width - 80) / 760
    const dy = Math.max(0, top - 330 - y, y - top - height - 150) / 560
    const light = 0.38 + 0.62 * Math.exp(-(dx * dx + dy * dy) * 1.4)
    shade.push(light, light, light)
  }
  boardsTop.setAttribute('color', new Float32BufferAttribute(shade, 3))
  const desk = new Mesh(boardsTop, wood)
  desk.position.set((x0 + x1) / 2, -(y0 + y1) / 2, -0.4)
  desk.receiveShadow = true

  // The plate from the overhead frame keeps its place under the lightbox,
  // with the shadow the box throws on it.
  const boards = texture(timber.boards)
  boards.anisotropy = 8
  const plate = new Mesh(
    new PlaneGeometry(frameWidth, frameHeight),
    new MeshStandardMaterial({
      map: boards,
      bumpMap: boards,
      bumpScale: 2.5,
      roughness: 0.78,
      alphaMap: texture(feather()),
      transparent: true,
    }),
  )
  plate.material.color.copy(wood.color)
  plate.position.set(frameWidth / 2, -frameHeight / 2, 0)
  plate.receiveShadow = true
  // Draw it before the contact shadows and the other glazes on the table.
  plate.renderOrder = -10
  group.add(plate)

  const dark = new MeshStandardMaterial({ color: '#150c08', roughness: 0.82 })
  const slab = new Mesh(new BoxGeometry(w, h, thickness), dark)
  slab.position.set(desk.position.x, desk.position.y, -thickness / 2 - 0.5)
  const frame = rails(true)
  group.add(desk, slab, ...frame)
  for (const x of [x0 + 120, x1 - 120]) {
    for (const y of [y0 + 120, y1 - 120]) {
      const leg = new Mesh(new BoxGeometry(130, 130, tableHeight), dark)
      leg.position.set(x, -y, -thickness - tableHeight / 2)
      group.add(leg)
    }
  }

  const floor = new Mesh(
    new PlaneGeometry(16000, 16000),
    new MeshStandardMaterial({ color: '#0d0907', roughness: 0.93 }),
  )
  floor.position.set(desk.position.x, desk.position.y, -thickness - tableHeight)
  const walls = new Mesh(
    new CylinderGeometry(6400, 6400, 6000, 48, 1, true),
    new MeshBasicMaterial({ map: texture(plaster()), side: BackSide }),
  )
  // The cylinder's axis is Y. Stand it on the floor.
  walls.rotation.x = Math.PI / 2
  walls.position.set(desk.position.x, desk.position.y, 3000 - thickness - tableHeight)
  walls.material.color.setRGB(1.8, 1.8, 1.8)
  const view = windowView()
  const props = deskProps()
  // Scanned wood for a photographed room, with the same falloff of light
  // towards the edges of the table.
  const scanned = new MeshStandardMaterial({ vertexColors: true })
  // The tray stands on the desk. Darken the wood around its foot.
  const contact = new Mesh(
    new PlaneGeometry(width + 2 * railWidth + 260, height + 2 * railWidth + 260),
    new MeshBasicMaterial({ color: '#0b0604', alphaMap: texture(touch()), transparent: true, opacity: 0.62, depthWrite: false }),
  )
  // Between the desk and the pane, so only the part beyond the rails shows.
  contact.position.set(left + width / 2 + 10, -top - height / 2 - 14, -0.2)
  contact.renderOrder = -5
  group.add(floor, walls, view.group, props.morning, props.rain, contact)
  let last: Setting | undefined
  let lastRoom: Room | undefined
  let finish: Tray | undefined
  function update(setting: Setting, tray: Tray, photographed?: Room) {
    if (tray !== finish) {
      finishRails(frame, tray)
      finish = tray
    }
    if (setting === last && photographed === lastRoom) return
    last = setting
    lastRoom = photographed
    view.update(setting)
    const real = !!photographed
    desk.material = real ? scanned : wood
    walls.visible = floor.visible = view.group.visible = plate.visible = !real
    contact.visible = real
    if (photographed) {
      const { desk: maps, look } = photographed
      const tile = look.deskSize * scale
      for (const t of Object.values(maps)) t.repeat.set(w / tile, h / tile)
      Object.assign(scanned, maps)
      scanned.color.setRGB(...look.deskTint)
      scanned.roughness = look.deskRoughness
      scanned.normalScale.setScalar(0.55)
      scanned.needsUpdate = true
      props.morning.visible = setting === 'morning'
      props.rain.visible = setting === 'rain'
      return
    }
    props.morning.visible = setting === 'morning'
    props.rain.visible = setting === 'rain'
    map.image = tableFinish(stock, setting, origin)
    boards.image = tableFinish(timber.boards, setting)
    map.needsUpdate = boards.needsUpdate = true
  }
  return { group, update }
}

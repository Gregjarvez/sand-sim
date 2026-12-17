import { pigment } from '../sand/mineral.ts'
import { fallTime, type Contact } from './gesture.ts'
import { gap } from './quill.ts'
import { pourHeight, type Landing } from './throw.ts'
import type { Material } from '../sand/material.ts'
import { width, height, randomSource, surface } from '../sand/sand.ts'

type Drop = Landing & { core: boolean; height: number; restX: number; restY: number }
export type Clump = {
  material?: Material; x: number; y: number; r: number; shape: number
  // Height above the glass while it falls.
  z?: number
  drop?: Drop
}
export const variants = 12

// Cohesive pours leave a packed centre and crumbs around it. Keep the
// loose grains in the normal bed so a lifted clump leaves a dusty rim.
export function clusters() {
  const pieces: Clump[] = []
  let remaining = 0
  // The lump that a stretch of the pour lets go, with the pieces it breaks
  // into on the glass.
  function shed(s: Contact, distance: number, index: number, landing?: Landing) {
    const lump: Clump[] = []
    if (s.start) remaining = 0
    remaining -= distance
    if (remaining > 0) return lump
    const rand = randomSource(Math.imul(index + 1, 0x9e3779b1))
    const size = Math.min(21, s.r * 0.84) * Math.sqrt(s.touch)
    remaining = size * (1.4 + rand() * 1.7)
    const n = 3 + Math.floor(6 * rand())
    for (let j = 0; j < n; j++) {
      const a = rand() * Math.PI * 2
      const d = j ? size * (0.85 + 1.25 * rand()) : 0
      const x = s.x + d * Math.cos(a),
        y = s.y + d * Math.sin(a)
      const r = size * (j ? 0.09 + 0.41 * rand() ** 2 : 0.78 + 0.35 * rand())
      if (r < 0.8 || x < r || y < r || x > width - r || y > height - r) continue
      lump.push({
        material: s.material, x, y, r, shape: Math.floor(rand() * variants),
        ...(landing && { drop: { ...landing, core: !j, height: s.guided ? gap : pourHeight, restX: s.x, restY: s.y } }),
      })
    }
    return lump
  }
  function add(s: Contact, distance: number, index: number) {
    pieces.push(...shed(s, distance, index))
  }
  function disturb(s: Contact) {
    if (s.action === 'pour') return
    for (let i = pieces.length - 1; i >= 0; i--) {
      const p = pieces[i]
      const distance = Math.hypot(s.x - p.x, s.y - p.y)
      if (distance >= s.r + p.r) continue
      const overlap = Math.min(1, (s.r + p.r - distance) / (2 * p.r), s.r / p.r)
      p.r *= Math.sqrt(1 - Math.min(1, overlap * s.touch))
      if (p.r < 0.8) pieces.splice(i, 1)
    }
  }
  return {
    pieces,
    shed,
    add,
    disturb,
    reset() {
      pieces.length = 0
      remaining = 0
    },
  }
}

// A lump leaves the chute whole and falls with the speed of the arm. The
// blow on the glass breaks it. Its crumbs hop outwards while the rest
// slides on to where the mark wants it.
export function inFlight(p: Clump, time: number): Clump | undefined {
  if (!p.drop) return p
  const { at, x, y, run, fall = fallTime, vx = 0, vy = 0, core, height: drop, restX, restY } = p.drop
  const left = at - time
  if (left > 0) {
    if (!core || left > fall) return
    const u = 1 - left / fall
    return { ...p, x: x - vx * left, y: y - vy * left, z: drop * (1 - u * u) }
  }
  const w = -left / Math.max(run, 0.09)
  if (w >= 1) return p
  const f = w * (2 - w)
  return {
    ...p, x: x + (p.x - x) * f, y: y + (p.y - y) * f,
    z: core ? 0 : 4 * w * (1 - w) * Math.min(9, Math.hypot(p.x - restX, p.y - restY) * 0.4),
  }
}

// A lopsided footprint, fractured lip and flattened crown. Both views
// sample the same mound in local coordinates (positive Y down the glass).
export function boundary(shape: number, angle: number) {
  return (
    0.86 +
    0.14 * Math.cos(2 * angle + shape) +
    0.095 * Math.sin(3 * angle - shape * 2) +
    0.06 * Math.cos(5 * angle + shape) +
    0.043 * Math.sin(9 * angle + shape * 4)
  )
}

export function elevation(shape: number, angle: number, radius: number) {
  const tilt = 0.21 * Math.sin(angle + shape * 2) + 0.13 * Math.sin(4 * angle + shape)
  return (0.57 + 0.13 * Math.cos(shape) + radius * tilt) * Math.sqrt(Math.max(0, 1 - radius ** 2.8))
}

const stamps = new Map<string, HTMLCanvasElement>()
function stamp(shape: number, material: Material) {
  const key = material + shape
  const existing = stamps.get(key)
  if (existing) return existing
  const size = 80,
    scale = 30
  const c = surface(size, size),
    image = c.createImageData(size, size)
  const rand = randomSource(241 + shape)
  const tint = pigment[material]
  function altitude(x: number, y: number) {
    const angle = Math.atan2(y, x)
    return scale * elevation(shape, angle, Math.hypot(x, y) / (scale * boundary(shape, angle)))
  }
  for (let i = 0; i < size * size; i++) {
    const x = (i % size) - size / 2,
      y = Math.floor(i / size) - size / 2
    const z = altitude(x, y)
    if (!z) continue
    const dx = (altitude(x + 1, y) - altitude(x - 1, y)) / 2
    const dy = (altitude(x, y + 1) - altitude(x, y - 1)) / 2
    const light = Math.max(0, (0.52 + 0.62 * dx + 0.61 * dy) / Math.hypot(1, dx, dy))
    const value = (0.23 + 0.83 * light) * (0.72 + 0.28 * Math.min(1, z / 10)) * (0.75 + rand() * 0.5)
    for (let k = 0; k < 3; k++) image.data[i * 4 + k] = tint[k] * value
    image.data[i * 4 + 3] = 255
  }
  c.putImageData(image, 0, 0)
  stamps.set(key, c.canvas)
  return c.canvas
}

export function drawClumps(c: CanvasRenderingContext2D, pieces: Clump[], material: Material, spatial: boolean) {
  if (!pieces.length) return
  c.save()
  c.imageSmoothingQuality = 'high'
  const shade = c.createRadialGradient(0, 0, 0, 0, 0, 1)
  shade.addColorStop(0, '#160901ef')
  shade.addColorStop(0.55, '#23100288')
  shade.addColorStop(1, '#25110000')
  c.fillStyle = shade
  for (const { x, y, r, z = 0 } of pieces) {
    // The shadow stays on the glass, and fades under a lump in the air.
    c.save()
    c.globalAlpha = 1 / (1 + z / 12)
    c.translate(x + r * 0.32, y + r * 0.35)
    c.scale(r * 1.63, r * 1.37)
    c.fillRect(-1, -1, 2, 2)
    c.restore()
  }
  if (!spatial)
    for (const { x, y, r, shape, material: kind } of pieces) {
      const w = (r * 4) / 3
      c.drawImage(stamp(shape, kind ?? material), x - w, y - w, 2 * w, 2 * w)
    }
  c.restore()
}

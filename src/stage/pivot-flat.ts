import { dock, slots } from '../tools/changer.ts'
import { wheelOffset } from '../tools/dispenser.ts'
import { shoulder, type Pivot } from '../robot/pivot.ts'
import { tineSpacing, tineRadius } from '../sand/tips.ts'
import { left, top } from '../tools/film.ts'
import { hopperAt } from '../robot/hopper.ts'
const C = {
  wood: '#281b09',
  brass: '#c99c62',
  edge: '#ffd294',
  copper: '#bd8148',
  steel: '#dedee1',
  graphite: '#242426',
  black: '#111113',
  cream: '#ffeacf',
  key: '#ffdfb4',
}
const pi = Math.PI,
  tau = 2 * pi
// When WebGL 2 is unavailable the same joints drive an overhead drawing.
export function flatArm(c: CanvasRenderingContext2D, p: Pivot) {
  function finish(x: number, y: number, r: number, colors = [C.copper, C.edge, C.cream, C.brass, C.wood]) {
    const g = c.createLinearGradient(x - r, y - r * 0.6, x + r, y + r * 0.6)
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color))
    return g
  }
  function disk(x: number, y: number, r: number, fill?: string) {
    c.beginPath()
    c.arc(x, y, r, 0, tau)
    c.fillStyle = fill || finish(x, y, r)
    c.fill()
  }
  function bar(x: number, y: number, x1: number, y1: number, w: number, color: string) {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x1, y1)
    c.lineWidth = w
    c.strokeStyle = color
    c.stroke()
  }
  function hub(x: number, y: number, r: number, angle: number) {
    c.save()
    c.translate(x, y)
    disk(0, 0, r + 4, C.black)
    disk(0, 0, r)
    disk(0, 0, r * 0.84, C.graphite)
    disk(0, 0, r * 0.62)
    disk(0, 0, r * 0.54, C.wood)
    c.rotate(angle)
    for (let i = 0; i < 6; i++) {
      bar(0, 0, r * 0.55, 0, r * 0.09, C.brass)
      c.rotate(pi / 3)
    }
    disk(0, 0, 0.26 * r)
    disk(0, 0, 0.13 * r, C.graphite)
    c.restore()
  }
  function link(x: number, y: number, xx: number, yy: number, width: number) {
    const angle = Math.atan2(yy - y, xx - x)
    const length = Math.hypot(xx - x, yy - y)
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.shadowColor = '#0d0907aa'
    c.shadowBlur = 13
    c.shadowOffsetX = 7
    c.shadowOffsetY = 13
    bar(0, 0, length, 0, width, C.black)
    c.shadowColor = 'transparent'
    for (const s of [-1, 1]) {
      const d = s * 0.37 * width
      bar(0, d, length, d, width * 0.21, C.copper)
      bar(0, d - 2, length, d - 2, width * 0.1, C.edge)
      bar(0, d - 5, length, d - 5, 1.5, C.cream)
      bar(0, d * 0.58, length, d * 0.58, 3, C.steel)
    }
    bar(0, 0, length, 0, 4, C.copper)
    for (const x of [60, length - 60]) {
      bar(x, -width / 2, x, width / 2, 18, C.graphite)
      for (const s of [-1, 1]) disk(x, s * width * 0.36, 4, C.steel)
    }
    c.restore()
  }

  const { ex, ey } = p
  const z = p.z + (p.extension ?? 0)
  c.save()
  c.translate(left, top)
  if (p.changer) {
    const base = dock(slots[0])
    bar(base.x - 29, base.y, base.x + 56 * slots.length - 27, base.y, 68, C.graphite)
    for (const name of slots) {
      const { x, y } = dock(name)
      disk(x, y, 23, C.copper)
      disk(x, y, 19, C.black)
      if (p.changer.mounted !== name) {
        disk(x, y, 16)
        disk(x, y, 9, C.steel)
        disk(x, y, 6, C.wood)
      }
    }
  }
  link(ex, ey, p.x, p.y, 61)
  link(shoulder.x, shoulder.y, ex, ey, 88)
  hub(shoulder.x, shoulder.y, 94, -p.base)
  hub(ex, ey, 56, -p.joint)
  const y = p.y - Math.min(26, z * 0.34)
  c.save()
  c.shadowBlur = 9 + z / 4
  c.shadowColor = '#100604aa'
  c.shadowOffsetX = 4 + z / 7
  c.shadowOffsetY = 11 + z / 5
  const mounted = p.changer?.mounted
  if (mounted === 'blade' || mounted === 'rake') {
    c.save()
    c.translate(p.x, y)
    c.rotate(p.heading + pi / 2)
    const down = Math.max(0, Math.min(1, 1 - z / 46))
    const span = 20 + down * ((mounted === 'blade' ? Math.min(140, p.r) : tineSpacing(p.r)) - 20)
    bar(-span, 0, span, 0, 13, C.black)
    bar(-span, 0, span, 0, 8, C.brass)
    if (mounted === 'rake') {
      for (const i of [-1, 0, 1]) disk(i * span, 0, Math.max(3, tineRadius(p.r)), C.steel)
    } else bar(-span, 5, span, 5, 3, p.edge === 'lip' ? C.steel : C.wood)
    c.restore()
  }
  disk(p.x, y, 37, C.black)
  c.restore()
  disk(p.x, y, 33)
  disk(p.x, y, 28, C.graphite)
  disk(p.x, y, 20, C.steel)
  disk(p.x, y, 17)
  disk(p.x, y, 9, C.black)
  const tank = hopperAt(p, p.head)
  const hopper = tank.x,
    across = y + tank.y - p.y - (p.head === 'wheel' ? 0 : 17)
  bar(p.x, y, hopper, across, 18, C.graphite)
  bar(p.x, y, hopper, across, 7, C.copper)
  disk(hopper, across, 38)
  disk(hopper, across, 32, C.wood)
  if (p.head === 'wheel') {
    const x = p.x + wheelOffset
    hub(x, y, 32, -p.rotor)
    for (const side of [-1, 1]) disk(p.x + side * 23, y, 5, C.copper)
  } else if (p.nozzle) {
    disk(p.x, y, 33 * p.nozzle)
    disk(p.x, y, 21 * p.nozzle, C.wood)
    bar(p.x - 21 + p.gate * 18, y, p.x + 7 + p.gate * 18, y, 8, C.steel)
  }
  if (mounted === 'diffuser') {
    c.save()
    c.translate(p.x, y)
    c.rotate(-(p.dose ?? 0) / 5400)
    for (let i = 0; i < 6; i++) {
      bar(21, -5, 30, 7, 4, i ? C.copper : C.cream)
      c.rotate(pi / 3)
    }
    c.restore()
  }
  const face = p.scout
  if (face) {
    c.save()
    const x = p.x + face.sway
    const cap = p.y - 29 + face.forward - face.lift - 9 * face.pitch
    bar(p.x, y, x, cap, 19, C.steel)
    c.translate(x, cap)
    const facing = Math.cos(face.yaw * (1 - face.viewer))
    c.scale(0.36 + 0.64 * Math.abs(facing), Math.cos(face.pitch))
    c.rotate(face.tilt)
    function panel(x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient) {
      c.beginPath()
      c.roundRect(x, y, w, h, r)
      c.fillStyle = fill
      c.fill()
    }
    for (const side of [-1, 1]) {
      c.save()
      c.translate(side * 35, -22)
      c.rotate(side * face.ears + face.asymmetry)
      panel(-9, -36, 18, 40, 8, finish(0, -18, 14))
      panel(-5, -32, 10, 22, 5, C.graphite)
      c.restore()
    }
    c.shadowColor = '#140902bb'
    c.shadowBlur = 16
    panel(-59, -39, 118, 78, 29, finish(0, 0, 53))
    c.shadowColor = 'transparent'
    panel(-54, -34, 108, 68, 25, C.black)
    if (facing < 0) {
      for (const x of [-18, -9, 0, 9, 18]) panel(x - 2, -9, 4, 18, 2, C.graphite)
    }
    c.shadowColor = C.edge
    c.shadowBlur = 10
    if (facing >= 0) for (const side of [-1, 1]) {
      const x = side * 21 + face.gaze
      if (face.smile) {
        c.beginPath()
        c.arc(x, 3 + face.down, 10, pi, tau)
        c.strokeStyle = C.cream
        c.lineWidth = 6
        c.stroke()
      } else {
        const r = 14 * face.open
        panel(x - 5.5, face.down - r, 11, 2 * r, 5, C.key)
      }
    }
    c.restore()
  }
  if (z < 1) disk(p.x, y + 32, 4, C.key)
  c.restore()
}

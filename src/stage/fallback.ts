import { railFinish, tableFinish } from './finishes.ts'
import { dishRadius, bowlAt, turntable, type Bowls } from '../tools/reservoir.ts'
import { layerOrder } from '../sand/mineral.ts'
import { bowl, left, shiftDown, type Material, type Setting, type Tray } from '../tools/film.ts'
import { mound, slide } from './bowl.ts'
import { surface } from '../sand/sand.ts'
import type { Artifact } from './stage.ts'
import { candleX, candleY, flameAt, waxMap } from './candle.ts'
import { blades, greens, olives, sway, twigs } from './foliage.ts'
import { dial, grains, grainTone, sandMaps } from './supply.ts'
import { teaMap, teaX, teaY } from './tea.ts'
import { corners, frameWidth, railWidth, timber, top } from './wood.ts'

type Context = CanvasRenderingContext2D

function disk(c: Context, radius: number, color: string | CanvasGradient) {
  c.fillStyle = color
  c.beginPath()
  c.arc(0, 0, radius, 0, Math.PI * 2)
  c.fill()
}

function pottery(c: Context, radius: number, colors: string[]) {
  const gradient = c.createLinearGradient(-radius, -radius * 0.5, radius, radius * 0.5)
  colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color))
  disk(c, radius, gradient)
}

function shadow(c: Context, radius: number) {
  c.save()
  c.shadowColor = '#090302ed'
  c.shadowBlur = 26
  c.shadowOffsetX = 24
  c.shadowOffsetY = 19
  disk(c, radius, '#1b0904')
  c.restore()
}

// Sample the relief at the current scoop position. The lighter Canvas
// pass also transports the mineral texture as the bank slips inward.
function sandLight(removed: number, material: Material) {
  const c = surface(88, 88)
  const image = c.createImageData(88, 88)
  for (let i = 0; i < 88 * 88; i++) {
    const x = 3 * ((i % 88) - 43.5),
      y = 3 * (43.5 - Math.floor(i / 88))
    const slope = (mound(x + 2, y - 2, removed) - mound(x - 2, y + 2, removed)) / 5.66
    const strength = Math.min(1, 0.54 + 0.56 * slope - x / 630 - 0.16 * (Math.hypot(x, y) / 132) ** 5)
    image.data[4 * i] = 231
    image.data[4 * i + 1] = 199
    image.data[4 * i + 2] = 134
    image.data[4 * i + 3] = 255 * strength
  }
  c.putImageData(image, 0, 0)
  const lit = surface(264, 264)
  lit.fillStyle = material === 'basalt' ? '#121117' : '#2b1205'
  lit.fillRect(0, 0, 264, 264)
  lit.drawImage(c.canvas, 0, 0, 264, 264)
  lit.globalCompositeOperation = 'overlay'
  const map = sandMaps[material]
  const tile = 8
  for (let y = 0; y < 264; y += tile) {
    for (let x = 0; x < 264; x += tile) {
      const d = slide(x + 4 - 132, 132 - y - 4, removed)
      lit.drawImage(map, x - 0.63 * d.x, y + 0.63 * d.y, tile, tile, x, y, tile, tile)
    }
  }
  return lit.canvas
}

function supply(c: Context, sand: HTMLCanvasElement) {
  c.save()
  c.translate(bowl.x, bowl.y)
  shadow(c, bowl.radius)
  pottery(c, bowl.radius, ['#c28553', '#623828', '#1b0c06', '#381d0d'])
  pottery(c, 144, ['#ffdc95', '#673612', '#bd8148'])
  pottery(c, 141, ['#25120c', '#341b11', '#6e4430'])
  disk(c, 131, '#6b3a17')
  c.clip()
  c.drawImage(sand, -132, -132)
  c.restore()
}

function candle(c: Context, time: number) {
  c.translate(candleX, candleY)
  shadow(c, 113)
  pottery(c, 113, ['#f7d598', '#a26128', '#573017', '#422712', '#d19f5c'])
  pottery(c, 107, ['#6b3811', '#241104', '#97622f'])
  c.translate(-4, 2)
  shadow(c, 66)
  pottery(c, 68, ['#ffeece', '#ffcb72', '#a7612c'])
  c.save()
  c.clip()
  c.drawImage(waxMap, -74, -74)
  c.restore()
  const { lean, strength } = flameAt(time)
  const glow = c.createRadialGradient(1, -15, 3, 0, -15, 105 * strength)
  glow.addColorStop(0, '#ffffdb')
  glow.addColorStop(0.32, '#ffbf4677')
  glow.addColorStop(1, '#ff691e00')
  disk(c, 132, glow)
  c.fillStyle = '#583418'
  c.fillRect(-2, -6, 4, 13)
  c.beginPath()
  c.moveTo(lean - 1, -36 * strength)
  c.bezierCurveTo(-12, -16, -10, -3, 0, -3)
  c.bezierCurveTo(12, -3, 10, -19, lean - 1, -36 * strength)
  c.fillStyle = '#fffee5'
  c.fill()
}

function tea(c: Context, time: number) {
  c.translate(teaX, teaY)
  shadow(c, 127)
  pottery(c, 127, ['#99a690', '#48634f', '#334332', '#748466'])
  c.lineWidth = 21
  c.strokeStyle = '#526a57'
  c.beginPath()
  c.ellipse(105, 40, 44, 30, 0.38, 0, Math.PI * 2)
  c.stroke()
  shadow(c, 92)
  pottery(c, 92, ['#faf0d3', '#ad8b69', '#decca2'])
  disk(c, 82, '#441809')
  c.clip()
  c.drawImage(teaMap, -82, -82, 164, 164)
  c.lineCap = 'round'
  c.strokeStyle = '#fff9e407'
  c.beginPath()
  for (let i = 0; i <= 85; i++) c.lineTo(2 - 0.7 * i + Math.sin(time * 1.7 - i * 0.13) * 10, 27 - i)
  for (const width of [21, 17, 13, 9, 6, 3]) {
    c.lineWidth = width
    c.stroke()
  }
}

// Cache the brushwork before rotating. WebKit can dither the gradient
// edges differently when the same path is filled on successive frames.
let sprig: HTMLCanvasElement | undefined
function olive() {
  const c = surface(640, 304)
  c.translate(-480, 12)
  c.shadowColor = '#0904009c'
  c.shadowBlur = 11
  c.shadowOffsetX = 17
  c.shadowOffsetY = 15
  for (const path of twigs) {
    c.beginPath()
    for (const [x, y] of path) c.lineTo(x, y)
    c.strokeStyle = '#704022'
    c.lineWidth = 3
    c.stroke()
  }
  blades.forEach(([branch, node, x, y, w], i) => {
    const [u, v] = twigs[branch][node]
    const length = Math.hypot(x - u, y - v)
    c.save()
    c.translate(u, v)
    c.rotate(Math.atan2(y - v, x - u))
    c.beginPath()
    c.moveTo(0, 0)
    c.quadraticCurveTo(length * 0.39, w, length, 0)
    c.quadraticCurveTo(length * 0.42, -w, 0, 0)
    const gradient = c.createLinearGradient(0, -w / 2, 0, w / 2)
    gradient.addColorStop(0, '#c5c182')
    gradient.addColorStop(0.46, greens[i % greens.length])
    gradient.addColorStop(0.54, '#445127')
    gradient.addColorStop(1, '#60792f')
    c.fillStyle = gradient
    c.fill()
    c.restore()
  })
  for (const [x, y] of olives) {
    c.save()
    c.translate(x, y)
    c.scale(0.86, 1.24)
    pottery(c, 10, ['#a1a45e', '#404217', '#171705'])
    c.restore()
  }
  return c.canvas
}

// Also used if the GPU goes away mid-film. The crop, timer and pickup
// point are identical, so losing the context never interrupts a replay.
export function fallback(c: Context, material: Material, setting: Setting, tray: Tray) {
  let sand: HTMLCanvasElement | undefined
  let previous = -1
  const dishes = new Map<Material, { amount: number; image: HTMLCanvasElement }>()
  c.save()
  c.drawImage(tableFinish(timber.boards, setting), 0, 0)
  c.translate(0, shiftDown)
  const key = c.createRadialGradient(0, 122, 0, 0, 132, 365)
  key.addColorStop(0, '#ffbf7959')
  key.addColorStop(1, '#ffb64700')
  c.fillStyle = key
  c.fillRect(0, -240, 365, 740)
  c.translate(0, -shiftDown)
  corners.forEach(([x, y, length], i) => {
    c.save()
    c.translate(x, y)
    c.rotate((i * Math.PI) / 2)
    c.beginPath()
    c.moveTo(0, 0)
    c.lineTo(-railWidth, -railWidth)
    c.lineTo(length + railWidth, -railWidth)
    c.lineTo(length, 0)
    c.clip()
    c.drawImage(railFinish(tray, i), -railWidth, -railWidth)
    c.restore()
  })
  c.fillStyle = grainTone[material]
  for (const [x, y, , r, tone] of grains) {
    c.globalAlpha = 0.21 + tone * 0.79
    c.fillRect(x, y, r, r)
  }
  c.restore()
  let face: HTMLCanvasElement | undefined
  const header = surface(frameWidth, top)
  header.drawImage(c.canvas, 0, 0)
  return (t: number, artifact: Artifact, amount: number, bowls?: Bowls) => {
    c.save()
    c.beginPath()
    c.rect(0, 0, frameWidth, top)
    c.clip()
    c.drawImage(header.canvas, 0, 0)
    if (bowls) {
      const { levels, angle } = bowls
      const r = turntable.radius
      c.save()
      c.translate(left + turntable.x, top + turntable.y)
      c.save()
      c.rotate(-angle)
      disk(c, r, '#a97646')
      c.clip()
      c.drawImage(face ??= dial(), -r, -r, 2 * r, 2 * r)
      c.restore()
      disk(c, 44, '#c59a58')
      disk(c, 37, '#302522')
      disk(c, 17, '#d4a05c')
      c.beginPath()
      c.moveTo(-14, r + 16)
      c.lineTo(14, r + 16)
      c.lineTo(0, r - 12)
      c.fill()
      c.restore()
      for (const kind of layerOrder) {
        const { x, y } = bowlAt(kind, angle)
        let dish = dishes.get(kind)
        if (dish?.amount !== levels[kind]) {
          dish = { amount: levels[kind], image: sandLight(levels[kind], kind) }
          dishes.set(kind, dish)
        }
        c.save()
        c.translate(left + x, top + y)
        c.scale(dishRadius / bowl.radius, dishRadius / bowl.radius)
        c.translate(-bowl.x, -bowl.y)
        supply(c, dish.image)
        c.restore()
      }
    } else {
      if (!sand || previous !== amount) sand = sandLight(amount, material)
      previous = amount
      supply(c, sand)
    }
    if (artifact === 'candle') candle(c, t)
    if (artifact === 'tea') tea(c, t)
    if (artifact === 'foliage') {
      sprig ??= olive()
      c.translate(frameWidth, shiftDown)
      c.rotate(-sway(t))
      c.drawImage(sprig, 480 - 1080, -12)
    }
    c.restore()
  }
}

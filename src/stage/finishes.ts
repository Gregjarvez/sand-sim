import type { Setting, Tray } from '../tools/film.ts'
import { randomSource, surface } from '../sand/sand.ts'
import { railWidth, timber } from './wood.ts'

// Keep the same mitres and routed profile for every finish. The photograph
// supplies the long fibres of oak, while brass and clay have their own pores.
const finishes = {
  walnut: { roughness: 0.48, metalness: 0, bumpScale: 0.68 },
  oak: { roughness: 0.64, metalness: 0, bumpScale: 0.46 },
  brass: { roughness: 0.32, metalness: 0.78, bumpScale: 0.16 },
  ceramic: { roughness: 0.25, metalness: 0, bumpScale: 0.23 },
}

export function railFinish(tray: Tray, side: number) {
  const original = timber.rails[side]
  if (tray === 'walnut') return original
  const c = surface(original.width, railWidth)
  const rand = randomSource(143 + side)
  const colour = tray === 'oak' ? [176, 134, 88] : tray === 'brass' ? [225, 167, 79] : [218, 210, 186]
  c.drawImage(original, 0, 0)
  const image = c.getImageData(0, 0, original.width, railWidth)
  const d = image.data
  for (let y = 0; y < railWidth; y++) {
    let brush = 0
    const edge = y === 12 ? -48 : y === 11 || y === 3 ? 32 : y < 12 ? -14 : 0
    for (let x = 0; x < original.width; x++) {
      const i = (y * original.width + x) * 4
      let light = edge
      if (tray === 'oak') {
        light += 0.52 * (d[i] + d[i + 1] - 148) + (rand() - 0.5) * 16
      } else if (tray === 'brass') {
        brush = 0.93 * brush + 12 * (rand() - 0.5)
        light += brush + (rand() - 0.5) * 9
      } else {
        light += rand() < 0.018 ? -45 - 100 * rand() : 10 * (rand() - 0.5)
      }
      for (let k = 0; k < 3; k++) d[i + k] = colour[k] + light
    }
  }
  c.putImageData(image, 0, 0)
  return c.canvas
}

type Rail = ReturnType<typeof import('./model.ts').rails>[number]
export function finishRails(rails: Rail[], tray: Tray) {
  rails.forEach(({ material }, side) => {
    Object.assign(material, finishes[tray])
    material.map!.image = railFinish(tray, side)
    material.map!.needsUpdate = true
  })
}

// Project the sash and foliage onto the wood in table coordinates. The
// cast shadows keep their scale as the camera leaves the overhead frame.
function sunlight(c: CanvasRenderingContext2D) {
  const rand = randomSource(836)
  c.save()
  c.filter = 'blur(7px)'
  c.fillStyle = '#341e22c0'
  c.rotate(-0.43)
  for (let i = -3; i < 5; i++) c.fillRect(i * 720 + 344, -1800, 68, 6000)
  for (const y of [345, 2030]) c.fillRect(-2600, y, 6000, 84)
  c.restore()
  for (const [x, y, angle] of [
    [-100, -100, 0.61],
    [1550, 2170, 3.55],
    [1510, -180, 2.43],
  ]) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.filter = 'blur(17px)'
    c.fillStyle = '#271f20ac'
    c.beginPath()
    for (let j = 0; j < 5; j++) {
      c.rotate((rand() - 0.56) * 1.3)
      const length = 270 + rand() * 610
      c.moveTo(0, -12)
      c.lineTo(length, -3)
      c.lineTo(0, 12)
      for (let i = 0; i < 11; i++) {
        const a = (i % 2 ? 1 : -1) * (0.48 + rand() * 1.1)
        const u = ((i + 1) * length) / 11
        c.moveTo(u, 0)
        c.ellipse(u + Math.cos(a) * 70, Math.sin(a) * 70, 68 + 47 * rand(), 24 + rand() * 27, a, 0, 2 * Math.PI)
      }
    }
    c.fill()
    c.restore()
  }
}

export function tableFinish(source: HTMLCanvasElement, setting: Setting, origin?: { x: number; y: number }) {
  const c = surface(source.width, source.height)
  c.drawImage(source, 0, 0)
  // Lift the dark stock while preserving the photographed grain and
  // the contact shadow immediately under the tray.
  const image = c.getImageData(0, 0, source.width, source.height)
  const d = image.data
  const tint = setting === 'morning' ? [188, 134, 86] : setting === 'rain' ? [77, 59, 54] : [92, 55, 34]
  for (let i = 0; i < d.length; i += 4) {
    const grain = (d[i] + 1.6 * d[i + 1] + d[i + 2]) / 135
    const shade =
      setting === 'morning'
        ? Math.min(1.26, grain * 0.37 + 0.63 * Math.min(1, grain * 2))
        : Math.min(1.65, grain * 0.62 + 0.38 * Math.min(1, grain * 1.6))
    for (let k = 0; k < 3; k++) d[i + k] = tint[k] * shade
  }
  c.putImageData(image, 0, 0)
  if (origin) {
    c.scale(0.5, 0.5)
    c.translate(-origin.x, -origin.y)
  }
  if (setting === 'morning') {
    sunlight(c)
  }
  if (setting === 'rain') {
    const reflection = c.createLinearGradient(0, -500, 0, 810)
    reflection.addColorStop(0, '#598cc780')
    reflection.addColorStop(0.55, '#4065a23c')
    reflection.addColorStop(1, '#42659c00')
    c.fillStyle = reflection
    c.fillRect(-2400, -1400, 6200, 4000)
  }
  return c.canvas
}

// What the sun's beam carries through the window: the sash, a lighter
// glazing bar and a branch outside, softened by their distance from the
// table. White passes the light.
export function sunCookie() {
  const c = surface(1024, 1024)
  const rand = randomSource(612)
  c.fillStyle = '#fff'
  c.fillRect(0, 0, 1024, 1024)
  c.save()
  c.translate(512, 512)
  c.rotate(-0.38)
  c.filter = 'blur(3px)'
  c.fillStyle = '#0a0a0a'
  for (let i = -3; i <= 3; i++) c.fillRect(i * 230 - 13, -900, 26, 1800)
  for (const y of [-330, 300]) c.fillRect(-900, y - 15, 1800, 30)
  c.fillRect(-900, -20, 1800, 12)
  c.restore()
  c.filter = 'blur(6px)'
  c.fillStyle = '#121212d8'
  for (const [x, y, angle] of [
    [40, 60, 0.75],
    [980, 880, 3.6],
  ]) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    for (let j = 0; j < 4; j++) {
      c.rotate((rand() - 0.5) * 0.9)
      const length = 160 + rand() * 260
      c.beginPath()
      c.moveTo(0, -4)
      c.lineTo(length, 0)
      c.lineTo(0, 4)
      for (let i = 0; i < 9; i++) {
        const a = (i % 2 ? 1 : -1) * (0.5 + rand())
        const u = ((i + 1) * length) / 9
        c.moveTo(u, 0)
        c.ellipse(u + Math.cos(a) * 26, Math.sin(a) * 26, 26 + 16 * rand(), 9 + 9 * rand(), a, 0, 2 * Math.PI)
      }
      c.fill()
    }
    c.restore()
  }
  return c.canvas
}

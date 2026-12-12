import { width, height, surface, randomSource } from './sand.ts'

export const tilt = 0.036
export function glass(ctx: CanvasRenderingContext2D) {
  ctx.translate(540, 960)
  ctx.rotate(tilt)
  ctx.translate(-width / 2, -height / 2)
}
export function table() {
  const c = surface(1080, 1920)
  const random = randomSource(781)
  const glow = (x: number, y: number, r: number, colour: string) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, colour)
    g.addColorStop(1, '#00000000')
    c.fillStyle = g
    c.fillRect(x - r, y - r, 2 * r, 2 * r)
  }
  c.fillStyle = '#091217'
  c.fillRect(0, 0, 1080, 1920)
  glow(430, 466, 780, '#325665')
  glow(540, 1430, 950, '#187087')
  for (const bottom of [false, true]) {
    const fairy = (x: number) =>
      (bottom ? 1772 : 132) + 55 * Math.sin(x * 0.009 + Number(bottom) * 2.54) + 26 * Math.sin(0.015 * x + 1)
    for (let j = 0; j < 3; j++) {
      c.beginPath()
      for (let x = -20; x < 1110; x += 3) c.lineTo(x, fairy(x) + (j - 1) * 8 * Math.cos(x * 0.045) + j * 2)
      c.lineWidth = 2
      c.strokeStyle = ['#060d0f', '#8c6a40', '#10191a'][j]
      c.stroke()
    }
    for (let i = 0; i < 9; i++) {
      const x = 30 + 133 * i + 33 * random(),
        y = fairy(x)
      const r = 12 + random() * 29
      glow(x, y, 3.85 * r, '#ffbd367d')
      glow(x, y, 1.85 * r, '#ffb822ac')
      c.save()
      c.translate(x, y)
      c.rotate(random() * 6)
      c.shadowColor = '#ffe173'
      c.shadowBlur = 11
      c.beginPath()
      for (let j = 0; j < 10; j++)
        c.lineTo(
          Math.cos(0.2 * j * Math.PI) * r * (j % 2 ? 0.49 : 1),
          Math.sin(0.2 * j * Math.PI) * r * (j % 2 ? 0.49 : 1),
        )
      c.closePath()
      c.fillStyle = '#ffd864b8'
      c.fill()
      c.strokeStyle = '#ffebac'
      c.lineWidth = 1.4
      c.stroke()
      c.beginPath()
      c.arc(0, 0, 5 + random() * 6, 0, Math.PI * 2)
      c.fillStyle = '#fffbe4'
      c.fill()
      c.restore()
    }
  }
  for (let i = 0; i < 95; i++) glow(1080 * random(), 1920 * random(), 3 + 18 * random(), '#ffcc6947')
  const scene = surface(1080, 1920)
  scene.filter = 'blur(3px)'
  scene.drawImage(c.canvas, 0, 0)
  scene.filter = 'none'
  scene.save()
  glass(scene)
  const edge = (n: number, offset: number, fill: string | CanvasGradient) => {
    scene.fillStyle = fill
    scene.beginPath()
    scene.roundRect(-n, -n + offset, width + n * 2, height + n * 2, 23 + n * 0.62)
    scene.fill()
  }
  scene.shadowColor = '#39cdff'
  scene.shadowBlur = 100
  edge(43, 26, '#0b536b')
  scene.shadowBlur = 35
  edge(40, 22, '#5fdaff')
  scene.shadowBlur = 16
  edge(38, 14, '#d4fcff')
  scene.shadowColor = 'transparent'
  const trim = scene.createLinearGradient(0, 0, width, height)
  for (const [i, v] of ['#73accb', '#dffcff', '#83c1db', '#e7fdff', '#77c1df'].entries())
    trim.addColorStop(i / 4, v)
  edge(40, 0, trim)
  edge(31, 1, '#98c5d8')
  edge(29, 1, trim)
  scene.shadowBlur = 12
  scene.shadowColor = '#062134cc'
  edge(5, 0, '#402910')
  scene.restore()
  return scene.canvas
}

// A backlit right hand. The tip of the extended index finger is the local
// origin, so the contact point stays put as the wrist rotates or lifts.
export function hand() {
  const c = surface(836, 2900)
  c.translate(194, 40)
  const outline = new Path2D(`
    M -19 37 C -24 3 -2 -19 16 -1
    C 29 13 25 47 28 67 C 34 108 41 164 53 204
    C 55 214 61 202 59 190 L 54 128
    C 51 102 61 83 77 85 C 93 85 104 100 108 122
    L 125 218 Q 130 234 132 210 L 129 161
    C 125 135 135 122 149 124 C 169 126 177 141 182 166
    L 199 242 Q 204 254 205 231
    C 202 214 197 182 217 180 C 239 178 247 199 255 225
    Q 274 281 283 351 C 292 408 278 482 285 526
    C 310 637 386 922 536 1830 L 626 2850 L 39 2850 L 62 1440
    C 78 1184 95 774 67 583
    C 57 513 19 505 -20 458 C -61 411 -68 345 -116 305
    C -141 282 -138 266 -123 257 C -102 245 -77 256 -57 277
    C -38 296 -5 340 -5 276 L -10 192 Q -17 91 -19 37 Z`)
  const skin = c.createLinearGradient(-35, 230, 270, 140)
  skin.addColorStop(0, '#21181a')
  skin.addColorStop(0.18, '#110f14')
  skin.addColorStop(0.72, '#141318')
  skin.addColorStop(1, '#281c1c')
  c.fillStyle = skin
  c.fill(outline)
  c.save()
  c.clip(outline)
  c.strokeStyle = '#b36c46'
  c.lineWidth = 5
  c.shadowBlur = 22
  c.shadowColor = '#ffb879'
  c.stroke(outline)
  c.strokeStyle = '#ffcc8a'
  c.lineWidth = 1.6
  c.stroke(outline)
  for (const [x, y, w] of [
    [-1, 8, 23],
    [78, 100, 24],
    [150, 143, 19],
    [221, 199, 17],
    [-119, 270, 20],
  ]) {
    const glow = c.createRadialGradient(x, y - 9, 2, x, y, 79)
    glow.addColorStop(0, '#f09a6178')
    glow.addColorStop(1, '#54232300')
    c.fillStyle = glow
    c.fillRect(x - 55, y - 35, 110, 118)
    c.beginPath()
    c.ellipse(x + 2, y + 15, w * 0.58, w * 0.77, -0.14, 0, Math.PI * 2)
    c.fillStyle = '#fac4a119'
    c.fill()
  }
  c.shadowColor = 'transparent'
  const shade = c.createLinearGradient(0, 280, 0, 925)
  shade.addColorStop(0, '#00000000')
  shade.addColorStop(0.62, '#090e15e8')
  shade.addColorStop(1, '#08131e')
  c.fillStyle = shade
  c.fillRect(-175, 280, 840, 2720)
  c.restore()
  return c.canvas
}

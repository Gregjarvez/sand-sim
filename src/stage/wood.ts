import { frameHeight, frameWidth, left, top } from '../tools/film.ts'
import { height, randomSource, surface, width } from '../sand/sand.ts'

export { frameHeight, frameWidth, left, top }
export const railWidth = 51

export const walnut = new Image()
let woodReady: Promise<void> | undefined
export function loadWood() {
  if (!woodReady) {
    walnut.decoding = 'async'
    walnut.src = import.meta.env.BASE_URL + 'lightbox/walnut.png'
    woodReady = walnut.decode()
  }
  return woodReady
}

// Cut individual lengths of bare timber from the photograph. Keep the grain
// along the length of each piece, even where the mitres expose the end.
function rail(x: number, y: number, w: number, h: number) {
  const vertical = h > w
  const length = (vertical ? height : width) + 2 * railWidth
  const c = surface(length, railWidth)
  c.save()
  if (vertical) {
    c.translate(length, 0)
    c.rotate(Math.PI / 2)
  }
  c.drawImage(walnut, x, y, w, h, 0, 0, vertical ? railWidth : length, vertical ? length : railWidth)
  c.restore()
  const stain = c.createLinearGradient(0, 0, 0, railWidth)
  stain.addColorStop(0, '#e7ae6477')
  stain.addColorStop(0.09, '#cb814100')
  stain.addColorStop(0.64, '#5a240700')
  stain.addColorStop(0.72, '#200c0477')
  stain.addColorStop(0.76, '#100503aa')
  stain.addColorStop(0.79, '#e9a05488')
  stain.addColorStop(0.9, '#ad5b1999')
  stain.addColorStop(1, '#f8ac55dd')
  c.fillStyle = stain
  c.fillRect(0, 0, length, railWidth)
  // Darken the cut on either side of the glue line.
  for (const end of [0, 1]) {
    c.save()
    if (end) {
      c.translate(length, 0)
      c.scale(-1, 1)
    }
    const cut = c.createLinearGradient(0, 0, 3, -3)
    cut.addColorStop(0, '#110603')
    cut.addColorStop(0.28, '#210d06b0')
    cut.addColorStop(1, '#42170000')
    c.fillStyle = cut
    c.fillRect(0, 0, railWidth + 6, railWidth)
    c.restore()
  }
  return c.canvas
}

// The one clean length of timber in the photograph, with the photograph's
// own lighting divided out. Otherwise every copy would repeat its shading.
function lumber(w: number, h: number) {
  const c = surface(w, h)
  c.drawImage(walnut, 0, 1352, 1052, 140, 0, 0, w, h)
  const coarse = surface(10, 3)
  coarse.imageSmoothingQuality = 'high'
  coarse.drawImage(c.canvas, 0, 0, 10, 3)
  const smooth = surface(w, h)
  smooth.imageSmoothingQuality = 'high'
  smooth.drawImage(coarse.canvas, 0, 0, w, h)
  const image = c.getImageData(0, 0, w, h)
  const d = image.data
  const light = smooth.getImageData(0, 0, w, h).data
  const mean = [0, 0, 0]
  for (let i = 0; i < d.length; i += 4) for (let k = 0; k < 3; k++) mean[k] += (4 * light[i + k]) / d.length
  for (let i = 0; i < d.length; i += 4) {
    for (let k = 0; k < 3; k++) d[i + k] = (d[i + k] * mean[k]) / Math.max(6, light[i + k])
  }
  c.putImageData(image, 0, 0)
  return c.canvas
}
const board = { length: 1052, width: 304 }
let stock: HTMLCanvasElement | undefined
const timberStock = () => (stock ??= lumber(board.length, board.width))

// Boards for any part of the table, in table pixels. Each run takes a
// different part of the timber, chosen by its row alone, so a close plate
// and a wide table drawn at another scale still meet board for board.
export function planks(x0: number, y0: number, w: number, h: number, scale = 1) {
  const c = surface(Math.ceil(w * scale), Math.ceil(h * scale))
  c.fillStyle = '#140a05'
  c.fillRect(0, 0, c.canvas.width, c.canvas.height)
  c.scale(scale, scale)
  c.translate(-x0, -y0)
  for (let row = Math.floor(y0 / board.width); row * board.width < y0 + h; row++) {
    const rand = randomSource(9127 + 7919 * (row + 64))
    const y = row * board.width
    c.save()
    c.beginPath()
    c.rect(x0, y + 1.5, w, board.width - 3)
    c.clip()
    c.globalAlpha = 0.62 + 0.14 * rand()
    const flip = rand() < 0.5 ? -1 : 1
    const odd = rand() < 0.5 ? 1 : 0
    const shift = board.length * rand()
    for (let k = Math.floor((x0 + shift) / board.length); k * board.length - shift < x0 + w; k++) {
      const mirror = (((k + odd) % 2) + 2) % 2 === 1
      c.save()
      c.translate(k * board.length - shift + (mirror ? board.length : 0), y + (flip < 0 ? board.width : 0))
      c.scale(mirror ? -1 : 1, flip)
      c.drawImage(timberStock(), 0, 0)
      c.restore()
    }
    c.restore()
    // Board ends are staggered along each run.
    c.fillStyle = '#060302c8'
    for (let x = -6000 + 1400 * rand(); x < x0 + w; x += 1800 + 1400 * rand()) {
      if (x > x0) c.fillRect(x, y + 1.5, 3, board.width - 3)
    }
  }
  return c
}

function boards() {
  const c = planks(0, 0, frameWidth, frameHeight)
  c.resetTransform()
  // Soft occlusion where the box sits on the bench, including the narrow
  // gap under the outer bevel. This stays fixed throughout a film.
  for (const [offset, blur, opacity] of [
    [18, 30, 0.88],
    [4, 7, 0.95],
  ]) {
    c.shadowOffsetX = offset
    c.shadowOffsetY = offset * 1.25
    c.shadowBlur = blur
    c.shadowColor = 'rgba(5, 2, 1, ' + opacity + ')'
    c.fillStyle = '#100604'
    c.fillRect(left - railWidth, top - railWidth, width + railWidth * 2, height + railWidth * 2)
  }
  return c.canvas
}

let cachedBoards: HTMLCanvasElement | undefined
let cachedRails: HTMLCanvasElement[] | undefined
export const timber = {
  get boards() {
    return (cachedBoards ??= boards())
  },
  get rails() {
    return (cachedRails ??= [
      rail(80, 228, 886, 30),
      rail(970, 264, 30, 1030),
      rail(80, 1302, 892, 31),
      rail(49, 264, 30, 1030),
    ])
  },
}

// Each rail starts at the inside corner of the pane and runs clockwise.
export const corners = [
  [left, top, width],
  [left + width, top, height],
  [left + width, top + height, width],
  [left, top + height, height],
]

import { aiCols, aiRows, type Guidance } from '../../photo/guidance.ts'
import { extendEdges } from '../../photo/edges.ts'
import { cols, rows } from '../../photo/photo.ts'

// Copy a picture in glass pixels upright for a drawing's axis. Along the
// tray, the glass is turned a quarter clockwise.
export function upright(from: HTMLCanvasElement, to: HTMLCanvasElement, along: boolean) {
  const w = along ? from.height : from.width,
    h = along ? from.width : from.height
  if (to.width !== w || to.height !== h) {
    to.width = w
    to.height = h
  } else to.getContext('2d')!.clearRect(0, 0, w, h)
  const c = to.getContext('2d')!
  c.save()
  if (along) {
    c.translate(w, 0)
    c.rotate(Math.PI / 2)
  }
  c.drawImage(from, 0, 0)
  c.restore()
  return to
}

// Fit the trimmed photo onto the planner's grid of the glass and extend its
// nearby shapes into the margins. Along the tray, the photo is fitted
// upright to a turned grid, then laid on the glass with its top to the left.
export function fitPhoto(photo: HTMLImageElement, target: HTMLCanvasElement, { trim, along, classic }: { trim: number; along: boolean; classic: boolean }) {
  const wGrid = classic ? cols : aiCols
  const hGrid = classic ? rows : aiRows
  const page = along ? document.createElement('canvas') : target
  const boxW = along ? hGrid : wGrid,
    boxH = along ? wGrid : hGrid
  page.width = boxW
  page.height = boxH
  // Keep resampling consistent when the same trim is used for another
  // palette. Repeated readbacks can otherwise switch canvas backends.
  const c = page.getContext('2d', { willReadFrequently: true })!
  const w = photo.naturalWidth,
    h = photo.naturalHeight
  const scale = Math.min(boxW / w, boxH / h)
  const fittedWidth = Math.max(1, Math.round(w * scale))
  const fittedHeight = Math.max(1, Math.round(h * scale))
  c.fillStyle = 'white'
  c.fillRect(0, 0, boxW, boxH)
  c.imageSmoothingQuality = 'high'
  c.drawImage(
    photo,
    w * trim,
    h * trim,
    w * (1 - 2 * trim),
    h * (1 - 2 * trim),
    Math.floor((boxW - fittedWidth) / 2),
    Math.floor((boxH - fittedHeight) / 2),
    fittedWidth,
    fittedHeight,
  )
  const image = c.getImageData(0, 0, boxW, boxH)
  extendEdges(image.data, boxW, boxH, fittedWidth, fittedHeight)
  c.putImageData(image, 0, 0)
  if (!along) return
  target.width = wGrid
  target.height = hGrid
  const glass = target.getContext('2d', { willReadFrequently: true })!
  glass.save()
  glass.translate(0, hGrid)
  glass.rotate(-Math.PI / 2)
  glass.drawImage(page, 0, 0)
  glass.restore()
  page.width = 0
}

// What the analysis found: the subject in amber and its contours in white.
export function paintGuidance(maps: Guidance) {
  const canvas = document.createElement('canvas')
  canvas.width = aiCols
  canvas.height = aiRows
  const c = canvas.getContext('2d')!
  const image = c.createImageData(aiCols, aiRows)
  for (let i = 0; i < maps.focus.length; i++) {
    const edge = maps.contour[i], fill = maps.focus[i] * (1 - edge)
    image.data[4 * i] = 20 + 165 * fill + 235 * edge
    image.data[4 * i + 1] = 18 + 87 * fill + 237 * edge
    image.data[4 * i + 2] = 17 + 23 * fill + 238 * edge
    image.data[4 * i + 3] = 255
  }
  c.putImageData(image, 0, 0)
  return canvas
}

// A small copy of the sand result for the library.
export function sandPreview(from: HTMLCanvasElement) {
  const copy = document.createElement('canvas')
  copy.width = 160
  copy.height = Math.round((160 * from.height) / from.width)
  copy.getContext('2d')!.drawImage(from, 0, 0, copy.width, copy.height)
  return copy.toDataURL('image/webp', 0.8)
}

import { newId } from './board.ts'
import { fitFrame, type Frame } from './imageFilm.ts'

const read = (file: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error)
  reader.readAsDataURL(file)
})

export async function decode(source: string | Blob) {
  const image = new Image()
  image.src = typeof source === 'string' ? source : await read(source)
  try {
    await image.decode()
    return image
  } catch {
    throw Error('Could not read this picture. Try a JPEG or PNG.')
  }
}

// The planner works at a fraction of a camera photo's size. Keep a copy
// large enough to crop, so a library of boards stays quick and small. Every
// stored picture is a JPEG, PNG or WebP, whatever came in.
const limit = 2048
const format = /^data:image\/(jpeg|png|webp)[;,]/
export async function storable(image: HTMLImageElement) {
  const scale = Math.min(1, limit / Math.max(image.naturalWidth, image.naturalHeight))
  if (scale === 1 && format.test(image.src)) return image
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(image.naturalWidth * scale)
  canvas.height = Math.round(image.naturalHeight * scale)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height)
  return decode(canvas.toDataURL('image/webp', 0.92))
}
export const importPicture = async (file: Blob) => storable(await decode(file))
// The file name a new picture is stored under.
export const pictureName = (image: HTMLImageElement) =>
  newId() + '.' + format.exec(image.src)![1].replace('jpeg', 'jpg')

// One numbered sheet of every picture on the board, for the AI to look at.
export function boardSheet(scenes: Frame[]) {
  const columns = Math.min(4, Math.ceil(Math.sqrt(scenes.length)))
  const w = Math.floor(768 / columns), h = Math.round(w * 0.68)
  const canvas = document.createElement('canvas')
  canvas.width = w * columns
  canvas.height = h * Math.ceil(scenes.length / columns)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#222'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.font = '600 18px system-ui, sans-serif'
  scenes.forEach((scene, i) => {
    const x = i % columns * w, y = Math.floor(i / columns) * h
    if (scene.image) ctx.drawImage(fitFrame(scene), x + 2, y + 2, w - 4, h - 4)
    ctx.fillStyle = '#000c'
    ctx.fillRect(x + 2, y + 2, 30, 26)
    ctx.fillStyle = '#fff'
    ctx.fillText(String(i + 1), x + 7, y + 21)
  })
  return canvas
}

// A library poster from a canvas or a stored still.
export function poster(source: CanvasImageSource) {
  const canvas = document.createElement('canvas')
  canvas.width = 400
  canvas.height = 272
  canvas.getContext('2d')!.drawImage(source, 0, 0, 400, 272)
  return canvas.toDataURL('image/webp', 0.82)
}

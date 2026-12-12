import { width, height, surface } from './sand.ts'

// The edges of the illuminated pane in the source photograph. Map them to
// the same rectangle used for pen coordinates, independent of export size.
const photo = new Image()
photo.src = import.meta.env.BASE_URL + 'lightbox/walnut.png'
await photo.decode()
const sx = width / 871,
  sy = height / 1018
export const left = (1080 - width) / 2,
  top = (1920 - height) / 2

export function table() {
  const c = surface(1080, 1920)
  // The registered glass pane leaves a narrow gutter below the photo.
  // Paint it opaquely so the last frame's arm cannot bleed through.
  c.fillStyle = '#100909'
  c.fillRect(0, 0, c.canvas.width, c.canvas.height)
  c.drawImage(photo, left - 89 * sx, top - 273 * sy, photo.width * sx, photo.height * sy)
  // Let the exposure fall away outside the pool of light.
  const shade = c.createRadialGradient(460, 850, 450, 510, 910, 1140)
  shade.addColorStop(0, '#10070a00')
  shade.addColorStop(1, '#09060ac4')
  c.fillStyle = shade
  c.fillRect(0, 0, 1080, 1920)
  return c.canvas
}

import { height, surface, width } from '../sand.ts'

export const left = 78,
  top = 280,
  frameWidth = width + 2 * left,
  frameHeight = height + 2 * top,
  railWidth = 51

export const walnut = new Image()
walnut.src = import.meta.env.BASE_URL + 'lightbox/walnut.png'
await walnut.decode()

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

function boards() {
  const c = surface(frameWidth, frameHeight)
  c.fillStyle = '#140a05'
  c.fillRect(0, 0, frameWidth, frameHeight)
  // Side boards have their own cracks. The centre is hidden by the box.
  c.globalAlpha = 0.48
  c.drawImage(walnut, 0, 267, 36, 1024, 0, 0, 36, frameHeight)
  c.drawImage(walnut, 1015, 267, 36, 1024, frameWidth - 36, 0, 36, frameHeight)
  c.globalAlpha = 1
  const head = surface(frameWidth, top)
  head.drawImage(walnut, 0, 1380, 1052, 114, 0, 0, frameWidth, top)
  const blend = head.createLinearGradient(0, top - 104, 0, top)
  blend.addColorStop(0, '#000')
  blend.addColorStop(1, '#0000')
  head.globalCompositeOperation = 'destination-in'
  head.fillStyle = blend
  head.fillRect(0, 0, frameWidth, top)
  c.drawImage(head.canvas, 0, 0)
  const face = surface(510, top - railWidth)
  face.drawImage(walnut, 409, 0, 325, 220, 0, 0, 510, face.canvas.height)
  face.fillStyle = '#08040354'
  face.fillRect(0, 0, 510, face.canvas.height)
  const mask = face.createLinearGradient(0, 0, 510, 0)
  mask.addColorStop(0, '#0000')
  mask.addColorStop(0.17, '#000')
  mask.addColorStop(0.81, '#000')
  mask.addColorStop(1, '#0000')
  face.globalCompositeOperation = 'destination-in'
  face.fillStyle = mask
  face.fillRect(0, 0, 510, face.canvas.height)
  c.drawImage(face.canvas, 294, 0)
  c.drawImage(walnut, 0, 1350, 1052, 145, 0, frameHeight - 238, frameWidth, 168)
  c.save()
  c.translate(frameWidth, frameHeight)
  c.scale(-1, -1)
  c.drawImage(walnut, 67, 1387, 923, 70, 0, 0, frameWidth, 68)
  c.restore()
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

export const timber = {
  boards: boards(),
  rails: [rail(80, 228, 886, 30), rail(970, 264, 30, 1030), rail(80, 1302, 892, 31), rail(49, 264, 30, 1030)],
}

// Each rail starts at the inside corner of the pane and runs clockwise.
export const corners = [
  [left, top, width],
  [left + width, top, height],
  [left + width, top + height, width],
  [left, top + height, height],
]

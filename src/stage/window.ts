import { Group, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three'
import type { Setting } from '../tools/film.ts'
import { randomSource, surface } from '../sand/sand.ts'
import { texture } from './model.ts'
import { frameWidth } from './wood.ts'

// Distant trees and lights seen through a window at the back of the desk.
// The drops remain sharp on the glass until the camera defocuses them.
function outside(rain: boolean) {
  const c = surface(2048, 1024)
  const random = randomSource(538)
  const sky = c.createLinearGradient(0, 0, 0, 1024)
  sky.addColorStop(0, rain ? '#1c3452' : '#accee0')
  sky.addColorStop(0.6, rain ? '#588bb6' : '#fff7ca')
  sky.addColorStop(1, rain ? '#172237' : '#ffd496')
  c.fillStyle = sky
  c.fillRect(0, 0, 2048, 1024)
  c.save()
  c.filter = 'blur(15px)'
  for (let i = 0; i < 150; i++) {
    c.fillStyle = rain ? '#0a192857' : random() < 0.5 ? '#7e953f55' : '#e1b74642'
    c.beginPath()
    c.arc(random() * 2048, 914 + 235 * Math.sin(i) + random() * 220, 25 + 162 * random(), 0, 2 * Math.PI)
    c.fill()
  }
  c.restore()
  if (rain) {
    for (let i = 0; i < 43; i++) {
      const x = random() * 2048,
        y = 770 + random() * 230
      const r = 1.5 + 7 * random()
      const lamp = c.createRadialGradient(x, y, 0, x, y, r * 4)
      lamp.addColorStop(0, '#fffac6')
      lamp.addColorStop(0.23, '#ffb254df')
      lamp.addColorStop(0.28, '#ff944644')
      lamp.addColorStop(1, '#ff8b3300')
      c.fillStyle = lamp
      c.fillRect(x - 4 * r, y - 4 * r, 8 * r, 8 * r)
    }
    for (let i = 0; i < 7800; i++) {
      const x = random() * 2048,
        y = random() * 1024
      const r = 0.6 + 4.5 * random() ** 3
      if (i < 420) {
        c.lineWidth = r
        c.strokeStyle = '#0719278c'
        c.beginPath()
        c.moveTo(x, y)
        for (let j = 1; j <= 12; j++) c.lineTo(x + 2 * Math.sin(j), y - j * r * 11)
        c.stroke()
        c.lineWidth = r * 0.48
        c.strokeStyle = '#a9dafc68'
        c.stroke()
      }
      c.fillStyle = '#091523ad'
      c.beginPath()
      c.ellipse(x, y, r, 1.45 * r, 0, 0, 2 * Math.PI)
      c.fill()
      c.fillStyle = '#c9eaffca'
      c.fillRect(x - 0.58 * r, y + 0.32 * r, 1.13 * r, r * 0.76)
    }
  }
  c.fillStyle = rain ? '#241a15' : '#e6c39a'
  for (let x = 122; x < 2048; x += 491) c.fillRect(x, 0, 21, 1024)
  for (const y of [427, 1000]) c.fillRect(0, y, 2048, 24)
  return c.canvas
}

export function windowView() {
  const group = new Group()
  const geometry = new PlaneGeometry(6100, 3050)
  const map = texture(surface(1, 1).canvas)
  const glass = new Mesh(geometry, new MeshBasicMaterial({ map, toneMapped: false }))
  glass.rotation.x = Math.PI / 2
  glass.position.set(frameWidth / 2, 65, 1525)
  group.add(glass)
  function update(setting: Setting) {
    glass.visible = setting !== 'studio'
    if (!glass.visible) return
    glass.position.y = setting === 'morning' ? 480 : 65
    map.image = outside(setting === 'rain')
    map.needsUpdate = true
  }
  return { group, update }
}

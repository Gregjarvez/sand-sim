import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { backlight, diffuser } from '../sand/backlight.ts'
import { deck, knobAngle, knobs, opening, sweep, type Knob, type Light } from '../tools/dial.ts'
import { left, top } from '../tools/film.ts'
import { height, surface, width } from '../sand/sand.ts'
import { texture } from './model.ts'
import { railWidth } from './wood.ts'

// World position of a point in glass pixels, y down, at height z.
const at = (x: number, y: number) => [left + x, -top - y] as const
const leds = 31,
  levels = 11

// Engraved scales, labels and a brass inlay on the deck's top plate.
function faceplate() {
  const k = 2
  const w = (deck.x1 - deck.x0) * k,
    h = (deck.y1 - deck.y0) * k
  const c = surface(w, h)
  c.clearRect(0, 0, w, h)
  c.scale(k, k)
  const ox = -deck.x0,
    oy = -deck.y0
  c.strokeStyle = c.fillStyle = '#d9d4ca'
  c.lineCap = 'round'
  for (const name of ['hue', 'tint'] as Knob[]) {
    const knob = knobs[name]
    const cx = knob.x + ox,
      cy = knob.y + oy
    const r = name === 'hue' ? 60 : 38
    // Ticks run clockwise from the lower left end stop, as on any dial.
    const ticks = name === 'hue' ? 24 : 10
    for (let i = 0; i <= ticks; i++) {
      const a = Math.PI / 2 + (Math.PI * 2 - sweep) / 2 + (i / ticks) * sweep
      const long = i % (name === 'hue' ? 4 : 5) === 0
      c.globalAlpha = long ? 0.75 : 0.4
      c.lineWidth = long ? 1.6 : 1
      c.beginPath()
      c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
      c.lineTo(cx + Math.cos(a) * (r + (long ? 8 : 5)), cy + Math.sin(a) * (r + (long ? 8 : 5)))
      c.stroke()
    }
    c.globalAlpha = 0.68
    c.font = '600 11px Inter, system-ui, sans-serif'
    c.textAlign = 'center'
    c.letterSpacing = '2px'
    c.fillText(name === 'hue' ? 'COLOUR' : 'TINT', cx, cy + r + 20)
  }
  // Power and a thin brass inlay along the front edge.
  c.globalAlpha = 0.6
  c.font = '600 9px Inter, system-ui, sans-serif'
  c.textAlign = 'center'
  c.fillText('POWER', 62, 102)
  c.globalAlpha = 1
  c.fillStyle = '#c99c62'
  c.fillRect(18, (deck.y1 - deck.y0) - 14, deck.x1 - deck.x0 - 36, 1.4)
  return c.canvas
}

// A knurled brass knob with a dark cap, a pointer and a coupling on top
// that the arm's open chuck can grip.
function knob(radius: number, tall: number, brass: T.Material, dark: T.Material, mark: T.Material) {
  const group = new T.Group()
  const body = new T.Mesh(new T.CylinderGeometry(radius, radius * 1.04, tall, 64, 1), brass)
  body.rotation.x = Math.PI / 2
  body.position.z = tall / 2
  body.castShadow = body.receiveShadow = true
  group.add(body)
  // Knurling: fine ribs around the grip.
  const ribs = new T.InstancedMesh(new T.BoxGeometry(1.4, 2.2, tall * 0.7), brass, 72)
  const m = new T.Matrix4()
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2
    m.makeRotationZ(a).setPosition(Math.cos(a) * radius, Math.sin(a) * radius, tall * 0.42)
    ribs.setMatrixAt(i, m)
  }
  ribs.castShadow = true
  group.add(ribs)
  const cap = new T.Mesh(new T.CylinderGeometry(radius * 0.86, radius * 0.9, 3, 64), dark)
  cap.rotation.x = Math.PI / 2
  cap.position.z = tall + 1.2
  group.add(cap)
  const boss = new T.Mesh(new T.CylinderGeometry(radius * 0.3, radius * 0.3, 4.5, 6), brass)
  boss.rotation.x = Math.PI / 2
  boss.position.z = tall + 3.7
  boss.castShadow = true
  group.add(boss)
  const pointer = new T.Mesh(new T.BoxGeometry(2.4, radius * 0.5, 1), mark)
  pointer.position.set(0, radius * 0.6, tall + 2.9)
  group.add(pointer)
  return group
}

// The lightbox as a device: a dark base under the walnut rails and a
// control deck in front of the near rail with the colour and tint knobs.
export function lightboxConsole() {
  const group = new T.Group()
  const anodised = new T.MeshStandardMaterial({ color: '#1c1c1f', metalness: 0.72, roughness: 0.36 })
  const brushed = new T.MeshStandardMaterial({ color: '#2b2a2c', metalness: 0.82, roughness: 0.3 })
  const brass = new T.MeshStandardMaterial({ color: '#c99c62', metalness: 0.9, roughness: 0.27 })
  const dark = new T.MeshStandardMaterial({ color: '#141416', metalness: 0.5, roughness: 0.42 })
  const mark = new T.MeshBasicMaterial({ color: '#fff1dc' })

  // The base the frame stands on: a dark band a little wider than the
  // rails, open in the middle where the glass and the lamp are.
  const lip = railWidth + 12,
    inner = railWidth - 10
  const outline = new T.Shape()
  outline.moveTo(-lip, -lip)
  outline.lineTo(width + lip, -lip)
  outline.lineTo(width + lip, height + lip)
  outline.lineTo(-lip, height + lip)
  outline.closePath()
  const hole = new T.Path()
  hole.moveTo(-inner, -inner)
  hole.lineTo(-inner, height + inner)
  hole.lineTo(width + inner, height + inner)
  hole.lineTo(width + inner, -inner)
  hole.closePath()
  outline.holes.push(hole)
  const band = new T.ExtrudeGeometry(outline, { depth: 5, bevelEnabled: true, bevelSize: 1.5, bevelThickness: 1.5, bevelSegments: 2 })
  const base = new T.Mesh(band, anodised)
  // The shape is drawn with y down. Mirror it into the table's y up.
  base.scale.y = -1
  base.position.set(left, -top, -0.4)
  base.receiveShadow = base.castShadow = true
  group.add(base)

  // The deck, flush with the front of the base.
  const dw = deck.x1 - deck.x0,
    dh = deck.y1 - deck.y0
  const body = new T.Mesh(new RoundedBoxGeometry(dw, dh, deck.top, 3, 5), brushed)
  body.position.set(...at(deck.x0 + dw / 2, deck.y0 + dh / 2), deck.top / 2 - 0.4)
  body.castShadow = body.receiveShadow = true
  group.add(body)
  const plate = new T.Mesh(
    new T.PlaneGeometry(dw, dh),
    new T.MeshBasicMaterial({ map: texture(faceplate()), transparent: true, depthWrite: false }),
  )
  plate.position.set(...at(deck.x0 + dw / 2, deck.y0 + dh / 2), deck.top + 0.15)
  group.add(plate)

  const turned = {} as Record<Knob, T.Group>
  for (const name of ['hue', 'tint', 'glow'] as Knob[]) {
    const k = knobs[name]
    const g = knob(k.radius, k.height, brass, dark, mark)
    g.position.set(...at(k.x, k.y), deck.top - 0.4)
    group.add(g)
    turned[name] = g
  }
  // The GLOW knob and its engraving appear only with local light on, so
  // the deck is unchanged otherwise.
  const engraving = new T.Mesh(
    new T.PlaneGeometry(96, 96),
    new T.MeshBasicMaterial({ map: texture(glowScale()), transparent: true, depthWrite: false }),
  )
  engraving.position.set(...at(knobs.glow.x, knobs.glow.y + 10), deck.top + 0.2)
  group.add(engraving)
  const glowParts = [turned.glow, engraving]

  // A ring of LEDs around the colour knob shows the whole wheel, with the
  // chosen colour lit. A short bar beside the tint knob shows its level.
  const dot = new T.CylinderGeometry(2.6, 2.6, 1.2, 12)
  dot.rotateX(Math.PI / 2)
  const glow = new T.MeshBasicMaterial({ toneMapped: false })
  const ring = new T.InstancedMesh(dot, glow, leds)
  const bar = new T.InstancedMesh(dot, glow, levels)
  const m = new T.Matrix4()
  const hue = knobs.hue,
    tint = knobs.tint
  const wheel: T.Color[] = []
  for (let i = 0; i < leds; i++) {
    const a = Math.PI / 2 + (Math.PI * 2 - sweep) / 2 + (i / (leds - 1)) * sweep
    const [x, y] = at(hue.x + Math.cos(a) * 48, hue.y + Math.sin(a) * 48)
    ring.setMatrixAt(i, m.makeTranslation(x, y, deck.top + 0.7))
    const [r, g, b] = diffuser(backlight((i / (leds - 1)) * 360, 100))
    wheel.push(new T.Color().setRGB(r / 268, g / 268, b / 268, T.SRGBColorSpace))
  }
  for (let i = 0; i < levels; i++) {
    const [x, y] = at(tint.x - 50 + i * 10, tint.y - 46)
    bar.setMatrixAt(i, m.makeTranslation(x, y, deck.top + 0.7))
  }
  group.add(ring, bar)

  // Power: a short toggle and its lamp.
  const toggle = new T.Group()
  toggle.position.set(...at(deck.x0 + 62, deck.y0 + 58), deck.top)
  const collar = new T.Mesh(new T.CylinderGeometry(9, 10, 4, 24), brass)
  collar.rotation.x = Math.PI / 2
  collar.position.z = 2
  const lever = new T.Mesh(new T.CylinderGeometry(2.4, 3.2, 22, 16), new T.MeshStandardMaterial({ color: '#e6e6e8', metalness: 1, roughness: 0.18 }))
  lever.position.set(0, 5, 12)
  lever.rotation.x = 0.5
  toggle.add(collar, lever)
  const power = new T.Mesh(new T.SphereGeometry(3.4, 16, 8), new T.MeshBasicMaterial({ color: '#ffb35c', toneMapped: false }))
  power.position.set(...at(deck.x0 + 62, deck.y0 + 26), deck.top + 1)
  group.add(toggle, power)

  const scratch = new T.Color()
  function update(light: Light = opening, glow?: number) {
    for (const name of ['hue', 'tint'] as const)
      turned[name].rotation.z = -knobAngle[name](light[name] ?? opening[name])
    for (const part of glowParts) part.visible = glow !== undefined
    turned.glow.rotation.z = -knobAngle.glow(glow ?? 0)
    // The lit LED follows the knob between two neighbours.
    const position = (light.hue / 360) * (leds - 1)
    for (let i = 0; i < leds; i++) {
      const near = Math.max(0, 1 - Math.abs(i - position))
      ring.setColorAt(i, scratch.copy(wheel[i]).multiplyScalar(0.16 + 2.2 * near))
    }
    const level = (light.tint / 100) * (levels - 1)
    for (let i = 0; i < levels; i++) {
      const on = Math.min(1, Math.max(0, level - i + 1))
      bar.setColorAt(i, scratch.setRGB(1, 0.78, 0.52, T.SRGBColorSpace).multiplyScalar(0.12 + 1.3 * on))
    }
    ring.instanceColor!.needsUpdate = bar.instanceColor!.needsUpdate = true
  }
  update()
  return { group, update }
}

// The chuck turns with the knob it holds, from the knob's opening value.
export function twist(knob: Knob | undefined, light: Light = opening, glow = 0, from = 0) {
  if (knob === 'glow') return knobAngle.glow(glow) - knobAngle.glow(from)
  return knob ? knobAngle[knob](light[knob]) - knobAngle[knob](opening[knob]) : 0
}

// Ticks and the GLOW label for the third knob, centred on a 96 px square
// whose middle sits 10 px below the knob.
function glowScale() {
  const k = 2,
    size = 96
  const c = surface(size * k, size * k)
  c.clearRect(0, 0, size * k, size * k)
  c.scale(k, k)
  c.strokeStyle = c.fillStyle = '#d9d4ca'
  c.lineCap = 'round'
  const cx = size / 2,
    cy = size / 2 - 10,
    r = 29
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI / 2 + (Math.PI * 2 - sweep) / 2 + (i / 8) * sweep
    const long = i % 4 === 0
    c.globalAlpha = long ? 0.75 : 0.4
    c.lineWidth = long ? 1.6 : 1
    c.beginPath()
    c.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r)
    c.lineTo(cx + Math.cos(a) * (r + (long ? 7 : 4)), cy + Math.sin(a) * (r + (long ? 7 : 4)))
    c.stroke()
  }
  c.globalAlpha = 0.68
  c.font = '600 11px Inter, system-ui, sans-serif'
  c.textAlign = 'center'
  c.letterSpacing = '2px'
  c.fillText('GLOW', cx, cy + r + 19)
  return c.canvas
}

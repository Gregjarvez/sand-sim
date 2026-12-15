import assert from 'node:assert/strict'
import test from 'node:test'
import { park } from '../src/lightbox/changer.ts'
import { dialVisit, glowKnob, glowMarks } from '../src/lightbox/dial.ts'
import { defaultGlow, glowField } from '../src/lightbox/glow.ts'
import { evenLight, panelAt, rollOff } from '../src/lightbox/localLight.ts'
import { height, width } from '../src/lightbox/sand.ts'

const opening = dialVisit(0, park, true, ['glow'])
const reveal = dialVisit(60, park, true, ['glow'])
// A tip sweeping the glass from the first contact to the last lift, away at
// the rack from 30 to 34 seconds.
const film = {
  duration: 5 + reveal.end + 0.6 + 2.5 + 1.6,
  firstContact: 5,
  lifted: 64,
  visits: [opening, reveal],
  start: 5 + opening.end,
  subject: { body: [300, 150, 1000, 800], key: [550, 220, 800, 420] },
  keyStart: 50,
  // As in replay: the mean of the last second and a half of contact,
  // weighted by how much of it was contact.
  tool(time) {
    const touching = t => t >= 5 + opening.end && t <= 64 && !(t > 30 && t < 34)
    let x = 0,
      y = 0,
      n = 0
    for (let k = 0; k < 24; k++) {
      const t = time - 0.0625 * k
      if (!touching(t)) continue
      x += 650 + 400 * Math.sin(t * 0.3)
      y += 460 + 250 * Math.sin(t * 0.47)
      n++
    }
    return n ? { x: x / n, y: y / n, weight: n / 24 } : undefined
  },
}
const points = []
for (let x = 0; x <= width; x += 85) for (let y = 0; y <= height; y += 77) points.push([x, y])
const times = Array.from({ length: Math.ceil(film.duration * 30) + 1 }, (_, i) => Math.min(film.duration, i / 30))

test('even light leaves the table exactly as it was', () => {
  assert.equal(glowField({ ...defaultGlow, source: 'off' }, film, 20), evenLight)
  assert.equal(panelAt(evenLight, 300, 300), 1)
  assert.equal(rollOff(0.5, 0.5), 0.5)
})

test('the knob turns up as drawing starts and again at the reveal', () => {
  assert.equal(glowKnob(film.visits, 0), glowMarks[0])
  assert.ok(Math.abs(glowKnob(film.visits, opening.end) - glowMarks[1]) < 1e-9)
  assert.ok(Math.abs(glowKnob(film.visits, reveal.end) - glowMarks[2]) < 1e-9)
})

for (const source of ['glass', 'lamp', 'both'])
  for (const strength of [0.4, 1])
    test(`${source} at ${strength * 100}% stays within bounds, fades smoothly and loops`, () => {
      const settings = { source, strength, pool: 0.2 }
      let previous
      let swing = 0
      for (const time of times) {
        const field = glowField(settings, film, time)
        assert.ok(field.level >= 0.6 - 1e-9 && field.level <= 1 + 1e-9)
        const panel = points.map(([x, y]) => panelAt(field, x, y))
        for (const value of panel) assert.ok(value >= 0.6 && value <= 1.35)
        // A tenth's hold over the detail sits on the dim opening.
        if (strength <= 0.4) for (const value of panel) assert.ok(Math.abs(value - 1) <= 0.24)
        // The held-back detail is never more than a tenth darker.
        assert.ok(field.pools[2][3] >= -0.1)
        // Pools are about a fifth of the tray across at half height.
        if (field.pools[0][3]) assert.ok(Math.abs(field.pools[0][2] * 2.355 - 0.2 * width) < 1)
        if (previous) for (let i = 0; i < panel.length; i++) swing = Math.max(swing, Math.abs(panel[i] - previous[i]))
        previous = panel
      }
      // No pop or flicker: at 30 fps under 1.5% a frame at the default
      // strength, and under 3% at full strength while the reveal swells.
      assert.ok(swing < (strength > 0.4 ? 0.03 : 0.015), `largest change between frames ${swing}`)
      const start = glowField(settings, film, 0),
        end = glowField(settings, film, film.duration)
      assert.ok(Math.abs(start.level - end.level) < 1e-9, 'the Short loops back to its opening level')
      assert.ok(end.pools.every(p => !p[3]) && !end.lamp[3])
    })

test('at the reveal the subject brightens while the rest falls back', () => {
  const settings = { source: 'glass', strength: 0.6, pool: 0.2 }
  const after = 5 + reveal.turns[0].start + 2.4
  const before = 5 + reveal.start - 1
  const lit = glowField(settings, film, after),
    working = glowField(settings, film, before)
  assert.ok(panelAt(lit, 650, 470) > panelAt(working, 650, 470))
  assert.ok(panelAt(lit, 60, 60) < panelAt(working, 60, 60) - 0.1)
  // Mica's lamp lights the surface only: the panel stays even under it.
  const lamp = glowField({ ...settings, source: 'lamp' }, film, 20)
  assert.ok(lamp.lamp[3] > 0 && lamp.pools.every(p => !p[3]))
})

test('a lit channel rolls off before white', () => {
  for (const normal of [0.2, 0.6, 0.95]) {
    const lit = rollOff(normal, normal * 1.35)
    assert.ok(lit > normal && lit < 1)
  }
})

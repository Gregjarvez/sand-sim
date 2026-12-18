import test from 'node:test'
import assert from 'node:assert/strict'
import { guideStroke } from '../src/drawing/flourish.ts'
import { handwork } from '../src/photo/handwork.ts'
import { storyboardTray } from '../src/photo/entrance.ts'
import { cols, rows } from '../src/photo/shapeField.ts'
import { gestures } from '../src/tools/gesture.ts'
import { schedule } from '../src/tools/changer.ts'
import { pourHeight } from '../src/tools/throw.ts'
import { grains, bareSeed, applyContact } from '../src/sand/grains.ts'
import { height, width } from '../src/sand/sand.ts'

const options = { orbit: true, contrast: 1.1, seconds: 30, entrance: 'auto' }
const tray = () => grains(width, height, bareSeed())
const blank = new Uint8ClampedArray(4 * cols * rows).fill(255)
function picture(cx) {
  const pixels = blank.slice()
  for (let y = 100; y < 360; y++) for (let x = cx - 125; x < cx + 125; x++) {
    if (Math.hypot(x - cx, y - 230) < 120) pixels.fill(0, 4 * (y * cols + x), 4 * (y * cols + x) + 3)
  }
  return pixels
}

test('Signature techniques mount the right cartridge and vary the physical contacts', () => {
  const path = [[8, 10], [14, 15], [24, 20], [39, 21]]
  const sample = name => gestures([guideStroke(name, path, 48)]).samples
  for (const [tool, moves] of Object.entries({
    diffuser: ['pinwheel', 'fanCast', 'curtain'], blade: ['crescent', 'scoop', 'peel'], rake: ['lyre', 'ripple', 'twist'],
  })) {
    for (const move of moves) {
      const samples = sample(move)
      assert.ok(samples.every(s => s.attachment === tool && Number.isFinite(s.t)))
      assert.ok(new Set(samples.map(s => s.pressure)).size > 2)
    }
  }
  assert.equal(sample('pinwheel')[0].grip, 'throw')
  assert.ok(sample('scoop').some(s => s.gather))
  assert.ok(sample('peel').some(s => s.lip))
  assert.ok(Math.abs(sample('twist').at(-1).angle - sample('twist')[0].angle) > Math.PI)
})

test('Orbit uses the same opening in photos and films and carries the replayed grains', () => {
  const first = picture(180)
  const bed = tray()
  const { strokes } = handwork(first, options, undefined, bed)
  assert.ok(strokes.length > 0)
  const samples = gestures(strokes).samples
  assert.equal(samples[0].attachment, 'diffuser')
  assert.ok(schedule(samples, 'sleeve', pourHeight).end > 0)
  const board = storyboardTray()
  assert.deepEqual(board.advance(first, options).hand, strokes)
  const still = board.advance(first, options)
  assert.equal(still.hand.length, 1)
  assert.equal(still.hand[0].pressure, 0)
  assert.ok(still.surface.coverage.every((v, i) => v === bed.coverage[i]))
  const next = board.advance(picture(490), options)
  assert.equal(next.entrance, 'carry')
  const contacts = gestures(next.hand).samples
  contacts.forEach((s, i) => applyContact(bed, s, contacts[i - 1]))
  assert.ok(next.surface.coverage.every((v, i) => v === bed.coverage[i]))
  assert.ok(bed.coverage[460 * width + 980] || bed.loads[115 * (width / 4) + 245])
  assert.equal(board.advance(blank, options).entrance, 'clear')
  assert.deepEqual(handwork(blank, options, undefined, tray()).strokes, [])
})

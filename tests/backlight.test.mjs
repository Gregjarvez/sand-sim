import assert from 'node:assert/strict'
import test from 'node:test'
import { backlight, diffuser, warmLight } from '../src/lightbox/backlight.ts'

test('the original warm glass is preserved and the zero tint setting is neutral at every hue', () => {
  assert.deepEqual(warmLight, [244, 229, 198])
  for (let hue = 0; hue < 360; hue++) {
    const [r, g, b] = diffuser(backlight(hue, 0))
    assert.equal(r, g)
    assert.equal(g, b)
  }
})

test('turning the dial rotates colour while preserving peak output and the white component', () => {
  for (const tint of [35, 60, 100]) {
    const red = diffuser(backlight(0, tint))
    assert.ok(red[0] > red[1])
    assert.deepEqual(diffuser(backlight(120, tint)), [red[1], red[0], red[2]])
    assert.deepEqual(diffuser(backlight(240, tint)), [red[1], red[2], red[0]])
    for (let hue = 0; hue < 360; hue++) {
      const colour = diffuser(backlight(hue, tint))
      assert.equal(Math.max(...colour), red[0])
      assert.equal(Math.min(...colour), red[1])
    }
  }
})

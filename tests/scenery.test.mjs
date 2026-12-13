import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import test from 'node:test'

// The 3D set loads these for every setting. A missing file sends the set
// back to its painted room, so check the bundle is complete.
test('every setting has its light probe, backplate and desk maps', () => {
  for (const setting of ['morning', 'rain', 'studio']) {
    for (const file of [
      `${setting}.hdr`,
      `${setting}.jpg`,
      `${setting}-desk-diffuse.jpg`,
      `${setting}-desk-normal.jpg`,
      `${setting}-desk-rough.jpg`,
    ]) {
      const path = new URL(`../public/lightbox/scenes/${file}`, import.meta.url)
      assert.ok(existsSync(path), file)
      assert.ok(statSync(path).size > 50_000, file)
    }
  }
})

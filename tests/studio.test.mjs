import test from 'node:test'
import assert from 'node:assert/strict'
import { pose } from '../src/motion.ts'
import { presets, parseTake, motions } from '../src/shots.ts'

test('scene JSON preserves each preset and rejects unknown or unsafe controls', () => {
  for (const p of presets) assert.deepEqual(parseTake(JSON.parse(JSON.stringify(p))), p)
  const p = presets[0]
  const legacy = structuredClone(p)
  delete legacy.shot.coarseness
  assert.deepEqual(parseTake(legacy), p)
  for (const change of [
    { motion: 'constructor' },
    { seed: 0 },
    { duration: 31 },
    { teeth: 8 },
    { turns: 0.5 },
    { light: NaN },
    { sand: '#abc' },
    { mix: -0.1 },
    { coarseness: 1.1 },
    { zoom: null },
  ]) {
    assert.throws(() => parseTake({ ...p, shot: { ...p.shot, ...change } }))
  }
})

test('every tooth stays inside the bed for the full shot, including preroll', () => {
  for (const motion of Object.keys(motions)) {
    for (const teeth of [1, 2, 7])
      for (const turns of [1, 12]) {
        const s = { ...presets[0].shot, duration: 4, motion, teeth, turns }
        for (let i = -45; i <= 240; i++) {
          const { x, y, angle, pitch, radius } = pose(s, i / 60)
          for (const sign of [-1, 1]) {
            const d = (sign * (teeth - 1) * pitch) / 2
            const edge = Math.hypot(x + d * Math.cos(angle), y + d * Math.sin(angle)) + radius
            assert.ok(edge <= 1, motion + ' at frame ' + i + ', reach ' + edge)
          }
        }
      }
  }
})

import { ideas } from '../src/ideas/generate.ts'
import { films } from '../src/contract.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { altitude, follow, pitch } from '../src/iris/score.ts'
import { pose } from '../src/motion.ts'
import { presets, studies, rake, parseTake, motions } from '../src/shots.ts'

test('scene JSON preserves each preset and rejects unknown or unsafe controls', () => {
  for (const p of [...presets, ...studies]) assert.deepEqual(parseTake(JSON.parse(JSON.stringify(p))), p)
  const p = presets.find((p) => p.name === 'Golden spiral')
  const legacy = structuredClone(p)
  delete legacy.shot.coarseness
  assert.deepEqual(parseTake(legacy), p)
  for (const change of [
    { scene: 'unknown' },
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
        const s = { ...rake, duration: 4, motion, teeth, turns }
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

test('ball and camera repeat one storey lower without a velocity jump at contact', () => {
  for (const sample of [altitude, follow]) {
    for (let i = -20; i <= 100; i++) {
      const t = i / 100
      assert.ok(Math.abs(sample(t + 1) - sample(t) + pitch) < 1e-9)
    }
    const dt = 1e-6
    const before = (sample(0) - sample(-dt)) / dt
    const after = (sample(dt) - sample(0)) / dt
    assert.ok(before < 0 && Math.abs(before - after) < 0.001)
  }
})

test('idea sets replay by seed and remixes preserve locked settings through JSON', () => {
  const originals = ideas(72)
  assert.deepEqual(ideas(72), originals)
  assert.deepEqual(new Set(originals.map((t) => t.shot.scene)), new Set(films))
  for (const parent of originals) {
    parent.shot.duration = 30
    const group = ideas(734, { parent, scene: parent.shot.scene, colours: parent.shot })
    assert.equal(new Set(group.map((t) => t.shot.seed)).size, 4)
    for (const take of group) {
      assert.deepEqual(parseTake(JSON.parse(JSON.stringify(take))), take)
      for (const key of ['scene', 'sand', 'accent', 'mix', 'duration'])
        assert.equal(take.shot[key], parent.shot[key])
    }
  }
})

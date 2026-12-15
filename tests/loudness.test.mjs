import assert from 'node:assert/strict'
import test from 'node:test'
import { loudness, normalize } from '../src/audio/loudness.ts'

const rate = 48_000
const tone = (seconds, amplitude, hz = 997) =>
  Float32Array.from({ length: seconds * rate }, (_, i) => amplitude * Math.sin((2 * Math.PI * hz * i) / rate))

test('a full-scale 997 Hz tone in one channel measures -3.01 LUFS', () => {
  assert.ok(Math.abs(loudness([tone(4, 1)]) + 3.01) < 0.05)
  // In both channels it reads 3 LU louder, and 20 dB quieter reads 20 LU lower.
  assert.ok(Math.abs(loudness([tone(4, 1), tone(4, 1)])) < 0.05)
  assert.ok(Math.abs(loudness([tone(4, 0.1), tone(4, 0.1)]) + 20) < 0.05)
  assert.equal(loudness([new Float32Array(rate * 2)]), -Infinity)
})

test('silence between sounds is gated out of the measurement', () => {
  const quiet = new Float32Array(rate * 8)
  quiet.set(tone(2, 0.1), rate * 3)
  // Averaged over all eight seconds it would read -26 LUFS. Only the blocks
  // that straddle its edges pull it below the tone's own -20.
  const measured = loudness([quiet, quiet])
  assert.ok(measured > -21 && measured < -20, String(measured))
})

test('a quiet mix is brought to the target with its peaks held under the ceiling', () => {
  // A soft bed with sharp clicks every half second, like grains landing.
  const make = () => {
    const pcm = tone(10, 0.002, 400)
    for (let t = 0.25; t < 10; t += 0.5) for (let i = 0; i < 40; i++) pcm[Math.round(t * rate) + i] += 0.04 * Math.exp(-i / 8)
    return pcm
  }
  const pcm = [make(), make()]
  const { before, gain } = normalize(pcm, -16, -1)
  assert.ok(before < -40)
  assert.ok(gain > 24)
  const peak = Math.max(...pcm.map((c) => c.reduce((m, v) => Math.max(m, Math.abs(v)), 0)))
  assert.ok(peak <= 10 ** (-1 / 20) + 1e-6, `peak ${peak}`)
  assert.ok(Math.abs(loudness(pcm) + 16) < 1.5, `loudness ${loudness(pcm)}`)
  // Silence stays silent.
  const silent = [new Float32Array(rate)]
  assert.equal(normalize(silent).gain, 0)
  assert.ok(silent[0].every((v) => v === 0))
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { perform, reactions, scoutAt } from '../src/lightbox/scout.ts'

test('Scout wakes, blinks, perks up at tool clicks and bounces twice after the last mark', () => {
  const at = t => scoutAt(t, 12, [2, 6], 3)
  assert.ok(at(0).open < at(0.4).open)
  assert.ok(at(0.71).open < at(0.4).open)
  const focused = at(4)
  for (const click of [5, 9]) {
    assert.ok(at(click).ears < focused.ears)
    assert.ok(at(click).open > focused.open)
  }
  assert.equal(at(11.99).smile, false)
  assert.equal(at(12.18).smile, true)
  assert.ok(at(12.18).lift > at(12.32).lift)
  assert.ok(at(12.46).lift > at(12.32).lift)
  assert.equal(at(14).smile, false)
  assert.deepEqual(at(4), focused)
})

test('directed reactions use shot-local time and return to the same automatic pose', () => {
  const base = scoutAt(7, 20, [], 0)
  for (const reaction of Object.keys(reactions)) {
    const at = time => perform(base, reaction, time, 0.5)
    assert.deepEqual(at(0), base)
    assert.deepEqual(at(0.5), base)
    const frame = at(0.13)
    if (reaction === 'auto') assert.deepEqual(frame, base)
    else assert.notDeepEqual(frame, base)
    assert.deepEqual(at(0.13), frame)
  }
  assert.equal(perform(base, 'celebrate', 0.24, 3).smile, true)
  assert.deepEqual(perform(base, 'celebrate', 2, 3), base)
  assert.ok(perform(base, 'blink', 0.54, 2).open < 0.15)
})

test('Pip can scan, lean and twitch on a held frame without modifying the automatic pose', async () => {
  const { act, validBeats } = await import('../src/lightbox/acting.ts')
  const beat = { at: 35, pause: 1, seconds: 1, reaction: 'focus', gaze: 'scan', gesture: 'inspect', ears: 'uneven', chirp: 'curious' }
  assert.ok(validBeats([beat]))
  assert.ok(!validBeats([beat, beat]))
  assert.ok(!validBeats([{ ...beat, pause: 20 }]))
  assert.ok(!validBeats([{ ...beat, gaze: 'invalid' }]))
  const base = Object.freeze(scoutAt(4, 12, [], 0))
  const at = elapsed => act(base, { beat, elapsed, seconds: 1 })
  assert.ok(at(0.25).gaze < 0 && at(0.75).gaze > 0)
  assert.ok(at(0.5).sway > 0 && at(0.5).pitch < 0)
  assert.ok(at(0.5).asymmetry > 0)
  assert.deepEqual(at(1), base)
  assert.deepEqual(at(0.25), at(0.25))
})

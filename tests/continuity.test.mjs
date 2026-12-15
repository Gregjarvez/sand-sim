import assert from 'node:assert/strict'
import test from 'node:test'
import { grains, bareSeed, applyContact } from '../src/lightbox/grains.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { cols, rows, interpret } from '../src/lightbox/photo.ts'
import { width, height } from '../src/lightbox/sand.ts'
import { clearTray } from '../src/studio/continuity.ts'
import { filmShots } from '../src/studio/direction.ts'
import { imageStory, sceneLimit } from '../src/studio/storyboard.ts'

test('long boards accept 24 illustrations and reject an overlong plan', () => {
  const frames = Array.from({ length: sceneLimit }, () => ({ title: 'Day', prompt: 'A sunny day' }))
  assert.ok(imageStory.safeParse({ title: 'Film', scenes: frames }).success)
  assert.ok(!imageStory.safeParse({ title: 'Film', scenes: frames.concat(frames[0]) }).success)
})

test('isolating a subject leaves its grains untouched and a full clear empties the tray', () => {
  const bed = grains(width, height, bareSeed())
  function play(strokes) {
    const samples = gestures(strokes).samples
    samples.forEach((s, i) => applyContact(bed, s, samples[i-1] ?? s))
  }
  const pour = (x,y) => ({ action: 'pour', radius: 24, tool: 'finger', points: [[x,y]] })
  play([pour(width/2,height/2)])
  const count = bed.count
  assert.ok(count > 0)
  play([pour(12,10), pour(60,height-20), pour(width-30, height/2)])
  assert.ok(bed.count > count)
  play(clearTray({ x: 50, y: 50, radius: 10 }))
  assert.equal(bed.count, count)
  play(clearTray())
  assert.equal(bed.count, 0)
})

test('the continuous tray produces the same next drawing as replay, including the finishing marks', () => {
  const pixels = new Uint8ClampedArray(cols * rows * 4).fill(255)
  for (let y = 60; y < 80; y++) pixels.fill(30, 4*(cols*y + 80), 4*(cols*y + 200))
  const options = { detail: 0.4, contrast: 1, texture: 0.4, relief: 0, passes: 1, material: 'river' }
  const tray = grains(width, height, bareSeed())
  const first = interpret(pixels, { ...options, marks: [
    { action: 'pour', radius: 24, tool: 'finger', points: [[60,60],[200,300]] },
  ] }, undefined, tray)
  const previous = clearTray({x: 42, y: 30, radius: 15})
  const second = interpret(pixels, { ...options, previous }, undefined, tray)
  assert.deepEqual(second, interpret(pixels, { ...options, previous: first.strokes.concat(previous) }))
})

test('the director uses local drawing and reveal times for each scene', () => {
  const score = { firstContact: 10, duration: 100, samples: [{ t: 0 }, { t: 85 }] }
  const scenes = [{ from: 0.4, until: 0.5 }, { from: 0.9, until: 1 }]
  const cues = [{ phase: 'drawing', at: 50 }, { phase: 'reveal', at: 50 }]
  assert.deepEqual(filmShots(score, scenes, [cues,cues]).map(s => s.filmTime), [0.25,0.45,0.7,0.95])
})

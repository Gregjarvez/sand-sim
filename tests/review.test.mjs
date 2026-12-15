import assert from 'node:assert/strict'
import test from 'node:test'
import { checks, manifest, moments, underInterface } from '../src/studio/review.ts'
import { storyTime } from '../src/lightbox/storyTime.ts'

const beat = { at: 50, seconds: 1, pause: 0.5, reaction: 'curious', gaze: 'sand', gesture: 'inspect', ears: 'auto', chirp: 'none' }
const film = {
  runtime: 30,
  firstSand: 1.2,
  reveal: 26,
  shots: [
    { name: 'Wide', from: 0, to: 6 },
    { name: 'Detail', from: 6, to: 8, pip: 'surprise' },
    { name: 'Side', from: 8, to: 20 },
    { name: 'Reveal', from: 20, to: 30 },
  ],
  beats: [{ beat, from: 12, to: 13 }],
}

test('rushes always include the hook, the reveal, the last frame and every Mica moment', () => {
  const list = moments(film)
  const kinds = list.map(m => m.kind)
  for (const kind of ['opening', 'first sand', 'reveal', 'end']) assert.ok(kinds.includes(kind), kind)
  const pip = list.filter(m => m.kind === 'pip')
  assert.deepEqual(pip.map(m => m.label), ['Mica · surprise', 'Mica · curious · inspect · gaze sand'])
  assert.ok(pip[1].time > 12 && pip[1].time < 13)
  assert.deepEqual(list.map(m => m.time), list.map(m => m.time).toSorted((a, b) => a - b))
  assert.ok(list.at(-1).time < film.runtime)
})

test('rushes stay within the frame budget and never repeat a moment', () => {
  const shots = Array.from({ length: 40 }, (_, i) => ({ name: 'Shot ' + i, from: i, to: i + 1 }))
  const list = moments({ ...film, runtime: 40, reveal: 39, shots }, 12)
  assert.equal(list.length, 12)
  for (let i = 1; i < list.length; i++) assert.ok(list[i].time - list[i - 1].time >= 0.3)
  // A very short film still gets distinct frames.
  const short = moments({ ...film, runtime: 1, firstSand: 0, reveal: 0.6, shots: [], beats: [] })
  assert.ok(short.length >= 2 && short.length <= 4)
})

const frame = (n, kind, extra = {}) => ({ n, kind, label: kind, time: n, shot: 'Wide', ...extra })

test('automatic checks report the facts a phone viewer would notice', () => {
  const late = { ...film, firstSand: 3.4, shots: [...film.shots, { name: 'Arm', from: 29.6, to: 30 }] }
  const frames = [
    frame(1, 'pip', { pip: { x: 0.5, y: 0.4, width: 0.04 } }),
    frame(2, 'pip', { pip: { x: 0.92, y: 0.6, width: 0.12 } }),
    frame(3, 'pip'),
    frame(4, 'pip', { pip: { x: 0.5, y: 0.5, width: 0.12 } }),
    frame(5, 'end', { pip: { x: 0.5, y: 0.5, width: 0.1 }, drawing: { visible: 0.8, box: [0.1, 0.2, 0.9, 0.7] } }),
  ]
  const found = checks(late, frames, { vertical: true, scout: true })
  assert.match(found[0], /3\.4s/)
  assert.ok(found.some(f => f.startsWith('#1') && /4% of the frame width/.test(f)))
  assert.ok(found.some(f => f.startsWith('#2') && /TikTok/.test(f)))
  assert.ok(found.some(f => f.startsWith('#3') && /out of the picture/.test(f)))
  assert.ok(!found.some(f => f.startsWith('#4')))
  assert.ok(found.some(f => f.startsWith('#5') && /80% of the drawing/.test(f)))
  assert.ok(found.some(f => f.startsWith('#5') && /in front of the finished drawing/.test(f)))
  assert.ok(found.some(f => /Arm at 29\.6s lasts only 0\.4s/.test(f)))
  // Without Scout, or outside 9:16, the Mica and caption checks do not apply.
  const quiet = checks(film, frames.slice(0, 3), { vertical: false, scout: false })
  assert.deepEqual(quiet, [])
  // Flag an under-framed reveal where the finished drawing occupies too little of the frame.
  const tiny = checks(film, [frame(1, 'end', { drawing: { visible: 1, box: [0.3, 0.3, 0.7, 0.65] } })], { vertical: false, scout: false })
  assert.ok(tiny.some(f => /40% of the frame/.test(f)))
  assert.ok(underInterface(0.5, 0.9) && underInterface(0.95, 0.5) && !underInterface(0.5, 0.5))
})

test('the manifest numbers frames for the contact sheet in percentages', () => {
  const frames = [frame(1, 'opening', { drawing: { visible: 1, box: [0, 0, 1, 1] } }), frame(2, 'pip', { pip: { x: 0.25, y: 0.5, width: 0.111 } })]
  const data = manifest(film, frames, ['A check'], true)
  assert.match(data.sheet, /#1-#2/)
  assert.match(data.sheet, /reference photo/)
  assert.deepEqual(data.frames[1].pip, { xPercent: 25, yPercent: 50, widthPercent: 11 })
  assert.equal(data.frames[0].drawingVisiblePercent, 100)
  assert.deepEqual(data.shots[1], ['Detail', 6, 8, 'surprise'])
  assert.deepEqual(data.checks, ['A check'])
})

test('story timing exposes each beat in screen seconds, after a pause', () => {
  const markers = [{ start: 0, name: 'Wide' }, { start: 0.5, name: 'Detail', acting: [beat] }]
  const timing = storyTime(markers, 10)
  assert.equal(timing.beats.length, 1)
  assert.equal(timing.beats[0].beat, beat)
  assert.ok(Math.abs(timing.beats[0].from - 7.5) < 1e-9)
  assert.ok(timing.beats[0].to - timing.beats[0].from >= 1)
  assert.ok(Math.abs(timing.seconds - 10.5) < 1e-9)
})

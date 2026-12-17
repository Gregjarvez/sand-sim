import test from 'node:test'
import assert from 'node:assert/strict'
import { bounds, change, changes, contactMap, cutOut, merge, mergeChosen, moveCuts, retime, shotsIn, split, thinOut } from '../src/story/cut.ts'
import { validBeats } from '../src/robot/acting.ts'
import { cues, readStory } from '../src/story/story.ts'
import { storyTime } from '../src/story/storyTime.ts'

const beat = (at, extra = {}) => ({
  at, seconds: 1, pause: 0, reaction: 'curious', gaze: 'auto', gesture: 'auto', ears: 'auto', chirp: 'none', ...extra,
})
const cut = () => [
  { start: 0, name: 'Wide' },
  { start: 0.2, name: 'Artwork', continuous: true, acting: [beat(50)] },
  { start: 0.4, name: 'Detail', insert: 'Deposit' },
  { start: 0.5, name: 'Artwork', continuous: true, rejoin: 0.8 },
  { start: 0.8, name: 'Reveal' },
]
const starts = list => list.map(m => m.start)
// Where each beat falls in the film, whichever shot holds it.
const beatsAt = list => cues(list).flatMap(c => (c.acting ?? []).map(b => +(c.start + (c.end - c.start) * b.at / 100).toFixed(6)))

test('a cut splits one shot in place and keeps its beats where they were', () => {
  const before = cut(), list = split(before, 0.35, 0.01)
  assert.deepEqual(starts(list), [0, 0.2, 0.35, 0.4, 0.5, 0.8])
  assert.deepEqual([list[2].name, list[2].continuous], ['Artwork', true])
  assert.deepEqual(beatsAt(list), beatsAt(before))
  assert.equal(split(before, 0.405, 0.01), undefined, 'Too close to a cut')
  assert.equal(split(before, 0.6, 0.01)[4].rejoin, undefined, 'The second half does not glide in again')
  assert.deepEqual(before, cut(), 'The original list is untouched')
})

test('a merged shot gives its time and beats to the one before', () => {
  const before = cut(), list = merge(before, [1])
  assert.deepEqual(starts(list), [0, 0.4, 0.5, 0.8])
  assert.deepEqual(beatsAt(list), beatsAt(before))
  assert.ok(validBeats(list[0].acting))
  const first = merge(before, [0])
  assert.deepEqual([first[0].start, first[0].name], [0, 'Artwork'])
  assert.deepEqual(beatsAt(first), beatsAt(before))
  assert.equal(merge(before, [0, 1, 2, 3, 4]), undefined, 'A film needs one shot')
  assert.deepEqual(starts(mergeChosen(before, [1, 2, 3])), [0, 0.2, 0.8], 'A run becomes its first shot')
  assert.deepEqual(starts(mergeChosen(before, [1, 3])), [0, 0.4, 0.8], 'Scattered shots each merge back')
  assert.deepEqual(starts(thinOut(before, [0, 1, 2, 3])), [0, 0.4, 0.8])
})

test('a moved cut stays between its neighbours', () => {
  assert.deepEqual(bounds(cut(), 2, 0.01).map(v => +v.toFixed(6)), [0.21, 0.49])
  assert.equal(retime(cut(), 2, 0.9, 0.01)[2].start, 0.49)
  assert.equal(retime(cut(), 2, 0.3, 0.01)[2].start, 0.3)
})

test('a passage cut out takes no time and the film skips it both ways', () => {
  const list = cutOut(cut(), [1, 2], true)
  const time = storyTime(list, 100)
  assert.ok(Math.abs(time.seconds - 70) < 1e-9)
  assert.equal(time.retimed, true)
  assert.equal(time.beats.length, 0, 'Beats in the passage go with it')
  assert.ok(Math.abs(time.sourceAt(19.9) - 0.199) < 1e-9)
  assert.equal(time.sourceAt(20), 0.5)
  assert.equal(time.screenAt(0.3), 20)
  assert.equal(time.screenAt(0.5), 20)
  assert.ok(Math.abs(time.screenAt(0.6) - 30) < 1e-9)
  assert.equal(cutOut(cut(), [0, 1, 2, 3, 4], true), undefined)
  const back = cutOut(list, [1, 2], false)
  assert.deepEqual(JSON.parse(JSON.stringify(back)), cut())
  assert.deepEqual(readStory({ markers: list }).markers, list)
  assert.equal(readStory({ markers: [{ start: 0, name: 'Wide', out: true }] }).markers, undefined)
  assert.equal(readStory({ markers: [{ start: 0, name: 'Wide', out: 1 }] }).markers, undefined)
})

test('cutting out the first or last shot moves the start or the end', () => {
  const time = storyTime(cutOut(cut(), [0, 4], true), 100)
  assert.equal(time.sourceAt(0), 0.2)
  assert.ok(time.finish < 0.8 && time.finish > 0.799)
  assert.equal(time.sourceAt(time.seconds), time.finish)
  assert.equal(storyTime(cutOut(cut(), [2], true), 100).finish, 1)
})

test('sound jumps with the picture and fades at the join', () => {
  class Buffer {
    constructor({ length, numberOfChannels }) { this.length = length; this.numberOfChannels = numberOfChannels; this.data = Array.from({ length: numberOfChannels }, () => new Float32Array(length)) }
    getChannelData(i) { return this.data[i] }
  }
  globalThis.AudioBuffer ??= Buffer
  const rate = 48000, source = new Buffer({ length: 4 * rate, numberOfChannels: 1 })
  source.getChannelData(0).forEach((_, i, a) => { a[i] = Math.floor(i / rate) + 1 })
  const time = storyTime([{ start: 0, name: 'Wide' }, { start: 0.25, name: 'Detail', out: true }, { start: 0.75, name: 'Reveal' }], 4)
  const out = time.audio(source).getChannelData(0)
  const at = seconds => out[Math.round(seconds * out.length / time.seconds)]
  assert.equal(at(0.5), 1)
  assert.ok(Math.abs(at(0.9999)) < 0.1)
  assert.ok(Math.abs(at(1.0001)) < 0.2)
  assert.equal(at(1.5), 4)
})

test('each change from the automatic cut undoes by itself', () => {
  const auto = cut()
  assert.deepEqual(changes(auto, auto), [])
  let list = change(auto, [1], { zoom: 1.3 })
  list = retime(list, 3, 0.55, 0.01)
  list = merge(list, [2])
  list = split(list, 0.7, 0.01)
  list = change(list, [0], { out: true })
  const found = changes(list, auto)
  assert.deepEqual(found.map(c => c.kind), ['out', 'changed', 'merged', 'moved', 'added'])
  for (let i = 0; i < 8 && changes(list, auto).length; i++) list = changes(list, auto)[i % 2 ? 0 : changes(list, auto).length - 1].undo()
  assert.deepEqual(changes(list, auto), [])
  assert.deepEqual(starts(list), starts(auto))
})

test('a shot belongs to the scene that holds its middle', () => {
  assert.deepEqual(shotsIn(cues(cut()), 0, 0.42), [0, 1])
  assert.deepEqual(shotsIn(cues(cut()), 0.42, 1.001), [2, 3, 4])
})

test('a moment that is cut out gives way to the next one in the film', () => {
  const time = storyTime(cutOut(cut(), [1, 4], true), 100)
  const [, out, next] = cut()
  assert.equal(time.shown(out.start), next.start)
  assert.equal(time.shown((out.start + next.start) / 2), next.start)
  assert.equal(time.shown(next.start), next.start)
  assert.equal(time.shown(1), time.finish)
})

test('shots left out together count as one change and come back together', () => {
  const list = cutOut(cut(), [1, 2, 4], true)
  const found = changes(list, cut())
  assert.deepEqual(found.map(c => [c.kind, c.count]), [['out', 2], ['out', 1]])
  assert.deepEqual(found[0].undo().map(m => !!m.out), [false, false, false, false, true])
})

test('cuts closer than one picture apart are the same cut', () => {
  const moved = cut().map((m, i) => i === 2 ? { ...m, start: m.start + 0.0003 } : m)
  assert.equal(changes(moved, cut(), 0.001).length, 0)
  assert.equal(changes(moved, cut()).length, 1)
})

test('a longer hold keeps the cuts beside it as far from its start and its end', () => {
  const clock = hold => ({ duration: 20 + hold, firstContact: 1, samples: [0, 1, 1 + hold, 2 + hold].map(t => ({ t })) })
  const before = clock(4), after = clock(8)
  const at = pause => [1.5, 2.5, 5.5, 6.5].map(t => Math.round(contactMap(before, after, { pause })(t / before.duration) * after.duration * 100) / 100)
  assert.deepEqual(at('ends'), [1.5, 2.5, 9.5, 10.5])
  assert.deepEqual(at('start'), [1.5, 2.5, 5.5, 10.5])
  assert.deepEqual(at('stretch'), [1.5, 3, 9, 10.5])
  // A shorter hold never lets two cuts change places.
  const shorter = contactMap(before, clock(1), { pause: 'ends' })
  const list = moveCuts([0, 2.2, 3.5, 4.6, 5.8].map(t => ({ start: t / before.duration, name: 'Wide' })), shorter)
  assert.deepEqual(list.map(m => Math.round(m.start * 21 * 100) / 100), [0, 2.2, 2.5, 2.8])
})

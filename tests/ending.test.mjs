import assert from 'node:assert/strict'
import test from 'node:test'
import { required, views } from '../src/lightbox/camera.ts'
import { schedule } from '../src/lightbox/changer.ts'
import { frameSubject } from '../src/lightbox/cinematic.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { pivotPath, pourHeight } from '../src/lightbox/pivot.ts'
import { retreatTime, timeline } from '../src/lightbox/prelude.ts'
import { height, width } from '../src/lightbox/sand.ts'
import { readStory } from '../src/lightbox/story.ts'

const base = { ...views.crane, distance: 74, stop: 16 }
const inFrame = (view, x, y, orientation) => required(view, x, y, 0, 0, orientation) <= view.distance

test('the arm folds back behind the rack once the drawing is finished', () => {
  const strokes = [
    { tool: 'finger', action: 'pour', radius: 20, points: [[400, 300], [700, 500]] },
    { tool: 'finger', radius: 8, points: [[600, 400], [800, 420]] },
  ]
  const motion = gestures(strokes)
  const tools = schedule(motion.samples, 'sleeve', pourHeight)
  const clock = timeline(motion, false, true, 1, tools)
  assert.ok(clock.duration >= clock.firstContact + tools.end + retreatTime)
  const path = pivotPath(motion.samples, clock, { elbow: 'right', head: 'sleeve', clearance: 14 })
  const parked = path.pose(clock.firstContact + tools.end)
  const end = path.pose(clock.duration)
  assert.ok(parked.y > -60, 'the last exchange ends at the rim')
  // Far enough back that the key light throws the head's shadow off the glass.
  assert.ok(end.y < -300 && end.z > parked.z)
  // The move eases out of the rest pose rather than jumping.
  const early = path.pose(clock.firstContact + tools.end + 0.05)
  assert.ok(Math.hypot(early.x - parked.x, early.y - parked.y) < 10)
})

test('a vertical film ends on the subject, cropped to its key detail without leaving the glass', () => {
  // A photo whose subject spans the tray, with a face near the top.
  const subject = { body: [80, 40, 1280, 900], key: [520, 120, 840, 420] }
  const view = frameSubject(subject, base, 0, 'portrait')
  assert.ok(view.distance < base.distance)
  for (const [x, y] of [[560, 160], [800, 160], [560, 380], [800, 380]]) assert.ok(inFrame(view, x, y, 'portrait'))
  // Nothing beyond the rim is in the picture.
  for (const [x, y] of [[680, -5], [680, height + 5]]) assert.ok(!inFrame(view, x, y, 'portrait'))

  // A small figure is framed whole and closer still.
  const small = frameSubject({ body: [560, 400, 800, 700], key: [600, 420, 760, 560] }, base, 0, 'portrait')
  for (const [x, y] of [[560, 400], [800, 700]]) assert.ok(inFrame(small, x, y, 'portrait'))
  assert.ok(!inFrame(small, 680, -5, 'portrait'))

  // A landscape film keeps the subject's width where the glass allows it.
  const wide = frameSubject(subject, base, 0, 'landscape')
  assert.ok(!inFrame(wide, -5, height / 2, 'landscape') && !inFrame(wide, width + 5, height / 2, 'landscape'))
  assert.ok(wide.distance > view.distance)
})

test('the story keeps a valid subject and drops a malformed one', () => {
  const subject = { body: [10, 20, 300, 400], key: [50, 60, 120, 140] }
  assert.deepEqual(readStory({ subject }).subject, subject)
  assert.equal(readStory({ subject: { body: [10, 20, 5, 400], key: subject.key } }).subject, undefined)
  assert.equal(readStory({ subject: { body: subject.body } }).subject, undefined)
})

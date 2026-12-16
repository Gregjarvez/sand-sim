import assert from 'node:assert/strict'
import test from 'node:test'
import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { cliModel, consult } from '../server/studio.ts'
import { brief } from '../src/studio/contract.ts'
import { compileSequence, sequencePlan } from '../src/studio/sequence.ts'
import { compositionTitle, scenes } from '../src/lightbox/composition.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { width, height } from '../src/lightbox/sand.ts'

const line = { gesture: 'pour', width: 20, copies: 2, rotate: 30, grow: 2, points: [{x: 4,y: 50},{x: 96,y: 50}] }
const part = { title: 'Rain', meaning: 'A drop falls.', hold: 3, transition: 'continue', marks: [line, { ...line, gesture: 'carve' }] }
const plan = { title: 'Water', motif: { shape: 'circle', x: 50, y: 50, radius: 8 }, scenes: [part, { ...part, title: 'Sea', transition: 'tides' }] }
const request = { intent: 'compose', question: 'Water changing shape', scene: '{}', history: [], attachment: 'none' }

for (const provider of ['claude', 'codex']) {
  test(provider + ' can compose without a photo and rejects malformed plans', async () => {
    const job = brief.parse({ ...request, provider })
    assert.ok(!brief.safeParse({ ...job, attachment: 'frame', image: 'data:image/jpeg;base64,/9j/2Q==' }).success)
    let result = plan
    const model = cliModel(provider, async (name, args, dir, input) => {
      assert.ok(input.includes(request.question) && input.includes('shared motif'))
      if (name === 'codex') {
        await writeFile(join(dir, 'result.json'), JSON.stringify(result))
        return ''
      }
      return JSON.stringify({ type: 'result', structured_output: result })
    })
    const signal = new AbortController().signal
    assert.deepEqual(await consult(job, signal, model), plan)
    result = { ...plan, scenes: [part] }
    await assert.rejects(consult(job, signal, model), { name: 'AI_NoObjectGeneratedError' })
  })
}

test('crossings split at the shared motif and tool travel stays on the glass', () => {
  for (const shape of ['circle', 'crescent', 'diamond', 'seed']) {
    const score = sequencePlan.parse({ ...plan, motif: { ...plan.motif, shape } })
    const marks = compileSequence(score)
    assert.equal(compositionTitle(marks), plan.title)
    const chapters = scenes(marks)
    assert.deepEqual(chapters.map(s => s.title), ['Rain', 'Sea'])
    assert.ok(marks.every(mark => mark.action !== 'lift'))
    if (shape === 'circle') {
      const turn = marks[chapters[0].end]
      assert.ok(turn.expression.gather)
      assert.ok(turn.points.length > 50)
      assert.ok(marks.slice(0, 7).every(s => s.action === 'pour'))
    }
    assert.deepEqual(compileSequence(score), marks)
    const { samples } = gestures(marks.slice(chapters[0].end + 1))
    for (const s of samples) {
      assert.ok(Number.isFinite(s.t) && s.x >= 0 && s.y >= 0 && s.x <= width && s.y <= height)
      assert.ok(Math.hypot(s.x - width / 2, s.y - height / 2) > height * 0.08 + s.r)
    }
  }
})

test('rejects excessive or invisible instructions before playback', () => {
  assert.ok(!sequencePlan.safeParse({ ...plan, motif: { ...plan.motif, radius: 99 } }).success)
  const inside = { ...line, points: [{ x: 50, y: 50 }] }
  assert.throws(() => compileSequence({ ...plan, scenes: [part, { ...part, marks: [inside, inside] }] }), /drawable/)
  const repeated = { ...line, copies: 16 }
  assert.throws(() => compileSequence({ ...plan, scenes: [part, { ...part, marks: Array(8).fill(repeated) }] }), /repeated|dense/)
})

test('stylised compositions keep the whip profile on both sides of a shared motif', () => {
  const whip = { ...line, gesture: 'whip', copies: 1, width: 68 }
  const scene = { ...part, marks: [whip, { ...whip, rotate: 30 }] }
  const score = sequencePlan.parse({ ...plan, scenes: [scene, part] })
  const marks = compileSequence(score).filter(s => s.grip === 'stream')
  assert.equal(marks.length, 4)
  for (const mark of marks) {
    const { samples } = gestures([mark])
    assert.equal(samples[0].r, 0)
    assert.equal(samples.at(-1).r, 0)
    assert.ok(Math.max(...samples.map(s => s.r)) > 33)
    assert.ok(samples.every(s => Math.hypot(s.x - width / 2, s.y - height / 2) > height * 0.08 + s.r))
  }
})

test('new gestures expand before clipping each strand around the shared light', () => {
  for (const kind of ['fan', 'frond', 'ripples', 'beads', 'curl', 'cast', 'pluck']) {
    const guide = { ...line, gesture: kind, width: 30, copies: 1 }
    const next = { ...part, marks: [guide, { ...guide, width: 24 }] }
    const score = sequencePlan.parse({ ...plan, scenes: [part, next] })
    const marks = compileSequence(score)
    const expanded = marks.slice(scenes(marks)[0].end + 1)
    if (['fan', 'frond', 'ripples'].includes(kind)) assert.ok(expanded.length > 4)
    for (const s of gestures(expanded).samples) {
      assert.ok(Math.hypot(s.x - width / 2, s.y - height / 2) > height * 0.08 + s.r)
    }
  }
})

test('a sharp bend cannot take a shortcut across the light between two safe knots', () => {
  for (const [gesture, widthPx, knots] of [
    ['frond', 102, [[10, 4], [82, 88], [59, 94], [90, 18], [26, 71]]],
    ['fan', 76, [[65, 33], [64, 80], [37, 32], [58, 81], [33, 67]]],
  ]) {
    const guide = { ...line, gesture, width: widthPx, copies: 1, points: knots.map(([x, y]) => ({ x, y })) }
    const next = { ...part, marks: [guide, { ...guide, width: widthPx / 2 }] }
    const marks = compileSequence(sequencePlan.parse({ ...plan, scenes: [part, next] }))
    const { samples } = gestures(marks.slice(scenes(marks)[0].end + 1))
    assert.ok(samples.length > 100)
    for (const s of samples) assert.ok(Math.hypot(s.x - width / 2, s.y - height / 2) > height * 0.08 + s.r, gesture)
  }
})

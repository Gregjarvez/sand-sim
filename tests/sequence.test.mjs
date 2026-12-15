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

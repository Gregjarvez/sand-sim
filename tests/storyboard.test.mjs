import assert from 'node:assert/strict'
import test from 'node:test'
import { createFalClient } from '@fal-ai/client'
import { illustrate } from '../server/illustrate.ts'
import { cliModel, consult } from '../server/studio.ts'
import { brief } from '../src/studio/contract.ts'
import { pictureModel, pictureModelIds } from '../src/studio/pictureModels.ts'

const signal = new AbortController().signal
const question = 'A robin watching the sky'
const image = 'data:image/jpeg;base64,/9j/2Q=='

const edit = (change) => ({ do: 'add', id: null, after: null, title: null, prompt: null, direction: null, entrance: null, hold: null, text: null, ...change })

test('the board AI reads the board and its history and answers with edits', async () => {
  const reply = { message: 'Two scenes.', edits: [edit({ id: 'a', title: 'Perched', prompt: question })] }
  const job = brief.parse({
    intent: 'board', provider: 'claude', attachment: 'photo', image, question, scene: '{"scenes":[{"id":"k1"}]}',
    history: [{ role: 'user', text: 'Earlier idea' }, { role: 'assistant', text: 'Earlier reply' }],
  })
  const model = cliModel('claude', async (_name, _args, _dir, input) => {
    for (const part of ['recognisable', question, 'Earlier reply', 'k1', image.split(',')[1]]) assert.ok(input.includes(part), part)
    return JSON.stringify({ type: 'result', structured_output: reply })
  })
  assert.deepEqual(await consult(job, signal, model), reply)
  reply.edits[0].do = 'publish'
  await assert.rejects(consult(job, signal, model), { name: 'AI_NoObjectGeneratedError' })
  assert.ok(!brief.safeParse({ ...job, intent: 'illustrate' }).success, 'pictures carry no conversation')
})

// The real client against a pretend fal.ai queue: submit, status, result.
function queue(answer) {
  const sent = []
  const client = createFalClient({ credentials: 'test-key', retry: { maxRetries: 0 }, fetch: async (url, options) => {
    sent.push({ url: String(url), options })
    const path = new URL(url).pathname
    if (path.endsWith('/status')) return Response.json({ status: 'COMPLETED', request_id: 'r1' })
    if (path.endsWith('/requests/r1')) return answer()
    return Response.json({ request_id: 'r1' })
  } })
  return { sent, client }
}

test('every picture model creates the first scene and edits the previous picture after it', async () => {
  const seen = new Set()
  for (const pictureModel of pictureModelIds) for (const previous of [undefined, image]) {
    const { sent, client } = queue(() => Response.json({ images: [{ url: image }] }))
    const job = brief.parse({ intent: 'illustrate', pictureModel, provider: 'claude', question, scene: '{}', history: [],
      attachment: previous ? 'photo' : 'none', image: previous })
    assert.deepEqual(await illustrate(job, signal, 'test-key', client), { image })
    const [{ url, options }] = sent
    assert.equal(new URL(url).host, 'queue.fal.run')
    assert.equal(/\/edit(-image)?\/?$/.test(new URL(url).pathname), !!previous)
    seen.add(url)
    assert.equal(options.headers.Authorization, 'Key test-key')
    assert.ok(!options.body.includes('test-key'))
    const input = JSON.parse(options.body)
    assert.ok(input.prompt.includes(question))
    assert.deepEqual(input.image_urls, previous && [previous])
    assert.equal(input.sync_mode, true)
    assert.equal(input.num_images, 1)
  }
  assert.equal(seen.size, pictureModelIds.length * 2)
})

test('boards saved with the old providers open with the matching model', () => {
  assert.equal(pictureModel('gemini'), 'nano-banana-3')
  assert.equal(pictureModel('openai'), 'gpt-image-sunburst')
  assert.equal(pictureModel('seedream-5.5'), 'seedream-5.5')
  assert.equal(pictureModel(undefined), 'nano-banana-3')
})

test('a missing key, a refusal and an unusable answer leave no picture to apply', async () => {
  const attempt = answer => illustrate({ question }, signal, 'test-key', queue(answer).client)
  await assert.rejects(illustrate({ question }, signal, ''), /FAL_KEY/)
  await assert.rejects(attempt(() => Response.json({ detail: 'No' }, { status: 401 })), /did not accept FAL_KEY/)
  await assert.rejects(attempt(() => Response.json({ detail: 'Locked' }, { status: 403 })), /balance/)
  await assert.rejects(attempt(() => Response.json({ detail: [{ loc: ['body'], msg: 'Flagged by the filter', type: 'x' }] }, { status: 422 })), /Nano Banana 3 could not.*Flagged/)
  await assert.rejects(attempt(() => Response.json({}, { status: 500 })), /\(500\)/)
  await assert.rejects(attempt(() => Response.json({ images: [{ url: 'https://example.org/a.jpg' }] })), /no usable picture/)
})

test('cancelling a picture cancels it at fal.ai', async () => {
  const stop = new AbortController()
  let cancelled
  const sent = new Promise(resolve => { cancelled = resolve })
  const client = createFalClient({ credentials: 'test-key', fetch: async (url, { method }) => {
    const { pathname } = new URL(url)
    if (pathname.endsWith('/cancel')) cancelled(method + ' ' + pathname)
    if (pathname.endsWith('/status')) stop.abort()
    return Response.json({ status: 'IN_PROGRESS', request_id: 'r1', logs: [] })
  } })
  await assert.rejects(illustrate({ question }, stop.signal, 'test-key', client), { name: 'AbortError' })
  assert.equal(await sent, 'PUT /google/nano-banana-3/requests/r1/cancel')
})

test('Director receives the tray contact sheet and validates structured scene plans', async () => {
  const plan = {
    marks: [], shots: [], artist: { detail: 60, contrast: 100, texture: 40, relief: 30, regions: [], passes: 2 },
    transition: 'isolate', subject: { x: 45, y: 60, radius: 15 }, hold: 3, note: 'Leave the robin in place.',
  }
  const request = { intent: 'direct', provider: 'claude', attachment: 'photo', image, question, scene: 'Scene two', history: [] }
  assert.ok(!brief.safeParse({ ...request, attachment: 'none', image: undefined }).success)
  const model = cliModel('claude', async (_name, _args, _dir, input) => {
    assert.ok(input.includes('simulated tray') && input.includes('Scene two') && input.includes(question))
    return JSON.stringify({ type: 'result', structured_output: plan })
  })
  assert.deepEqual(await consult(brief.parse(request), signal, model), plan)
  plan.hold = 100
  await assert.rejects(consult(brief.parse(request), signal, model), { name: 'AI_NoObjectGeneratedError' })
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { illustrate, illustrateGemini } from '../server/illustrate.ts'
import { cliModel, consult } from '../server/studio.ts'
import { brief } from '../src/studio/contract.ts'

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

test('only later scenes edit an existing JPEG and the credential stays in the authorization header', async () => {
  for (const previous of [undefined, image]) {
    const result = await illustrate({ question, image: previous }, signal, 'test-key', async (url, options) => {
      assert.equal(options.signal, signal)
      assert.equal(options.headers.get('Authorization'), 'Bearer test-key')
      assert.ok(url.endsWith(previous ? '/images/edits' : '/images/generations'))
      const data = previous ? Object.fromEntries(options.body) : JSON.parse(options.body)
      assert.ok(data.prompt.includes(question))
      assert.ok(!JSON.stringify(data).includes('test-key'))
      if (previous) assert.equal(data['image[]'].type, 'image/jpeg')
      assert.equal(data.output_format, 'jpeg')
      return Response.json({ data: [{ b64_json: image.split(',')[1] }] })
    })
    assert.deepEqual(result, { image })
  }
})

test('missing key and unsuccessful requests leave no image to apply', async () => {
  await assert.rejects(illustrate({ question }, signal, ''), /OPENAI_API_KEY/)
  await assert.rejects(illustrate({ question }, signal, 'test', async () => new Response('', { status: 429 })), /429/)
})

test('Gemini uses the preceding frame for edits and returns the final image only', async () => {
  for (const previous of [undefined, image]) {
    const result = await illustrateGemini({ question, image: previous }, signal, 'fake-key', async (url, options) => {
      assert.ok(url.endsWith('/gemini-nano-banana-3:generateContent'))
      assert.equal(options.headers['x-goog-api-key'], 'fake-key')
      assert.ok(!options.body.includes('fake-key'))
      const parts = JSON.parse(options.body).contents[0].parts
      assert.ok(parts.at(-1).text.includes(question))
      assert.equal(parts.length, previous ? 2 : 1)
      if (previous) assert.equal(parts[0].inlineData.data, previous.split(',')[1])
      return Response.json({ candidates: [{ content: { parts: [
        { thought: true, inlineData: { mimeType: 'image/png', data: 'preview' } },
        { inlineData: { mimeType: 'image/png', data: 'aW1hZ2U=' } },
      ] } }] })
    })
    assert.equal(result.image, 'data:image/png;base64,aW1hZ2U=')
  }
  await assert.rejects(illustrateGemini({ question }, signal, ''), /GEMINI_API_KEY/)
  await assert.rejects(illustrateGemini({ question }, signal, 'test', async () => Response.json({})), /no usable image/)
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

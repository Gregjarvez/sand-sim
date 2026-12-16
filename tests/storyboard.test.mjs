import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { createFalClient } from '@fal-ai/client'
import { illustrate } from '../server/illustrate.ts'
import { cliModel, consult } from '../server/studio.ts'
import { applyEdits, blank, describeBoard } from '../src/studio/board.ts'
import { brief } from '../src/studio/contract.ts'
import { pictureModel, pictureModelIds } from '../src/studio/pictureModels.ts'
import { boardDirections, boardReply } from '../src/studio/storyboard.ts'

const signal = new AbortController().signal
const question = 'A robin watching the sky'
const image = 'data:image/jpeg;base64,/9j/2Q=='

const edit = (change) => ({ do: 'add', id: null, after: null, title: null, prompt: null, direction: null, entrance: null, hold: null, text: null, ...change })

test('a story alone gets the visual poem instructions and can carry a transformation card into revisions', async () => {
  const story = 'A sailor dreams of home.'
  const job = brief.parse({
    intent: 'board', provider: 'codex', attachment: 'none', question: story, scene: describeBoard(blank()), history: [],
  })
  const plan = { message: 'A curve connects the sea and sleep.', edits: [
    edit({ do: 'film', title: 'Home', text: 'Soft ink washes. A deep curve returns.' }),
    edit({ id: 'a', title: 'Adrift', prompt: 'A solitary sailor in a dark curved hull.' }),
    edit({ id: 'b', title: 'Stillness', prompt: 'Keep the dark curve in place on a pale wash.',
      direction: 'Let the water recede around the curve.', entrance: 'carry', hold: 3 }),
    edit({ id: 'c', title: 'Rest', prompt: 'Keep the curve as the closed lid of a sleeping face.', entrance: 'carry' }),
  ] }
  const model = cliModel('codex', async (_name, _args, dir, input) => {
    assert.ok(input.includes(story))
    assert.match(input, /wordless visual poem/)
    assert.match(input, /visual\s+associations before deciding on a plot/)
    assert.match(input, /different dramatic question/)
    assert.match(input, /replace the predictable events/)
    assert.match(input, /Preserve\s+specific events the user requested/)
    assert.match(input, /transformation scene in every new film/)
    assert.match(input, /what survives this change, what gives way and what visibly takes its place/)
    assert.match(input, /Check the reveal in isolation/)
    assert.match(input, /part of the intact subject/)
    assert.match(input, /D8WEWfBpQU4[\s\S]*eyelid/)
    assert.match(input, /wESbU205ehc[\s\S]*bend of the arm/)
    assert.match(input, /9n0P6imn_80[\s\S]*laptop/)
    assert.match(input, /JLJiYl06oX8[\s\S]*pocket watch/)
    await writeFile(join(dir, 'result.json'), JSON.stringify(plan))
  })
  const reply = await consult(job, signal, model)
  const { board } = applyEdits(blank(), reply.edits)
  const next = JSON.parse(describeBoard(board))
  assert.equal(next.brief, plan.edits[0].text)
  assert.deepEqual(next.scenes.map(scene => scene.title), ['Adrift', 'Stillness', 'Rest'])
  for (const key of ['prompt', 'direction', 'entrance', 'hold']) assert.equal(next.scenes[1][key], plan.edits[2][key])
})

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

test('the worked reply makes usable cards and saves the wing for the last illustration', async () => {
  // Run the actual example through the same schema, card limits and picture requests as a new film.
  const example = boardDirections.split('\n').find(line => line.startsWith('{"message":'))
  const { edits } = boardReply.parse(JSON.parse(example))
  const { board } = applyEdits(blank(), edits)
  const { scenes } = JSON.parse(describeBoard(board))
  assert.deepEqual(scenes.map(s => s.entrance), ['opening', 'carry', 'carry'])
  assert.ok(scenes[2].hold > scenes[1].hold)
  const cards = edits.filter(e => e.do === 'add')
  const prompts = []
  for (const [i, scene] of scenes.entries()) {
    for (const key of ['title', 'prompt', 'direction', 'hold']) assert.equal(scene[key], cards[i][key])
    const { sent, client } = queue(() => Response.json({ images: [{ url: image }] }))
    await illustrate({ question: scene.prompt, image: i ? image : undefined }, signal, 'test-key', client)
    const input = JSON.parse(sent[0].options.body)
    assert.equal(input.prompt.includes(scene.direction), false)
    assert.equal(input.prompt.includes(board.idea), false)
    assert.ok(input.prompt.includes(scene.prompt))
    prompts.push(input.prompt)
  }
  assert.match(prompts[0], /leaf/)
  assert.match(prompts[1], /arch/)
  assert.doesNotMatch(prompts.slice(0, 2).join(' '), /\b(wing|feather|beak)s?\b/i)
  assert.match(prompts[2], /\bwing\b/)
})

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
    assert.match(input.prompt, /deliberate ambiguity/)
    assert.equal(input.prompt.includes('Align only the features explicitly retained'), !!previous)
    assert.equal(input.prompt.includes('position, scale, angle'), !!previous)
    assert.equal(input.prompt.includes('Fully redraw replaced areas'), !!previous)
    assert.doesNotMatch(input.prompt, /pocket watch|JLJiYl06oX8|birds on a wire|broken bough/)
    assert.doesNotMatch(input.prompt, /D8WEWfBpQU4|wESbU205ehc|9n0P6imn_80|The Dry Place/)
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
    assert.match(input, /never draw its revealing details early/)
    assert.match(input, /Never restore a vanished feature/)
    assert.match(input, /order natural/)
    assert.doesNotMatch(input, /held back and drawn through every pass|The Dry Place/)
    return JSON.stringify({ type: 'result', structured_output: plan })
  })
  assert.deepEqual(await consult(brief.parse(request), signal, model), plan)
  plan.hold = 100
  await assert.rejects(consult(brief.parse(request), signal, model), { name: 'AI_NoObjectGeneratedError' })
})

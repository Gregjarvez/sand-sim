import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cliModel, consult, models, registry } from '../server/studio.ts'
import { brief } from '../src/studio/contract.ts'
import { tools, toolFor } from '../src/lightbox/changer.ts'
import { directShots, drawMarks } from '../src/studio/direction.ts'

const photo = 'data:image/jpeg;base64,/9j/2Q=='
const request = { history: [], scene: '{}', question: 'What stands out?', attachment: 'photo', image: photo }
const reply = { message: 'Try a close-up.', artist: null, shots: [], changes: [], marks: [] }

for (const provider of ['codex', 'claude']) {
  test(provider + ' sends image and context through the SDK and cleans up after the CLI', async () => {
    let temp
    const model = cliModel(provider, async (cli, args, directory, input) => {
      temp = directory
      assert.equal(cli, provider)
      assert.ok(!args.join(' ').includes(request.question))
      assert.ok(!args.includes('--model'))
      assert.ok(input.includes(request.question))
      if (provider === 'codex') {
        assert.equal((await readFile(directory + '/image.jpg')).toString('base64'), photo.split(',')[1])
        const schema = JSON.parse(await readFile(directory + '/answer.json'))
        assert.equal(schema.type, 'object')
        assert.ok(schema.required.includes('changes'))
        assert.ok(schema.properties.artist.anyOf[0].required.includes('palette'))
        assert.ok(schema.properties.marks.items.required.includes('material'))
        assert.ok(schema.properties.changes.items.properties.control.enum.includes('light-brightness'))
        assert.deepEqual(schema.properties.marks.items.properties.tool.enum, Object.keys(tools))
        await writeFile(directory + '/result.json', JSON.stringify(reply))
        return ''
      }
      const content = JSON.parse(input).message.content
      assert.equal(content[1].source.data, photo.split(',')[1])
      return JSON.stringify({ type: 'result', structured_output: reply })
    })
    assert.deepEqual(await consult({ ...request, provider }, new AbortController().signal, model), reply)
    await assert.rejects(stat(temp), { code: 'ENOENT' })
  })
}

test('a chosen model reaches each CLI as its own argument, through the registry', async () => {
  for (const [provider, id] of [['codex', 'gpt-6.3-astra'], ['claude', 'opus']]) {
    let passed
    const model = cliModel(
      provider,
      async (cli, args, directory) => {
        passed = args[args.indexOf('--model') + 1]
        if (provider === 'codex') {
          await writeFile(directory + '/result.json', JSON.stringify(reply))
          return ''
        }
        return JSON.stringify({ type: 'result', structured_output: reply })
      },
      id,
    )
    assert.equal(model.modelId, id)
    assert.deepEqual(await consult({ ...request, provider, model: id }, new AbortController().signal, model), reply)
    assert.equal(passed, id)
  }
  assert.equal(registry.languageModel('claude:opus').modelId, 'opus')
  assert.equal(registry.languageModel('codex:default').modelId, 'codex-cli')
  assert.throws(() => cliModel('claude', undefined, '--dangerously-skip-permissions'))
  assert.throws(() => cliModel('codex', undefined, 'gpt 6; rm'))
  assert.equal(brief.safeParse({ ...request, provider: 'claude', model: 'Opus Latest' }).success, false)
  assert.equal(brief.safeParse({ ...request, provider: 'claude', model: 'opus' }).success, true)
})

test('Codex models come from its own cache: listed, valid and in its order', async () => {
  const home = await mkdtemp(join(tmpdir(), 'codex-home-'))
  try {
    assert.deepEqual((await models(home)).codex, [])
    await writeFile(
      join(home, 'models_cache.json'),
      JSON.stringify({
        models: [
          { slug: 'gpt-b', display_name: 'GPT B', visibility: 'list', priority: 2 },
          { slug: 'gpt-hidden', display_name: 'Hidden', visibility: 'hide', priority: 0 },
          { slug: 'gpt-a', display_name: 'GPT A', visibility: 'list', priority: 1 },
          { slug: 'Bad Slug', visibility: 'list', priority: 3 },
        ],
      }),
    )
    const list = await models(home)
    assert.deepEqual(list.codex, [
      { id: 'gpt-a', label: 'GPT A' },
      { id: 'gpt-b', label: 'GPT B' },
    ])
    assert.ok(list.claude.some((m) => m.id === 'opus'))
  } finally {
    await rm(home, { recursive: true, force: true })
  }
})

test('only a photo can trigger an artist proposal and invalid replies cannot be applied', async () => {
  assert.equal(brief.safeParse({ ...request, provider: 'codex', attachment: 'none' }).success, false)
  const model = cliModel('claude', async () =>
    JSON.stringify({
      type: 'result',
      structured_output: {
        ...reply,
        artist: { detail: 80, contrast: 105, texture: 70, relief: 35, passes: 2, regions: [] },
      },
    }),
  )
  const result = await consult(
    { ...request, provider: 'claude', attachment: 'frame' },
    new AbortController().signal,
    model,
  )
  assert.equal(result.artist, null)
  const invalid = cliModel('claude', async () =>
    JSON.stringify({ type: 'result', structured_output: { ...reply, shots: [{ at: 130 }] } }),
  )
  await assert.rejects(consult({ ...request, provider: 'claude' }, new AbortController().signal, invalid))
})

test('camera inserts respect machine exchanges, retain the reveal and preserve neighbouring edits', () => {
  const score = { duration: 20, firstContact: 0, samples: [{ t: 2 }, { t: 18 }] }
  const shots = [
    { start: 0, end: 0.1, name: 'Tool' },
    { start: 0.1, end: 0.4, name: 'Wide', stop: 8 },
    { start: 0.4, end: 0.6, name: 'Tool' },
    { start: 0.6, end: 0.9, name: 'Side' },
    { start: 0.9, end: 1, name: 'Reveal' },
  ]
  const shot = { at: 50, seconds: 2, angle: 'Detail', motion: 'still', speed: 'slow', zoom: 110, light: 'keep' }
  const edit = directShots(score, shots, [shot])
  assert.deepEqual(
    edit.map((m) => m.name),
    ['Tool', 'Wide', 'Tool', 'Detail', 'Side', 'Reveal'],
  )
  assert.equal(edit[1].stop, 8)
  assert.equal(edit[2].start, 0.4)
  assert.equal(edit[3].start, 0.6)
  assert.equal(edit[3].speed, 0.5)
  assert.equal(edit.at(-1).start, 0.9)
})

test('Studio maps every physical attachment to a compatible stroke and respects the surface', () => {
  for (const tool of Object.keys(tools)) {
    const mark = { tool, width: tool === 'micro' ? 8 : tool === 'diffuser' ? 82 : 20,
      pressure: 60, points: [{ x: 50, y: 25 }, { x: 55, y: 30 }] }
    const [stroke] = drawMarks([{ ...mark, material: 'quartz' }], true)
    assert.equal(stroke.material, stroke.action === 'pour' ? 'quartz' : undefined)
    assert.equal(toolFor(stroke), tool)
    assert.equal(stroke.pressure, 0.6)
    if (stroke.action) assert.throws(() => drawMarks([mark], false))
  }
})

test('Studio can adjust shot lighting, audio, lens and transition without touching other shots', () => {
  const score = { duration: 10, firstContact: 0, samples: [{ t: 0 }, { t: 10 }] }
  const edit = directShots(score, [{ start: 0, end: 1, name: 'Wide', brightness: 1 }], [{
    at: 30, seconds: 2, angle: 'Low', motion: 'handheld', zoom: 130, light: 'blue', speed: '0.75',
    brightness: 70, volume: 0, stop: '5.6', orbit: -20, blend: '0.4',
  }])
  assert.equal(edit[1].brightness, 0.7)
  assert.equal(edit[1].hue, 195)
  assert.equal(edit[1].volume, 0)
  assert.equal(edit[1].stop, 5.6)
  assert.equal(edit[1].blend, 0.4)
  assert.equal(edit[1].speed, 0.75)
  assert.equal(edit[1].orbit, -20)
  assert.equal(edit[2].brightness, 1)
})

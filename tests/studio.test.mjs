import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { cliModel, consult, models, registry, studio } from '../server/studio.ts'
import { brief } from '../src/ai/contract.ts'
import { tools, toolFor } from '../src/tools/changer.ts'
import { describe, dialFirst, directShots, drawMarks, respectPalette } from '../src/ai/direction.ts'
import { cues } from '../src/story/story.ts'

const photo = 'data:image/jpeg;base64,/9j/2Q=='
const request = { history: [], scene: '{}', question: 'What stands out?', attachment: 'photo', image: photo }
const reply = { message: 'Try a close-up.', artist: null, shots: [], changes: [], marks: [] }
const critique = { ...reply, verdict: 'keep', notes: [] }

test('generation requires a fitted photo', () => {
  const generate = { ...request, provider: 'claude', intent: 'generate' }
  assert.ok(brief.safeParse(generate).success)
  for (const attachment of ['review', 'none']) {
    assert.equal(brief.safeParse({ ...generate, attachment, image: attachment === 'none' ? undefined : photo }).success, false)
  }
  assert.equal(brief.safeParse({ ...generate, image: undefined }).success, false)
})

test('generation shows Claude’s explanation for a missing plan without exposing raw CLI output', async (t) => {
  const generate = { ...request, provider: 'claude', model: 'opus', intent: 'generate' }
  let stream
  t.mock.method(registry, 'languageModel', () => cliModel('claude', async () => stream))
  async function send(result) {
    stream = JSON.stringify({ type: 'system', subtype: 'init' }) + '\n\n' + JSON.stringify({ type: 'result', ...result })
    const req = Object.assign(Readable.from([JSON.stringify(generate)]), {
      method: 'POST',
      headers: {
        host: 'localhost:5180', origin: 'http://localhost:5180',
        'content-type': 'application/json', 'x-sand-studio': 'chat',
      },
      socket: { remoteAddress: '127.0.0.1', localPort: 5180 },
    })
    const res = Object.assign(new EventEmitter(), {
      writeHead(code) { this.status = code },
      end(body) { this.body = JSON.parse(body) },
    })
    await studio(req, res)
    assert.equal(res.status, 502)
    return res.body.error
  }
  const message = await send({ result: JSON.stringify(reply) })
  assert.match(message, /Claude Code \(opus\)/)
  assert.ok(message.includes(reply.message))
  for (const result of [{ result: 'private CLI details' }, { structured_output: null }]) {
    const error = await send(result)
    assert.match(error, /invalid drawing plan/)
    assert.doesNotMatch(error, /private CLI details|sign-in/)
  }
})

for (const provider of ['codex', 'claude']) {
  test(provider + ' requires an artist for generation and allows the automatic camera cut', async () => {
    const generate = { ...request, provider, intent: 'generate' }
    const artist = { palette: 'mono', detail: 50, contrast: 100, texture: 50, relief: 0, passes: 1, regions: [] }
    const signal = new AbortController().signal
    let output = { ...reply, artist }
    const model = cliModel(provider, async (cli, args, directory, input) => {
      assert.ok(!args.includes('--model'))
      const schema = JSON.parse(provider === 'codex'
        ? await readFile(join(directory, 'answer.json'), 'utf8')
        : args[args.indexOf('--json-schema') + 1])
      assert.ok(schema.required.includes('artist'))
      assert.equal(schema.properties.artist.type, 'object')
      assert.ok(schema.properties.artist.required.includes('regions'))
      if (provider === 'codex') assert.ok(schema.properties.artist.required.includes('palette'))
      const choices = schema.properties.changes.items.properties.control.enum
      assert.ok(choices.includes('light-hue'))
      assert.ok(!choices.includes('pour') && !choices.includes('feed'))
      assert.match(input, /GENERATE\./)
      assert.match(input, /small late region/)
      assert.match(input, /held back and drawn through every pass/)
      assert.doesNotMatch(input, /The Dry Place|storyboard canvas/)
      if (provider === 'codex') {
        await writeFile(join(directory, 'result.json'), JSON.stringify(output))
        return ''
      }
      return JSON.stringify({ type: 'result', is_error: false, structured_output: output })
    })
    assert.deepEqual(await consult(generate, signal, model), output)
    output = reply
    await assert.rejects(consult(generate, signal, model), { name: 'AI_NoObjectGeneratedError' })
    output = { ...reply, artist, changes: [{ control: 'pour', value: 'true' }] }
    await assert.rejects(consult(generate, signal, model), { name: 'AI_NoObjectGeneratedError' })
  })

  test(provider + ' sends image and context through the SDK and cleans up after the CLI', async () => {
    let temp
    const model = cliModel(provider, async (cli, args, directory, input) => {
      temp = directory
      assert.equal(cli, provider)
      assert.ok(!args.join(' ').includes(request.question))
      assert.ok(!args.includes('--model'))
      assert.ok(input.includes(request.question))
      assert.doesNotMatch(input, /GENERATE\./)
      if (provider === 'codex') {
        assert.equal((await readFile(directory + '/image.jpg')).toString('base64'), photo.split(',')[1])
        const schema = JSON.parse(await readFile(directory + '/answer.json'))
        assert.equal(schema.type, 'object')
        assert.ok(schema.required.includes('changes'))
        assert.ok(schema.properties.artist.anyOf[0].required.includes('palette'))
        assert.ok(schema.properties.marks.items.required.includes('material'))
        assert.ok(schema.properties.shots.items.required.includes('pip'))
        assert.ok(schema.properties.shots.items.required.includes('acting'))
        assert.deepEqual(schema.properties.shots.items.properties.phase.anyOf[0].enum, ['opening', 'drawing', 'reveal'])
        assert.ok(schema.properties.changes.items.properties.control.enum.includes('light-brightness'))
        assert.deepEqual(schema.properties.marks.items.properties.tool.enum, Object.keys(tools))
        await writeFile(directory + '/result.json', JSON.stringify(critique))
        return ''
      }
      const content = JSON.parse(input).message.content
      assert.equal(content[1].source.data, photo.split(',')[1])
      return JSON.stringify({ type: 'result', structured_output: critique })
    })
    assert.deepEqual(await consult({ ...request, provider, attachment: 'review' }, new AbortController().signal, model), critique)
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
          await writeFile(directory + '/result.json', JSON.stringify(critique))
          return ''
        }
        return JSON.stringify({ type: 'result', structured_output: critique })
      },
      id,
    )
    assert.equal(model.modelId, id)
    assert.deepEqual(await consult({ ...request, provider, model: id, attachment: 'review' }, new AbortController().signal, model), critique)
    assert.equal(passed, id)
  }
  assert.equal(registry.languageModel('claude:opus').modelId, 'opus')
  assert.equal(registry.languageModel('claude:default').modelId, 'claude-cli')
  assert.equal(registry.languageModel('codex:default').modelId, 'codex-cli')
  assert.throws(() => cliModel('claude', undefined, '--dangerously-skip-permissions'))
  assert.throws(() => cliModel('codex', undefined, 'gpt 6; rm'))
  assert.equal(brief.safeParse({ ...request, intent: 'generate', provider: 'claude', model: 'Opus Latest' }).success, false)
  assert.equal(brief.safeParse({ ...request, intent: 'generate', provider: 'claude', model: 'opus' }).success, true)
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

test('every request names its intent or reviews a cut, and invalid replies cannot be applied', async () => {
  assert.equal(brief.safeParse({ ...request, provider: 'codex' }).success, false)
  assert.equal(brief.safeParse({ ...request, provider: 'codex', attachment: 'none', image: undefined }).success, false)
  const invalid = cliModel('claude', async () =>
    JSON.stringify({ type: 'result', structured_output: { ...critique, shots: [{ at: 130 }] } }),
  )
  await assert.rejects(consult({ ...request, provider: 'claude', attachment: 'review' }, new AbortController().signal, invalid))
})

test('the director places shots exactly where it asks, in the opening, over a tool change and in the reveal', () => {
  const score = { duration: 20, firstContact: 0, samples: [{ t: 2 }, { t: 18 }] }
  const shots = [
    { start: 0, end: 0.1, name: 'Tool' },
    { start: 0.1, end: 0.4, name: 'Wide', stop: 8 },
    { start: 0.4, end: 0.6, name: 'Tool' },
    { start: 0.6, end: 0.9, name: 'Side' },
    { start: 0.9, end: 1, name: 'Reveal', pip: 'auto' },
  ]
  const shot = { seconds: 2, angle: 'Detail', motion: 'still', speed: 'slow', zoom: 110, light: 'keep' }
  const edit = directShots(score, shots, [
    { ...shot, phase: 'opening', at: 0, seconds: 1, angle: 'Above' },
    // Longer than the old 2.6 s cap on close-ups.
    { ...shot, at: 12.5, seconds: 4 },
    // Over a tool change, which the editor used to protect.
    { ...shot, phase: 'drawing', at: 50 },
    { ...shot, phase: 'reveal', at: 0, seconds: 1, angle: 'Low' },
    { ...shot, phase: 'reveal', at: 80, angle: 'Keep', pip: 'celebrate' },
  ])
  const at = (m, i) => Math.round(m.start * 100) + '-' + Math.round((edit[i + 1]?.start ?? 1) * 100)
  assert.deepEqual(edit.map((m, i) => m.name + ' ' + at(m, i)), [
    'Above 0-5', 'Tool 5-10', 'Wide 10-20', 'Detail 20-40', 'Tool 40-50', 'Detail 50-60', 'Side 60-90', 'Low 90-95', 'Reveal 95-100',
  ])
  assert.equal(edit[2].stop, 8)
  assert.equal(edit[3].speed, 0.5)
  assert.deepEqual([edit[7].pip, edit[8].pip], ['celebrate', 'celebrate'])
  // Saved plans from before phases still land in the drawing.
  assert.equal(directShots(score, shots, [{ ...shot, at: 50 }])[3].start, 0.5)
})

test('the director reads the current cut by phase', () => {
  const score = { duration: 20, firstContact: 0, samples: [{ t: 2 }, { t: 18 }] }
  const scene = describe(score, cues([{ start: 0, name: 'Tool' }, { start: 0.5, name: 'Side' }, { start: 0.95, name: 'Reveal' }]), 0)
  assert.deepEqual(scene.phaseSeconds, { opening: 2, drawing: 16, reveal: 2 })
  const phase = scene.cutColumns.indexOf('phase'), percent = scene.cutColumns.indexOf('percent of phase')
  assert.deepEqual(scene.cuts.map(c => [c[phase], c[percent]]), [['opening', 0], ['drawing', 50], ['reveal', 50]])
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

test('new photo plans respect the selected palette across Look, region pins and finishing marks', () => {
  const choices = ['basalt', 'quartz', 'river', 'coral'].map(material => ({ material }))
  const tray = { control: 'tray', value: 'oak' }
  const proposal = {
    ...reply, artist: { palette: 'full', regions: choices }, marks: choices,
    changes: [{ control: 'material', value: 'starry' }, tray],
  }
  for (const [palette, count] of [['mono', 0], ['duo', 2], ['natural', 3], ['full', 4], ['auto', 0]]) {
    const result = respectPalette(proposal, palette)
    // The director chooses the one sand. Fixed palettes bring their own.
    const oneSand = palette === 'mono' || palette === 'auto'
    assert.deepEqual(result.changes, oneSand ? proposal.changes : [tray])
    // A sand the user picked in Look stays.
    assert.deepEqual(respectPalette(proposal, palette, true).changes, [tray])
    assert.equal(result.artist.palette, palette)
    const allowed = choices.map((pin, index) => index < count ? pin : { material: null })
    assert.deepEqual(result.marks, allowed)
    // The image planner can consider regional nominations for one accent.
    assert.deepEqual(result.artist.regions, palette === 'auto' ? choices : allowed)
  }
  assert.equal(proposal.artist.palette, 'full')
  const manual = { ...proposal, artist: null }
  assert.equal(respectPalette(manual, 'mono'), manual)
})

test('a new table light for a photo film is dialled in before drawing unless the director chose a cue', () => {
  const current = { 'light-hue': { value: '35' }, 'light-tint': { value: '35' }, 'light-cue': { value: 'none' } }
  const red = { control: 'light-hue', value: '0' }
  assert.deepEqual(dialFirst([red], current), [red, { control: 'light-cue', value: 'opening' }])
  const reveal = { control: 'light-cue', value: 'reveal' }
  assert.deepEqual(dialFirst([red, reveal], current), [red, reveal])
  const same = [{ control: 'light-hue', value: '35' }]
  assert.deepEqual(dialFirst(same, current), same)
  assert.deepEqual(dialFirst([red], { ...current, 'light-cue': { value: 'reveal' } }), [red])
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
  assert.equal(edit[2].blend, 0.4)
})

test('Mica-only direction can change protected shots without cutting the camera or retiming', () => {
  const score = { duration: 10, firstContact: 2, samples: [{ t: 0 }, { t: 6 }] }
  const shots = [
    { name: 'Pickup', start: 0, end: 0.2 },
    { name: 'Arm', start: 0.2, end: 0.8, speed: 0.5, pip: 'focus' },
    { name: 'Reveal', start: 0.8, end: 1, zoom: 1.2 },
  ]
  const edits = [{ at: 0, angle: 'Keep', pip: 'nod' }, { at: 100, angle: 'Keep', pip: 'celebrate' }]
  assert.deepEqual(directShots(score, shots, edits), [
    { name: 'Pickup', start: 0, pip: 'nod' },
    { name: 'Arm', start: 0.2, speed: 0.5, pip: 'focus' },
    { name: 'Reveal', start: 0.8, zoom: 1.2, pip: 'celebrate' },
  ])
})

test('a camera insert carries its own Mica reaction and preserves neighbours and saved plans', async () => {
  const { answer, providerAnswer } = await import('../src/ai/contract.ts')
  const { readStory, cues } = await import('../src/story/story.ts')
  const { describe } = await import('../src/ai/direction.ts')
  const shot = { at: 30, angle: 'Side', motion: 'still', seconds: 2, zoom: 100, light: 'keep', speed: 'natural',
    volume: null, stop: null, blend: null, orbit: null, brightness: null }
  assert.ok(answer.safeParse({ ...reply, shots: [shot] }).success)
  assert.ok(!answer.safeParse({ ...reply, shots: [{ ...shot, pip: 'unknown' }] }).success)
  const plan = providerAnswer.parse({ ...reply, shots: [{ ...shot, phase: null, pip: 'surprise', acting: null }] })
  const score = { duration: 10, firstContact: 0, samples: [{ t: 0 }, { t: 10 }] }
  const markers = directShots(score, [{ start: 0, end: 1, name: 'Arm', pip: 'focus' }], plan.shots)
  assert.deepEqual(readStory({ markers }).markers.map(m => m.pip), ['focus', 'surprise', 'focus'])
  const scene = describe(score, cues(markers), 0)
  assert.equal(scene.cuts[1][scene.cutColumns.indexOf('pip')], 'surprise')
  assert.equal(readStory({ markers: [{ name: 'Arm', start: 0, pip: 'bad' }] }).markers, undefined)
})

test('camera inserts keep existing acting beats at their original times without repeating pauses', () => {
  const score = { duration: 10, firstContact: 0, samples: [{ t: 0 }, { t: 10 }] }
  const acting = [10, 40, 80].map(at => ({ at, pause: 0.4 }))
  const shots = [{ start: 0, end: 1, name: 'Arm', acting }]
  const markers = directShots(score, shots, [{ at: 30, seconds: 2, angle: 'Side', zoom: 100, speed: 'natural', light: 'keep' }])
  assert.deepEqual(markers.map((m, i) => {
    const span = (markers[i + 1]?.start ?? 1) - m.start
    assert.equal(m.acting.length, 1)
    return Math.round(m.start * 100 + m.acting[0].at * span)
  }), [10, 40, 80])
})

test('a single-frame second opinion can only return a short message', async () => {
  const frame = { ...request, provider: 'codex', attachment: 'review', frameOnly: true,
    scene: JSON.stringify({ review: { required: 'Owl' } }) }
  assert.ok(brief.safeParse(frame).success)
  assert.ok(!brief.safeParse({ ...frame, intent: 'generate', attachment: 'photo' }).success)
  const model = cliModel('codex', async (_, args, directory, input) => {
    assert.match(input, /single rendered sand drawing/)
    assert.match(input, /Owl/)
    assert.doesNotMatch(input, /contact sheet/)
    const schema = JSON.parse(await readFile(directory + '/answer.json'))
    assert.deepEqual(Object.keys(schema.properties), ['message'])
    await writeFile(directory + '/result.json', JSON.stringify({ message: 'I see an owl.' }))
    return ''
  })
  assert.deepEqual(await consult(frame, new AbortController().signal, model), { message: 'I see an owl.' })
})

test('rehearsal revisions are limited to the drawing controls for the requested scene', async () => {
  const { repairs } = await import('../src/ai/repair.ts')
  const frame = { ...request, provider: 'codex', attachment: 'review', frameOnly: true, repair: 'storyboard',
    scene: JSON.stringify({ review: { required: 'Owl', subjectScore: 0.24 } }) }
  assert.ok(brief.safeParse(frame).success)
  assert.ok(!brief.safeParse({ ...frame, frameOnly: undefined }).success)
  assert.ok(!brief.safeParse({ ...frame, intent: 'direct', attachment: 'photo', frameOnly: undefined }).success)
  const mark = { gesture: 'carve', width: 24, points: [{ x: 30, y: 40 }, { x: 45, y: 52 }], copies: 1, rotate: 0, grow: 0 }
  const board = { contrast: 134, regions: [{ x: 40, y: 50, radius: 6 }], marks: [] }
  for (const [repair, revision] of [['storyboard', board], ['composition', { marks: [mark, mark] }]]) {
    const result = { message: 'The beak merges with the chest.', revision }
    const model = cliModel('codex', async (_, args, directory, input) => {
      assert.match(input, /same incoming sand/)
      assert.match(input, /Owl/)
      assert.match(input, repair === 'storyboard' ? /contrast 50–160/ : /shared light motif/)
      const schema = JSON.parse(await readFile(directory + '/answer.json'))
      assert.deepEqual(Object.keys(schema.properties), ['message', 'revision'])
      await writeFile(directory + '/result.json', JSON.stringify(result))
      return ''
    })
    assert.deepEqual(await consult({ ...frame, repair }, new AbortController().signal, model), result)
    const schema = repairs[repair]
    assert.ok(schema.safeParse({ ...result, revision: null }).success)
    for (const change of [{ hold: 12 }, { shots: [] }, { motif: {} }, { marks: [], contrast: 200 }])
      assert.ok(!schema.safeParse({ ...result, revision: { ...revision, ...change } }).success)
  }
})

test('a review asks for a verdict on the rushes and can never replace the drawing', async () => {
  const verdict = { ...reply, verdict: 'revise', notes: [{ frame: 3, note: 'Mica is too small.' }],
    artist: { palette: 'mono', detail: 50, contrast: 100, texture: 50, relief: 0, passes: 1, regions: [] },
    marks: [{ tool: 'stylus', width: 8, pressure: 40, points: [{ x: 1, y: 1 }], material: null }] }
  assert.ok(brief.safeParse({ ...request, provider: 'claude', attachment: 'review' }).success)
  for (const provider of ['codex', 'claude']) {
    const model = cliModel(provider, async (cli, args, directory, input) => {
      if (provider === 'codex') {
        assert.match(input, /REVIEW\. The attached image is a contact sheet/)
        const schema = JSON.parse(await readFile(directory + '/answer.json'))
        assert.deepEqual(schema.properties.verdict.enum, ['keep', 'revise'])
        assert.ok(schema.properties.notes.items.required.includes('frame'))
        await writeFile(directory + '/result.json', JSON.stringify(verdict))
        return ''
      }
      assert.match(JSON.parse(input).message.content[0].text, /REVIEW\./)
      assert.ok(JSON.parse(args[args.indexOf('--json-schema') + 1]).required.includes('verdict'))
      return JSON.stringify({ type: 'result', structured_output: verdict })
    })
    const output = await consult({ ...request, provider, attachment: 'review' }, new AbortController().signal, model)
    assert.equal(output.verdict, 'revise')
    assert.deepEqual(output.notes, verdict.notes)
    assert.equal(output.artist, null)
    assert.deepEqual(output.marks, [])
  }
  // A generation keeps its own schema.
  const plain = cliModel('claude', async (cli, args, directory, input) => {
    assert.doesNotMatch(JSON.parse(input).message.content[0].text, /REVIEW\./)
    assert.ok(!JSON.parse(args[args.indexOf('--json-schema') + 1]).required.includes('verdict'))
    return JSON.stringify({ type: 'result', structured_output: { ...reply, artist: verdict.artist } })
  })
  await consult({ ...request, intent: 'generate', provider: 'claude' }, new AbortController().signal, plain)
})

test('an insert never leaves a sliver of the old shot beside it', () => {
  const score = { duration: 20, firstContact: 0, samples: [{ t: 0 }, { t: 20 }] }
  const insert = { angle: 'Side', seconds: 2, motion: 'still', speed: 'natural', zoom: 100, light: 'keep' }
  // A 2 s insert starting 0.6 s into a shot would leave a 0.6 s remnant.
  const edit = directShots(score, [{ start: 0, end: 0.5, name: 'Wide' }, { start: 0.5, end: 1, name: 'Reveal' }],
    [{ ...insert, at: 3 }])
  const lengths = edit.map((m, i) => ((edit[i + 1]?.start ?? 1) - m.start) * score.duration)
  assert.deepEqual(edit.map(m => m.name), ['Side', 'Wide', 'Reveal'])
  assert.ok(lengths.every(s => s >= 0.8), lengths.join())
})

test('a directed film always keeps Mica on the pivot arm', async () => {
  const { keepPip } = await import('../src/ai/direction.ts')
  const on = { machine: { value: 'true' }, scout: { value: 'true' }, mechanism: { value: 'pivot' } }
  const asked = [{ control: 'scout', value: 'false' }, { control: 'material', value: 'coral' }, { control: 'mechanism', value: 'bridge' }]
  assert.deepEqual(keepPip(asked, on), [{ control: 'material', value: 'coral' }])
  // A saved setting that hid him is turned back on with the plan.
  assert.deepEqual(keepPip([], { ...on, scout: { value: 'false' }, machine: { value: 'false' } }),
    [{ control: 'machine', value: 'true' }, { control: 'scout', value: 'true' }])
})

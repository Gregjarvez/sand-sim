import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { cliModel, consult } from '../server/studio.ts'
import { brief } from '../src/studio/contract.ts'
import { directShots } from '../src/studio/direction.ts'

const photo = 'data:image/jpeg;base64,/9j/2Q=='
const request = { history: [], scene: '{}', question: 'What stands out?', attachment: 'photo', image: photo }
const reply = { message: 'Try a close-up.', artist: null, shots: [] }

for (const provider of ['codex', 'claude']) {
  test(provider + ' sends image and context through the SDK and cleans up after the CLI', async () => {
    let temp
    const model = cliModel(provider, async (cli, args, directory, input) => {
      temp = directory
      assert.equal(cli, provider)
      assert.ok(!args.join(' ').includes(request.question))
      assert.ok(input.includes(request.question))
      if (provider === 'codex') {
        assert.equal((await readFile(directory + '/image.jpg')).toString('base64'), photo.split(',')[1])
        assert.equal(JSON.parse(await readFile(directory + '/answer.json')).type, 'object')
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

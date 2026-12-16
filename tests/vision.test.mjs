import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { studio } from '../server/studio.ts'
import { jev } from '../server/jev.ts'
import { blindTimes, commonSubjects, expectedSubject, revealReadings, sceneDescription, scenePass, subjectsFor } from '../src/studio/vision.ts'
import { compose, labelFilm, sceneTimes } from '../src/lightbox/composition.ts'
import { gestures } from '../src/lightbox/gesture.ts'

const image = 'data:image/jpeg;base64,/9j/2Q=='
const scene = { kind: 'scene', image, required: 'A crescent with two stars', unwanted: 'A drawing tool' }
const blind = { kind: 'blind', image, subjects: ['Crescent', 'Owl'] }
async function call(data, key = 'server-only') {
  let result
  await jev(data, new AbortController().signal, key, (status, body) => { result = { status, body } })
  return result
}

test('the scene gate checks both boundaries, including an optional exclusion', () => {
  assert.equal(sceneDescription('Scene 2'), 'A clearly recognisable subject in sand')
  assert.equal(sceneDescription('  An owl  '), 'An owl')
  assert.equal(scenePass({ subject: 0.8, spoiler: 0.2 }, 80), true)
  assert.equal(scenePass({ subject: 0.79, spoiler: 0.1 }, 80), false)
  assert.equal(scenePass({ subject: 0.79, spoiler: 0.1 }, 79), true)
  assert.equal(scenePass({ subject: 1, spoiler: 0.21 }, 80), false)
  assert.equal(scenePass({ subject: 1 }, 100), true)
})

test('sampling preserves the last reveal, tool and portrait and compares authored cues locally', () => {
  const film = { runtime: 100, outlines: [{ from: 2, to: 3 }], shots: [
    { name: 'Mica', from: 0, to: 1 }, { name: 'Detail', from: 1, to: 2 },
  ] }
  const scenes = Array.from({ length: 24 }, (_, i) => ({ required: 'Bird. Night sky.', time: 4 * (i + 1) }))
  const times = blindTimes(film, scenes)
  assert.equal(times.length, 12)
  for (const t of [0.5, 1.5, 2.5, 4, 96]) assert.ok(times.includes(t))
  assert.ok(times.every((t, i) => i === 0 || times[i - 1] + 0.25 <= t))
  assert.equal(expectedSubject(film, scenes, 0.5), commonSubjects[0])
  assert.equal(expectedSubject(film, scenes, 1.5), commonSubjects[1])
  assert.equal(expectedSubject(film, scenes, 2.5), undefined)
  assert.equal(expectedSubject(film, scenes, 96), 'Bird')
  assert.deepEqual(subjectsFor('Owl\n  Boat \n owl\n\nRobot portrait'), ['Boat', 'Owl'])
})

test('reveal readings use this scene’s samples and link to the missed reveal even after an earlier match', () => {
  const scenes = [{ required: 'Owl', title: 'First', time: 5, revealStart: 4 },
    { required: 'Owl', title: 'Second', time: 10, revealStart: 9 }]
  const read = (time, choice = 3) => ({ time, answer: { kind: 'blind', choice } })
  const labels = [...commonSubjects, 'Owl']
  const samples = [read(2), read(5), read(10)]
  assert.deepEqual(revealReadings(scenes, labels, samples), [
    { title: 'First', time: 2, lead: 2, matched: true },
    { title: 'Second', time: 10, lead: 0, matched: true },
  ])
  assert.deepEqual(revealReadings(scenes, labels, [read(6), read(10, 2)]),
    [{ title: 'Second', time: 10, lead: 0, matched: false }])
  assert.deepEqual(revealReadings(scenes, labels, [read(2)]), [])
  assert.deepEqual(revealReadings(scenes, commonSubjects, samples), [])
})

test('automatic checks require a key and a local Studio request and respect manual-only mode', async t => {
  const saved = { TYPESAFE_API_KEY: process.env.TYPESAFE_API_KEY, SAND_STUDIO_JEV_AUTO: process.env.SAND_STUDIO_JEV_AUTO }
  t.after(() => {
    for (const [name, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })
  async function status(address = '127.0.0.1', header = 'chat') {
    const result = {}
    await studio({ method: 'GET', url: '/jev/status', socket: { remoteAddress: address, localPort: 5180 },
      headers: { host: 'localhost:5180', 'x-sand-studio': header } }, {
      writeHead(code) { result.status = code }, end(body) { result.body = JSON.parse(body) },
    })
    return result
  }
  delete process.env.SAND_STUDIO_JEV_AUTO
  delete process.env.TYPESAFE_API_KEY
  assert.deepEqual(await status(), { status: 200, body: { automatic: false } })
  process.env.TYPESAFE_API_KEY = 'server-only'
  assert.deepEqual(await status(), { status: 200, body: { automatic: true } })
  assert.equal((await status('192.0.2.1')).status, 403)
  assert.equal((await status('127.0.0.1', '')).status, 403)
  process.env.SAND_STUDIO_JEV_AUTO = 'off'
  assert.deepEqual(await status(), { status: 200, body: { automatic: false } })
})

test('a current board can relabel a reveal without changing the saved scene or the performance', () => {
  const marks = compose('Dusk', [{ title: 'Night', strokes: [{ tool: 'finger', points: [[300, 300]], radius: 10 }],
    brief: { required: 'Owl' } }])
  const next = labelFilm(marks, 'id', 'Dusk', [{ title: 'Moon', hold: 4, prompt: 'A thin crescent' }])
  const motion = gestures(marks)
  assert.deepEqual(gestures(next).samples, motion.samples)
  assert.equal(sceneTimes(marks, motion.samples, 0, 10)[0].brief.required, 'Owl')
  assert.equal(sceneTimes(next, motion.samples, 0, 10)[0].brief.required, 'A thin crescent')
})

test('Jev receives only one image, the fixed questions and the server credential', async t => {
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const request = new Request(url, init)
    const form = await request.formData()
    const body = JSON.parse(form.get('request'))
    const asset = body.assets[body.state.photo]
    const bytes = Buffer.from(await form.get(asset.part).arrayBuffer())
    requests.push({ request, body, bytes, parts: [...form.keys()] })
    return Response.json({ answers: { subject: { noul: 0.9 }, spoiler: { noul: 0.05 },
      read: { choice: 'drawing1', probabilities: { drawing1: 0.8, other: 0.1, face: 0.1, tool: 0, drawing0: 0 } } },
      sensitive: 'server-only' })
  })
  assert.deepEqual(await call(scene), { status: 200, body: { kind: 'scene', subject: 0.9, spoiler: 0.05 } })
  const { request, body, bytes, parts } = requests[0]
  assert.equal(request.url, 'https://api.typesafe.ai/v1/systemone')
  assert.equal(request.redirect, 'error')
  assert.equal(request.headers.get('Authorization'), 'Bearer server-only')
  assert.equal(request.headers.get('TypeSafe-Danger-Zone-Images'), 'true')
  assert.match(request.headers.get('X-TypeSafe-SDK'), /^typesafe-sdk\//)
  assert.equal(body.model, 'jev-1.14.0')
  assert.deepEqual(Object.keys(body.assets), [body.state.photo])
  assert.equal(body.assets[body.state.photo].type, 'image')
  assert.deepEqual(parts, ['request', body.assets[body.state.photo].part])
  assert.equal(bytes.toString('base64'), image.split(',')[1])
  assert.equal(body.questions.subject.type, 'noul')
  assert.ok(body.questions.subject.instructions.includes(scene.required))
  assert.ok(body.questions.spoiler.instructions.includes(scene.unwanted))
  await call({ ...scene, unwanted: '' })
  assert.deepEqual(Object.keys(requests[1].body.questions), ['subject'])
  assert.deepEqual(await call(blind), { status: 200, body: { kind: 'blind', choice: 4, probabilities: [0.1, 0, 0.1, 0, 0.8] } })
  const read = requests[2].body
  assert.deepEqual(Object.keys(read.questions), ['read'])
  assert.equal(read.questions.read.type, 'choice')
  assert.deepEqual(Object.keys(read.state), ['photo'])
  assert.deepEqual(requests[2].bytes, bytes)
  assert.doesNotMatch(JSON.stringify(read), /server-only|two stars|reveal|expected|timing/)
})

test('a billable reading never automatically retries on rate limits or connection failures', async t => {
  const spy = t.mock.method(globalThis, 'fetch', async () => Response.json({}, { status: 429 }))
  assert.equal((await call(scene)).status, 429)
  assert.equal(spy.mock.calls.length, 1)
  spy.mock.mockImplementation(async () => { throw Error('Network down') })
  assert.equal((await call(blind)).status, 502)
  assert.equal(spy.mock.calls.length, 2)
})

test('missing credentials, invalid frames and extra blind hints never reach TypeSafe', async t => {
  const spy = t.mock.method(globalThis, 'fetch', () => { throw Error('unexpected network') })
  assert.equal((await call(scene, '')).status, 503)
  for (const invalid of [{ ...scene, required: ' ' }, { ...blind, expected: 'Owl' }, { ...scene, image: 'http://example.org' },
    { ...blind, subjects: Array(25).fill('Owl') }, { ...blind, subjects: ['x'.repeat(161)] }])
    assert.equal((await call(invalid)).status, 400)
  assert.equal(spy.mock.calls.length, 0)
})

test('malformed and failed readings do not leak provider data or become passes', async t => {
  const replies = [
    Response.json({ error: 'private' }, { status: 403 }),
    Response.json({ error: 'private' }, { status: 429 }),
    Response.json({ answers: { subject: { noul: 1 } } }),
    Response.json({ answers: { subject: { noul: 2 }, spoiler: { noul: 0 } } }),
    Response.json({ answers: { read: { choice: 'private', probabilities: {} } } }),
    Response.json({ answers: { read: { choice: 'face', probabilities: { face: 1 } } } }),
  ]
  t.mock.method(globalThis, 'fetch', async () => replies.shift())
  for (const [i, data] of [scene, scene, scene, scene, blind, blind].entries()) {
    const result = await call(data)
    assert.equal(result.status, i === 1 ? 429 : 502)
    assert.doesNotMatch(JSON.stringify(result), /private|server-only/)
  }
})

test('the Jev bridge requires same-origin loopback and cancels upstream work on disconnect', async t => {
  const key = process.env.TYPESAFE_API_KEY
  process.env.TYPESAFE_API_KEY = 'fake'
  t.after(() => { if (key === undefined) delete process.env.TYPESAFE_API_KEY
    else process.env.TYPESAFE_API_KEY = key })
  const send = async (origin, remoteAddress, res) => {
    const req = Object.assign(Readable.from([JSON.stringify(scene)]), {
      method: 'POST', url: '/jev', socket: { remoteAddress, localPort: 5180 },
      headers: { host: 'localhost:5180', origin, 'content-type': 'application/json', 'x-sand-studio': 'chat' },
    })
    await studio(req, res)
  }
  const response = () => Object.assign(new EventEmitter(), { writeHead(code) { this.status = code }, end() {} })
  const active = response()
  const spy = t.mock.method(globalThis, 'fetch', async (_, init) => {
    active.emit('close')
    init.signal.throwIfAborted()
  })
  for (const [origin, address] of [['https://example.org', '127.0.0.1'], ['http://localhost:5180', '192.0.2.1']]) {
    const denied = response()
    await send(origin, address, denied)
    assert.equal(denied.status, 403)
  }
  await send('http://localhost:5180', '127.0.0.1', active)
  assert.equal(spy.mock.calls.length, 1)
  assert.equal(spy.mock.calls[0].arguments[1].signal.aborted, true)
  assert.equal(active.status, undefined)
})

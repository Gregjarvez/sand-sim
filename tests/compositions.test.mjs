import assert from 'node:assert/strict'
import test from 'node:test'
import { createServer } from 'node:http'
import { mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { compositions } from '../server/compositions.ts'
import { filmPrint } from '../src/story/composition.ts'

const id = '11111111-2222-4333-8444-555555555555', other = '99999999-2222-4333-8444-555555555555'
async function serve(t) {
  const dir = await mkdtemp(join(tmpdir(), 'sand-library-'))
  process.env.SAND_STUDIO_LIBRARY = join(dir, 'library')
  const server = createServer((req, res) => void compositions(req, res))
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(async () => {
    server.close()
    delete process.env.SAND_STUDIO_LIBRARY
    await rm(dir, { recursive: true, force: true })
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const call = (path, method = 'GET', body, headers = {}) => fetch(origin + path, {
    method, body: body === undefined || Buffer.isBuffer(body) || typeof body === 'string' ? body : JSON.stringify(body),
    headers: { 'x-sand-studio': 'library', origin, ...headers },
  })
  return { call, folder: join(dir, 'library') }
}
const board = { title: 'One', scenes: [{ id: 'a', picture: 'abc123.png' }], notes: [] }

test('the library keeps boards, pictures and films as files', async t => {
  const { call, folder } = await serve(t)
  assert.deepEqual(await (await call('/')).json(), [])
  const picture = Buffer.from([137, 80, 78, 71])
  assert.equal((await call('/' + id + '/pictures/abc123.png', 'PUT', picture, { 'content-type': 'image/png' })).status, 200)
  // A picture alone is not a composition yet.
  assert.deepEqual(await (await call('/')).json(), [])
  await Promise.all([
    call('/' + id + '/board', 'PUT', { card: { kind: 'board', title: 'One', scenes: 1 }, data: board }),
    call('/' + id + '/film', 'PUT', { card: { drawn: 5 }, data: { strokes: [] } }),
  ])
  const [card] = await (await call('/')).json()
  assert.deepEqual({ ...card, updated: 0 }, { kind: 'board', title: 'One', scenes: 1, drawn: 5, id, updated: 0 })
  const served = await call('/' + id + '/pictures/abc123.png', 'GET', undefined, { 'x-sand-studio': '' })
  assert.equal(served.headers.get('content-type'), 'image/png')
  assert.deepEqual(Buffer.from(await served.arrayBuffer()), picture)
  assert.deepEqual((await readdir(join(folder, id))).sort(), ['board.json', 'card.json', 'film.json', 'pictures'])

  assert.equal((await call('/' + id + '/copy', 'POST', { id: other, title: 'One copy' })).status, 200)
  assert.equal((await call('/' + id, 'DELETE')).status, 200)
  assert.deepEqual((await (await call('/')).json()).map(c => [c.id, c.title]), [[other, 'One copy']])
  assert.equal((await (await call('/' + other + '/board')).json()).title, 'One copy')
  assert.equal((await call('/' + other + '/pictures/abc123.png')).status, 200)
  assert.equal((await call('/' + id + '/board')).status, 404)
})

test('an edited cut is kept for its own sand and its holds reach the board', async t => {
  const { call, folder } = await serve(t)
  const strokes = [{ points: [[1, 1]], scene: 'A', hold: 3 }, { points: [[2, 2], [3, 3]], scene: 'B', hold: 3 }]
  const film = () => call('/' + id + '/film', 'PUT', { card: {}, data: { strokes } })
  const cut = { print: filmPrint(strokes), story: { markers: [{ start: 0, name: 'Low' }] }, holds: [3, 6] }
  assert.equal((await call('/' + id + '/cut', 'PUT', cut)).status, 404)
  await film()
  assert.deepEqual(await (await call('/' + id + '/cut')).json(), {})
  await call('/' + id + '/board', 'PUT', { card: {}, data: { ...board, scenes: [{ id: 'a', hold: 9 }, { id: 'b' }] } })
  assert.equal((await call('/' + id + '/cut', 'PUT', cut)).status, 200)
  assert.deepEqual(await (await call('/' + id + '/cut')).json(), cut)
  // Only the hold that changed on the film changes on the board.
  assert.deepEqual((await (await call('/' + id + '/board')).json()).scenes.map(s => s.hold), [9, 6])
  assert.equal((await call('/' + id + '/copy', 'POST', { id: other, title: 'Copy' })).status, 200)
  assert.deepEqual((await (await call('/' + other + '/cut')).json()).holds, [3, 6])
  // A cut of older sand is refused, and new sand starts without one.
  assert.equal((await call('/' + id + '/cut', 'PUT', { ...cut, print: '9.9' })).status, 409)
  assert.equal((await call('/' + id + '/cut', 'PUT', { ...cut, holds: [0, 6] })).status, 400)
  await film()
  assert.ok(!(await readdir(join(folder, id))).includes('cut.json'))
})

test('opening a board sweeps old pictures it no longer uses', async t => {
  const { call, folder } = await serve(t)
  for (const name of ['abc123.png', 'gone.png', 'fresh.png'])
    await call('/' + id + '/pictures/' + name, 'PUT', Buffer.from('x'), { 'content-type': 'image/png' })
  await call('/' + id + '/board', 'PUT', { card: {}, data: board })
  const old = new Date(Date.now() - 48 * 3600_000)
  for (const name of ['abc123.png', 'gone.png']) await utimes(join(folder, id, 'pictures', name), old, old)
  await call('/' + id + '/board')
  assert.deepEqual((await readdir(join(folder, id, 'pictures'))).sort(), ['abc123.png', 'fresh.png'])
})

test('the library refuses other sites, strange paths and broken data', async t => {
  const { call, folder } = await serve(t)
  await call('/' + id + '/board', 'PUT', { card: {}, data: board })
  assert.equal((await call('/', 'GET', undefined, { 'x-sand-studio': '' })).status, 403)
  assert.equal((await call('/' + id, 'DELETE', undefined, { origin: 'http://example.com' })).status, 403)
  assert.equal((await call('/' + id + '/pictures/abc123.png', 'GET', undefined, { 'sec-fetch-site': 'cross-site' })).status, 403)
  for (const path of ['/..%2f..%2fx', '/' + id + '/pictures/..%2fcard.json', '/' + id + '/pictures/card.json', '/' + id + '/card', '/x'])
    assert.equal((await call(path)).status, 404, path)
  assert.equal((await call('/' + id + '/pictures/a.png', 'PUT', '<svg/>', { 'content-type': 'image/svg+xml' })).status, 400)
  assert.equal((await call('/' + id + '/board', 'PUT', '{"card":')).status, 400)
  assert.equal((await call('/' + id + '/copy', 'POST', { id: '../escape', title: '' })).status, 400)
  assert.deepEqual(JSON.parse(await readFile(join(folder, id, 'board.json'), 'utf8')), board)
  // One unreadable card never hides the rest.
  await call('/' + other + '/board', 'PUT', { card: {}, data: board })
  await writeFile(join(folder, other, 'card.json'), '{')
  assert.deepEqual((await (await call('/')).json()).map(c => c.id), [id])
})

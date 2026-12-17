import { randomUUID } from 'node:crypto'
import { cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { extname, join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { z } from 'zod'
import { filmPrint, holdsOf } from '../src/story/composition.ts'

// The library of compositions, as ordinary files. It sits outside the project
// so every checkout, port and browser on this computer shares it:
//   <library>/<id>/card.json, board.json, film.json, cut.json, pictures/<name>.jpg
const library = () => process.env.SAND_STUDIO_LIBRARY?.trim() || join(homedir(), '.sand-studio', 'compositions')

const types: Record<string, string> = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }
const limits = { picture: 40_000_000, json: 250_000_000 }
// Both become part of a path, so nothing else may reach the disk.
const route = /^\/(?:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\/(board|film|cut|copy|pictures\/([\w-]{1,40}\.(?:jpg|png|webp))))?)?$/
const id = z.uuid().toLowerCase()
const card = z.object({
  kind: z.enum(['board', 'film']),
  title: z.string().max(200),
  scenes: z.number().int().min(0),
  poster: z.string().max(400_000).regex(/^(data:image\/(png|webp|jpeg);base64,.*)?$/),
  drawn: z.number(),
}).partial()
const write = z.object({ card, data: z.record(z.string(), z.unknown()) })
// The edited cut of the film, kept beside the marks it was made for.
const cut = z.object({ print: z.string().max(40), story: z.record(z.string(), z.unknown()), holds: z.array(z.number().min(1).max(12)).max(100) })
const copy = z.object({ id, title: z.string().max(200) })

const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT'
async function json(path: string) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch (error) {
    if (missing(error)) return undefined
    throw error
  }
}
// A rename is atomic, so a crash never leaves half a file behind.
async function replace(path: string, data: string | Buffer) {
  const draft = path + '.' + randomUUID() + '.tmp'
  try {
    await writeFile(draft, data)
    await rename(draft, path)
  } catch (error) {
    await rm(draft, { force: true })
    throw error
  }
}
// One change at a time, so two saves never mix their cards.
let changes: Promise<unknown> = Promise.resolve()
function change<T>(work: () => Promise<T>) {
  const next = changes.then(work)
  changes = next.catch(() => {})
  return next
}

async function list() {
  const names = await readdir(library()).catch(error => { if (missing(error)) return []; throw error })
  const cards = await Promise.all(names.filter(name => id.safeParse(name).success)
    .map(name => json(join(library(), name, 'card.json')).catch(() => undefined)))
  return cards.filter(Boolean).sort((a, b) => b.updated - a.updated)
}
async function patch(key: string, next: object) {
  const path = join(library(), key, 'card.json')
  const before = await json(path).catch(() => undefined)
  await replace(path, JSON.stringify({ kind: 'board', scenes: 0, title: '', ...before, ...next, id: key, updated: Date.now() }))
}
// A replaced picture can return through Undo while its board is open, and a
// new one arrives just before the board that names it. Sweep the rest.
async function sweep(key: string, board: { scenes?: { picture?: string }[] }) {
  const used = new Set(board.scenes?.map(s => s.picture))
  const folder = join(library(), key, 'pictures')
  for (const name of await readdir(folder).catch(() => [])) {
    if (used.has(name)) continue
    const file = join(folder, name)
    const { mtimeMs } = await stat(file)
    if (Date.now() - mtimeMs > 24 * 3600_000) await rm(file, { force: true })
  }
}

// Reading the marks of a long film takes a moment, so remember them.
const films = new Map<string, { at: number; print: string; holds: number[] }>()
async function marksOf(key: string) {
  const file = join(library(), key, 'film.json')
  const at = (await stat(file)).mtimeMs, known = films.get(file)
  if (known?.at === at) return known
  const { strokes } = await json(file)
  const marks = { at, print: filmPrint(strokes), holds: holdsOf(strokes) }
  films.set(file, marks)
  return marks
}
// A hold changed on the film changes on its board too.
async function keepCut(key: string, next: z.infer<typeof cut>) {
  const folder = join(library(), key), file = join(folder, 'cut.json')
  const marks = await marksOf(key)
  if (marks.print !== next.print) return false
  const before: number[] = (await json(file))?.holds ?? marks.holds
  await replace(file, JSON.stringify(next))
  const path = join(folder, 'board.json'), board = await json(path)
  if (board?.scenes?.length !== next.holds.length || next.holds.every((hold, i) => hold === before[i])) return true
  next.holds.forEach((hold, i) => { if (hold !== before[i]) board.scenes[i].hold = hold })
  await replace(path, JSON.stringify(board))
  return true
}

async function body(req: IncomingMessage, limit: number) {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw new RangeError('Too large')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

export async function compositions(req: IncomingMessage, res: ServerResponse) {
  function send(status: number, data: unknown) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  const { host, origin } = req.headers
  const local = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') &&
    ['localhost', '127.0.0.1', '[::1]'].some(name => host === name + ':' + req.socket.localPort)
  const match = route.exec((req.url ?? '/').split('?')[0])
  const [, key, part, picture] = match ?? []
  const reading = req.method === 'GET'
  // An <img> cannot send our header, so a picture is refused only when the
  // browser says another site asked for it.
  const allowed = reading && picture
    ? ['same-origin', 'none', undefined].includes(req.headers['sec-fetch-site'] as string | undefined)
    : req.headers['x-sand-studio'] === 'library' && (reading || origin === 'http://' + host)
  if (!local || !allowed) return send(403, { error: 'Open Sand Studio on localhost.' })
  if (!match) return send(404, { error: 'That storyboard no longer exists.' })
  const folder = join(library(), key ?? '')
  try {
    if (!key) return reading ? send(200, await list()) : send(405, { error: 'Not supported.' })
    if (picture) {
      const file = join(folder, 'pictures', picture), type = types[extname(picture)]
      if (reading) {
        const data = await readFile(file)
        // A picture never changes under its name.
        res.writeHead(200, {
          'Content-Type': type, 'Cache-Control': 'private, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff',
        })
        return res.end(data)
      }
      if (req.method !== 'PUT' || req.headers['content-type'] !== type) return send(400, { error: 'Send a JPEG, PNG or WebP.' })
      const data = await body(req, limits.picture)
      await change(async () => {
        await mkdir(join(folder, 'pictures'), { recursive: true })
        await replace(file, data)
      })
      return send(200, {})
    }
    if (part === 'cut') {
      if (reading) return send(200, await json(join(folder, 'cut.json')) ?? {})
      if (req.method !== 'PUT') return send(405, { error: 'Not supported.' })
      const next = cut.parse(JSON.parse((await body(req, 10_000_000)).toString()))
      const kept = await change(() => keepCut(key, next))
      return kept ? send(200, {}) : send(409, { error: 'The film was drawn again since.' })
    }
    if (part === 'board' || part === 'film') {
      const file = join(folder, part + '.json')
      if (reading) {
        const data = await json(file)
        if (!data) return send(404, { error: 'That storyboard no longer exists.' })
        if (part === 'board') await change(() => sweep(key, data))
        return send(200, data)
      }
      if (req.method !== 'PUT') return send(405, { error: 'Not supported.' })
      const next = write.parse(JSON.parse((await body(req, limits.json)).toString()))
      await change(async () => {
        await mkdir(folder, { recursive: true })
        await replace(file, JSON.stringify(next.data))
        // New sand starts from an automatic cut.
        if (part === 'film') await rm(join(folder, 'cut.json'), { force: true })
        await patch(key, next.card)
      })
      return send(200, {})
    }
    if (part === 'copy' && req.method === 'POST') {
      const next = copy.parse(JSON.parse((await body(req, 10_000)).toString()))
      await change(async () => {
        await cp(folder, join(library(), next.id), { recursive: true, errorOnExist: true, force: false })
        const board = join(library(), next.id, 'board.json'), data = await json(board)
        if (data) await replace(board, JSON.stringify({ ...data, title: next.title }))
        await patch(next.id, { title: next.title })
      })
      return send(200, {})
    }
    if (!part && req.method === 'DELETE') {
      await change(() => rm(folder, { recursive: true, force: true }))
      return send(200, {})
    }
    send(405, { error: 'Not supported.' })
  } catch (error) {
    if (res.destroyed || res.headersSent) return
    if (missing(error)) return send(404, { error: 'That storyboard no longer exists.' })
    if (error instanceof RangeError) return send(413, { error: 'That file is too large for the library.' })
    if (error instanceof SyntaxError || error instanceof z.ZodError) return send(400, { error: 'This storyboard could not be read.' })
    send(500, { error: 'Could not use the library folder. Check that ' + library() + ' is writable.' })
  }
}

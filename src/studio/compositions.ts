import type { Stroke } from '../lightbox/sand.ts'
import type { Story } from '../lightbox/story.ts'
import { decode, pictureName, storable } from './pictures.ts'
import { pictureModel } from './pictureModels.ts'
import { insertScene, newScene, type Board, type Message, type Scene } from './board.ts'
import type { SceneDirection } from './storyboard.ts'

// The library of compositions, kept on this computer. Cards are small, so the
// library lists quickly. Boards, pictures and drawn films load when opened.
export type Card = {
  id: string
  // A board has a canvas to return to. A film is only its strokes.
  kind: 'board' | 'film'
  title: string
  scenes: number
  updated: number
  drawn?: number
  poster?: string
}
// imageProvider holds the picture model. Older boards name Gemini or OpenAI.
// pace is the seconds each scene runs on screen, or 0 for natural speed.
export type Document = Board & { method: string; imageProvider: string; pace?: number; chat: Message[] }
export type Film = {
  strokes: Stroke[]
  shots?: SceneDirection['shots'][]
  // The edited camera track, for a film saved from the studio.
  story?: Story
  holds?: number[]
  pace?: number
  // What the board looked like when it was drawn, and each scene's sand.
  key?: string
  sand?: Record<string, { image: string; note: string }>
}
type Stored = Omit<Document, 'scenes'> & { scenes: Omit<Scene, 'image'>[] }

// The Node server keeps the library as files and serves the pictures.
const root = '/api/compositions'
export const unreachable = 'The library did not answer. Check that Sand Studio is still running.'
async function call(path: string, method = 'GET', body?: string | Blob) {
  const response = await fetch(root + path, {
    method, body,
    headers: {
      'X-Sand-Studio': 'library',
      ...(body === undefined ? {} : { 'Content-Type': typeof body === 'string' ? 'application/json' : body.type }),
    },
    // Lets the last save finish while the page closes. Browsers cap its size.
    keepalive: typeof body === 'string' && body.length < 20_000,
  }).catch(() => { throw Error(unreachable) })
  const data = await response.json().catch(() => ({}))
  if (response.status === 404 && method === 'GET') return undefined
  if (!response.ok) throw Error(data.error ?? unreachable)
  return data
}
const write = (id: string, part: 'board' | 'film', data: object, card: Partial<Card>) =>
  call('/' + id + '/' + part, 'PUT', JSON.stringify({ card, data }))

// Pictures already sent for each board, so autosave only adds new ones.
const written = new Map<string, Set<string>>()

export const listCompositions = async (): Promise<Card[]> => await call('/') ?? []

export async function saveBoard(id: string, doc: Document, cover?: string) {
  const known = written.get(id) ?? new Set<string>()
  written.set(id, known)
  for (const { image, picture } of doc.scenes) {
    if (!image || !picture || known.has(picture)) continue
    await call('/' + id + '/pictures/' + picture, 'PUT', await (await fetch(image.src)).blob())
    known.add(picture)
  }
  const scenes = doc.scenes.map(scene => ({ ...scene, image: undefined }))
  await write(id, 'board', { ...doc, scenes } satisfies Stored, {
    kind: 'board', title: doc.title, scenes: doc.scenes.length, ...(cover === undefined ? {} : { poster: cover }),
  })
}

// Opening a board without a picture that is only out of reach would save it
// that way, so stop unless the file itself is missing or damaged.
async function gone(source: string) {
  const response = await fetch(source).catch(() => undefined)
  if (!response?.ok && response?.status !== 404) throw Error(unreachable)
  return undefined
}
export async function readBoard(id: string): Promise<Document | undefined> {
  const doc: Stored | undefined = await call('/' + id + '/board')
  if (!doc) return
  const scenes = await Promise.all(doc.scenes.map(async scene => {
    const source = root + '/' + id + '/pictures/' + scene.picture
    const image = scene.picture ? await decode(source).catch(() => gone(source)) : undefined
    return { ...scene, image, picture: image && scene.picture }
  }))
  written.set(id, new Set(scenes.flatMap(s => s.picture ?? [])))
  return { ...doc, scenes }
}

export const readFilm = (id: string): Promise<Film | undefined> => call('/' + id + '/film')
export const saveFilm = (id: string, film: Film, card: Partial<Card>) =>
  write(id, 'film', film, { ...card, drawn: Date.now() })

export async function removeComposition(id: string) {
  await call('/' + id, 'DELETE')
  written.delete(id)
}
export const duplicateComposition = (card: Card) => call('/' + card.id + '/copy', 'POST',
  JSON.stringify({ id: crypto.randomUUID(), title: (card.title + ' copy').slice(0, 48) }))

// The drawing open on the lightbox belongs to this browser, like the rest of
// its state. A film of several detailed pictures is too large for
// localStorage, so it goes in IndexedDB.
async function open<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('sand-open-drawing', 1)
    request.onupgradeneeded = () => { request.result.createObjectStore('open') }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('open', mode)
      const request = work(tx.objectStore('open'))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}
export const keepOpen = (drawing: unknown) => open('readwrite', store => store.put(drawing, 'drawing'))
export const readOpen = () => open<unknown>('readonly', store => store.get('drawing'))

// Boards used to share one draft. Bring it into the library once.
export async function adoptDraft() {
  const flag = 'sand-compositions.adopted'
  if (localStorage.getItem(flag)) return
  const names = await indexedDB.databases()
  if (names.some(db => db.name === 'sand-storyboard')) {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('sand-storyboard')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    try {
      type Old = { title: string; idea: string; method: string; imageProvider?: string; frames: (Omit<Scene, 'image'> & { image?: string })[] }
      const old = await new Promise<Old | undefined>((resolve, reject) => {
        const request = db.transaction('drafts').objectStore('drafts').get('current')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      if (old?.frames.length) {
        const doc: Document = {
          title: old.title, idea: old.idea, method: old.method, imageProvider: pictureModel(old.imageProvider),
          scenes: [], notes: [], chat: [],
        }
        for (const frame of old.frames) {
          const image = frame.image ? await decode(frame.image).then(storable).catch(() => undefined) : undefined
          const scene = newScene(frame.title, frame.prompt)
          insertScene(doc, { ...frame, ...scene, x: frame.x, y: frame.y, zoom: frame.zoom, image, picture: image && pictureName(image) })
        }
        await saveBoard(crypto.randomUUID(), doc)
      }
    } finally {
      db.close()
    }
  }
  localStorage.setItem(flag, '1')
}

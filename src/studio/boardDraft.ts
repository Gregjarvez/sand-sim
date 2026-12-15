import type { Frame } from './imageFilm.ts'

export type Draft = {
  title: string
  idea: string
  method: string
  imageProvider: string
  frames: Frame[]
}
type Stored = Omit<Draft, 'frames'> & { frames: (Omit<Frame, 'image'> & { image?: string })[] }

export async function decode(source: string | File) {
  const image = new Image()
  image.src = typeof source === 'string' ? source : await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(source)
  })
  try {
    await image.decode()
    return image
  } catch {
    throw Error('Could not read this image. Try a JPEG or PNG.')
  }
}

export async function openDraft() {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('sand-storyboard', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  db.onversionchange = () => db.close()
  return {
    async read(): Promise<Draft | undefined> {
      const saved = await new Promise<Stored | undefined>((resolve, reject) => {
        const request = db.transaction('drafts').objectStore('drafts').get('current')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      if (!saved) return
      const frames = await Promise.all(saved.frames.map(async frame => ({
        ...frame, image: frame.image ? await decode(frame.image) : undefined,
      })))
      return { ...saved, frames }
    },
    write(draft: Draft) {
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction('drafts', 'readwrite')
        const frames = draft.frames.map(f => ({ ...f, image: f.image?.src }))
        tx.objectStore('drafts').put({ ...draft, frames }, 'current')
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
      })
    },
  }
}

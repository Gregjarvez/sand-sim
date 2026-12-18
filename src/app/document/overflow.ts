import type { Rehearsal } from '../../replay/replay.ts'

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
// A long film set aside on opening keeps its slot, so the next long film
// is written to the other one. 'shelf' holds a film moved from localStorage.
export type Slot = 'drawing' | 'open' | 'shelf'
export const keepOpen = (drawing: unknown, slot: Slot = 'drawing') => open('readwrite', store => store.put(drawing, slot))
export const readOpen = (slot: Slot = 'drawing') => open<unknown>('readonly', store => store.get(slot))

// What the sand of the last few films looked like over time. Each record
// names the film and the machine it was measured with, so it stays apart from
// the drawing and a settings change never has to write the drawing again.
export const readRehearsals = () => open<Rehearsal[] | undefined>('readonly', store => store.get('rehearsals'))
export async function keepRehearsal(next: Rehearsal) {
  const kept = await readRehearsals() ?? []
  await open('readwrite', store => store.put([next, ...kept.filter(r => r.key !== next.key)].slice(0, 8), 'rehearsals'))
}

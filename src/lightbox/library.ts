type Photo = { id: string; file: File; thumbnail: string; added: number }

async function access<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>) {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open('sand-lightbox-photos', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('photos', { keyPath: 'id' })
    open.onsuccess = () => resolve(open.result)
    open.onerror = () => reject(open.error)
  })
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction('photos', mode)
      const request = action(tx.objectStore('photos'))
      tx.oncomplete = () => resolve(request.result)
      tx.onabort = () => reject(tx.error)
    })
  } finally {
    db.close()
  }
}

export function photoLibrary(open: (file: File, trace: boolean) => void) {
  const list = document.getElementById('photo-list')!
  const status = document.getElementById('library-status')!
  const count = document.getElementById('photo-count')!

  function row({ file, thumbnail, id }: Photo) {
    const item = document.createElement('div')
    item.className = 'row'
    const load = document.createElement('button')
    const image = new Image()
    image.src = thumbnail
    image.alt = ''
    const name = document.createElement('span')
    name.textContent = file.name
    load.append(image, name)
    load.title = 'Open ' + file.name
    load.onclick = () => open(file, false)
    const trace = document.createElement('button')
    trace.textContent = 'Trace'
    trace.onclick = () => open(file, true)
    const remove = document.createElement('button')
    remove.textContent = 'Delete'
    remove.onclick = async () => {
      if (!confirm('Delete “' + file.name + '” from this browser’s photo library? Your drawing will stay.')) return
      try {
        await access('readwrite', store => store.delete(id))
        await refresh()
      } catch {
        status.textContent = 'Could not delete this photo. Try again.'
      }
    }
    item.append(load, trace, remove)
    return item
  }

  async function refresh() {
    try {
      const photos: Photo[] = await access('readonly', store => store.getAll())
      list.replaceChildren(...photos.sort((a, b) => b.added - a.added).map(row))
      count.textContent = String(photos.length)
      status.textContent = photos.length ? '' : 'Imported photos will appear here.'
    } catch {
      status.textContent = 'Photo library unavailable. Check browser storage permissions.'
    }
  }
  void refresh()

  return async (file: File, image: HTMLImageElement) => {
    try {
      const canvas = document.createElement('canvas')
      const scale = 160 / Math.max(image.naturalWidth, image.naturalHeight)
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
      const bytes = await file.arrayBuffer()
      const key = crypto.subtle
        ? new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
        : crypto.getRandomValues(new Uint8Array(16))
      const photo: Photo = {
        id: Array.from(key, b => b.toString(16).padStart(2, '0')).join(''),
        added: Date.now(),
        thumbnail: canvas.toDataURL('image/webp', 0.85),
        file: new File([bytes], file.name, { type: file.type }),
      }
      await access('readwrite', store => store.put(photo))
      await refresh()
    } catch {
      status.textContent = 'Photo open for this session only. Check available browser storage.'
    }
  }
}

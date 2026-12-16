import type { Axis } from '../../camera/camera.ts'
import { createElement, ScanLine, ShieldCheck, Sparkles, Trash2, type IconNode } from 'lucide'
import type { Answer, Brief } from '../../ai/contract.ts'
import { assessImage, isGoodFit, isStaleFit, type PhotoFit } from '../../photo/suitability.ts'

// Region and mark positions in the answer are percentages of the photo as
// the director saw it, laid across or along the tray. Older plans were across.
export type PhotoPlan = { answer: Answer; crop: number; provider: Brief['provider']; model?: string; direction: string; axis?: Axis }
// A record of the last drawing made from a photo. Only a small preview is
// kept: drawings regenerate quickly, and a saved plan replays offline.
export type PhotoOutput = { method: string; strokes: number; seconds: number; thumbnail: string; created: number }
export type PhotoCredit = {
  title?: string
  author?: string
  license?: string
  bankLabel?: string
  sourceUrl?: string
  // AI Director direction suggested by the search the photo came from.
  brief?: string
}
export type PhotoRecord = {
  id: string
  file: File
  thumbnail: string
  added: number
  width?: number
  height?: number
  fit?: PhotoFit
  credit?: PhotoCredit
  plan?: PhotoPlan
  output?: PhotoOutput
}
type Filter = 'all' | 'fit' | 'drawn'
export type Use = 'convert' | 'trace'

const day = 864e5

// The heading a photo is listed under, from the day it was added.
export function dateGroup(time: number, now = Date.now()) {
  const today = new Date(now)
  const midnight = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  if (time >= midnight) return 'Today'
  if (time >= midnight - day) return 'Yesterday'
  if (time >= midnight - 6 * day) return 'Previous 7 days'
  return new Date(time).toLocaleDateString('en', { month: 'long', year: 'numeric' })
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return bytes + ' B'
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024,
    unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return (value < 10 ? value.toFixed(1) : Math.round(value)) + ' ' + units[unit]
}

// The space a photo takes: the original plus its previews.
export function photoBytes(photo: { file: Blob; thumbnail: string; output?: { thumbnail: string } }) {
  return photo.file.size + photo.thumbnail.length + (photo.output?.thumbnail.length ?? 0)
}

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

function icon(node: IconNode) {
  const svg = createElement(node)
  svg.setAttribute('aria-hidden', 'true')
  return svg
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text) node.textContent = text
  return node
}

function when(time: number) {
  const date = new Date(time)
  return dateGroup(time) === 'Today'
    ? date.toLocaleTimeString('en', { hour: 'numeric', minute: '2-digit' })
    : date.toLocaleDateString('en', { month: 'short', day: 'numeric' })
}

export function photoLibrary(open: (file: File, trace: boolean, photo: PhotoRecord) => void) {
  const list = document.getElementById('photo-list')!
  const status = document.getElementById('library-status')!
  const count = document.getElementById('photo-count')!
  const filters = document.getElementById('photo-filters')!
  const storage = document.getElementById('library-storage')!
  const drop = document.getElementById('photo-drop')!
  const views = document.getElementById('photo-views')!
  let photos: PhotoRecord[] = []
  let filter: Filter = 'all'
  let current: { id: string; use: Use } | undefined

  // The library and the free photo finder share one place in the tab.
  function show(view: 'library' | 'find') {
    for (const button of views.querySelectorAll<HTMLButtonElement>('button'))
      button.setAttribute('aria-pressed', String(button.dataset.view === view))
    document.getElementById('photo-library')!.hidden = view !== 'library'
    document.getElementById('source-finder')!.hidden = view !== 'find'
  }
  for (const button of views.querySelectorAll<HTMLButtonElement>('button'))
    button.onclick = () => show(button.dataset.view as 'library' | 'find')
  document.getElementById('find-photos')!.onclick = () => {
    show('find')
    document.getElementById('source-query')!.focus()
  }

  // One tile per photo: the picture, its Sand fit and what became of it.
  function tile(photo: PhotoRecord) {
    const { file, thumbnail, id, plan, output, fit, credit } = photo
    const name = credit?.title || file.name
    const item = element('article', 'photo tile')
    item.dataset.id = id
    const now = current?.id === id ? current.use : undefined
    if (now) item.setAttribute('aria-current', 'true')

    const load = element('button', 'open')
    load.title = [
      name,
      photo.width && photo.height ? photo.width + ' × ' + photo.height : '',
      formatBytes(file.size),
      'added ' + when(photo.added),
    ]
      .filter(Boolean)
      .join(' · ')
    const pictures = element('span', 'pictures')
    const image = new Image()
    image.src = thumbnail
    image.alt = ''
    pictures.append(image)
    if (output) {
      const drawn = new Image()
      drawn.src = output.thumbnail
      drawn.alt = ''
      drawn.className = 'drawn'
      drawn.title = 'Last drawing ' + when(output.created) + ' · ' + Math.max(1, Math.round(output.seconds / 60)) + ' min film'
      pictures.append(drawn)
    }
    if (fit) {
      const badge = element('em', `badge fit-${fit.tier}`, fit.label + ' · ' + fit.score)
      const detail = [fit.reasons.join(', '), fit.suggestion].filter(Boolean).join(' · ')
      badge.title = `Sand fit ${fit.score}/100${fit.refined ? ' (AI-refined)' : ''}${detail ? ' — ' + detail : ''}`
      pictures.append(badge)
    }
    if (now) pictures.append(element('em', 'now', now === 'trace' ? 'Guide' : 'Open'))
    const info = element('span', 'info')
    const meta = element(
      'small',
      'meta',
      output
        ? output.method + ' · ' + output.strokes.toLocaleString('en') + ' strokes'
        : credit?.bankLabel
          ? [credit.bankLabel, credit.license].filter(Boolean).join(' · ')
          : 'Not drawn yet',
    )
    if (plan) {
      const saved = element('span', 'plan')
      saved.title = (plan.provider === 'claude' ? 'Claude' : 'Codex') + (plan.model ? ' · ' + plan.model : '') + ' · ' + plan.answer.message
      saved.append(icon(Sparkles), element('span', 'visually-hidden', 'AI plan saved'))
      meta.append(saved)
    }
    info.append(element('strong', '', name), meta)
    load.append(pictures, info)
    load.onclick = () => open(file, false, photo)

    const tools = element('div', 'tools')
    const trace = element('button', 'trace')
    trace.title = 'Trace by hand'
    trace.setAttribute('aria-label', 'Trace ' + name)
    trace.append(icon(ScanLine))
    trace.onclick = () => open(file, true, photo)
    const remove = element('button', 'remove')
    remove.append(icon(Trash2))
    remove.title = 'Delete from library'
    remove.setAttribute('aria-label', 'Delete ' + file.name)
    remove.onclick = async () => {
      if (!confirm('Delete “' + name + '” from this browser’s photo library? Your drawing will stay.')) return
      try {
        await access('readwrite', store => store.delete(id))
        await refresh()
      } catch {
        status.textContent = 'Could not delete this photo. Try again.'
      }
    }
    tools.append(trace, remove)
    item.append(load, tools)
    return item
  }

  const matches = (photo: PhotoRecord) =>
    filter === 'all' ? true : filter === 'fit' ? isGoodFit(photo.fit) : !!photo.output

  function render() {
    count.textContent = String(photos.length)
    drop.classList.toggle('compact', photos.length > 0)
    filters.hidden = photos.length < 3
    if (filters.hidden) filter = 'all'
    for (const button of filters.querySelectorAll<HTMLButtonElement>('button'))
      button.setAttribute('aria-pressed', String(button.dataset.filter === filter))
    const shown = photos.filter(matches)
    list.replaceChildren(...shown.map(tile))
    status.textContent =
      !photos.length || shown.length
        ? ''
        : filter === 'fit'
          ? 'No strong sand fits yet. Find free photos for high-contrast picks.'
          : 'No drawings yet. Open a photo to create one.'
    void showStorage()
  }

  // One quiet line: how much the library holds and whether it is protected.
  async function showStorage() {
    storage.hidden = !photos.length
    if (!photos.length) return
    const used = photos.reduce((sum, photo) => sum + photoBytes(photo), 0)
    const parts: Node[] = [
      element('span', 'used', photos.length + (photos.length === 1 ? ' photo · ' : ' photos · ') + formatBytes(used) + ' in this browser'),
    ]
    const kept = await navigator.storage?.persisted?.().catch(() => false)
    if (kept) {
      const safe = element('small', 'safe', 'Kept safe')
      safe.prepend(icon(ShieldCheck))
      safe.title = 'The browser will not clear the library when space runs low.'
      parts.push(safe)
    } else if (navigator.storage?.persist) {
      const keep = element('button', 'link', 'Keep safe')
      keep.title = 'Ask the browser not to clear the library when space runs low'
      keep.onclick = async () => {
        const granted = await navigator.storage.persist().catch(() => false)
        status.textContent = granted ? '' : 'The browser may clear photos when space runs low. Keep originals elsewhere too.'
        void showStorage()
      }
      parts.push(keep)
    }
    storage.replaceChildren(...parts)
  }
  let backfilling = false
  async function backfillFits() {
    if (backfilling) return
    const missing = photos.filter(photo => isStaleFit(photo.fit) && photo.thumbnail)
    if (!missing.length) return
    backfilling = true
    try {
      let updated = false
      for (const photo of missing) {
        try {
          const img = new Image()
          img.src = photo.thumbnail
          await img.decode()
          const fit = assessImage(img)
          await update(photo.id, record => (record && isStaleFit(record.fit) ? { ...record, fit } : record))
          updated = true
        } catch {
          // Skip unreadable thumbnail and continue.
        }
      }
      if (updated) await refresh()
    } finally {
      backfilling = false
    }
  }

  async function refresh() {
    try {
      photos = (await access<PhotoRecord[]>('readonly', store => store.getAll())).sort((a, b) => b.added - a.added)
      render()
      void backfillFits()
    } catch {
      status.textContent = 'Photo library unavailable. Check browser storage permissions.'
    }
  }
  for (const button of filters.querySelectorAll<HTMLButtonElement>('button'))
    button.onclick = () => {
      filter = button.dataset.filter as Filter
      render()
    }
  void refresh()

  // Update the same record in one transaction, preserving plans on reimport
  // and never recreating an original deleted while a request was running.
  function update(id: string, change: (previous?: PhotoRecord) => PhotoRecord | undefined) {
    return access('readwrite', store => {
      const request = store.get(id)
      request.onsuccess = () => {
        const next = change(request.result)
        if (next) store.put(next)
      }
      return request
    })
  }

  async function savePlan(id: string, plan: PhotoPlan) {
    try {
      await update(id, photo => photo && { ...photo, plan })
      await refresh()
    } catch {
      status.textContent = 'Could not save the AI plan in this browser.'
    }
  }

  async function saveFit(id: string, fit: PhotoFit) {
    try {
      await update(id, photo => photo && { ...photo, fit })
      await refresh()
    } catch {
      // Non-critical tag update.
    }
  }

  async function saveOutput(id: string, output: PhotoOutput) {
    try {
      await update(id, photo => photo && { ...photo, output })
      await refresh()
    } catch {
      // The drawing itself is saved with the film. Only the preview is lost.
    }
  }

  // Mark the photo now open in Photo to sand or as a tracing guide.
  function select(id?: string, use: Use = 'convert') {
    const next = id ? { id, use } : undefined
    if (next?.id === current?.id && next?.use === current?.use) return
    current = next
    render()
  }

  async function save(file: File, image: HTMLImageElement, credit?: PhotoCredit): Promise<PhotoRecord | undefined> {
    try {
      const canvas = document.createElement('canvas')
      const scale = 160 / Math.max(image.naturalWidth, image.naturalHeight)
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
      const fit = assessImage(image)
      const bytes = await file.arrayBuffer()
      const key = crypto.subtle
        ? new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
        : crypto.getRandomValues(new Uint8Array(16))
      const photo: PhotoRecord = {
        id: Array.from(key, b => b.toString(16).padStart(2, '0')).join(''),
        added: Date.now(),
        width: image.naturalWidth,
        height: image.naturalHeight,
        fit,
        ...(credit ? { credit } : {}),
        thumbnail: canvas.toDataURL('image/webp', 0.85),
        file: new File([bytes], file.name, { type: file.type }),
      }
      await update(photo.id, previous => {
        photo.plan = previous?.plan
        photo.output = previous?.output
        photo.credit = photo.credit ?? previous?.credit
        return photo
      })
      // Saved originals are worth protecting from automatic cleanup.
      if (!photos.length) void navigator.storage?.persist?.().catch(() => false)
      void refresh()
      return photo
    } catch {
      status.textContent = 'Photo open for this session only. Check available browser storage.'
    }
  }
  return { save, savePlan, saveFit, saveOutput, select }
}

import { createElement, Brush, CheckCircle2, ScanLine, ShieldCheck, Sparkles, Trash2, type IconNode } from 'lucide'
import type { Answer, Brief } from '../studio/contract.ts'
import { assessImage, isGoodFit, type PhotoFit } from './suitability.ts'

export type PhotoPlan = { answer: Answer; crop: number; provider: Brief['provider']; model?: string; direction: string }
// A record of the last drawing made from a photo. Only a small preview is
// kept: drawings regenerate quickly, and a saved plan replays offline.
export type PhotoOutput = { method: string; strokes: number; seconds: number; thumbnail: string; created: number }
export type PhotoCredit = { title?: string; author?: string; license?: string; bankLabel?: string; sourceUrl?: string }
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
type Filter = 'all' | 'fit' | 'drawn' | 'new'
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
  let photos: PhotoRecord[] = []
  let filter: Filter = 'all'
  let current: { id: string; use: Use } | undefined

  function row(photo: PhotoRecord) {
    const { file, thumbnail, id, plan, output, fit, credit } = photo
    const item = element('article', 'photo')
    item.dataset.id = id
    if (current?.id === id) item.setAttribute('aria-current', 'true')

    const load = element('button', 'open')
    load.title = 'Open ' + file.name + ' in Photo to sand'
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
      pictures.append(drawn)
    }
    const info = element('span', 'info')
    const name = element('strong', '', credit?.title || file.name)
    const facts = [
      photo.width && photo.height ? photo.width + ' × ' + photo.height : '',
      credit?.bankLabel ? [credit.bankLabel, credit.license].filter(Boolean).join(' · ') : formatBytes(file.size),
      when(photo.added),
    ]
    const meta = element('small', 'meta', facts.filter(Boolean).join(' · '))
    const tags = element('span', 'tags')
    if (current?.id === id) tags.append(element('em', 'tag now', current.use === 'trace' ? 'Guide' : 'Open'))
    if (fit) {
      const tag = element('em', `tag fit fit-${fit.tier}`)
      if (fit.tier === 'strong') tag.append(icon(CheckCircle2))
      tag.append(fit.label + ' · ' + fit.score)
      const detail = [fit.reasons.join(', '), fit.suggestion].filter(Boolean).join(' · ')
      tag.title = `Sand fit ${fit.score}/100${fit.refined ? ' (AI-refined)' : ''}${detail ? ' — ' + detail : ''}`
      tags.append(tag)
    }
    if (output) {
      const tag = element('em', 'tag drawn')
      tag.append(icon(Brush), output.method + ' · ' + output.strokes.toLocaleString('en') + ' strokes')
      tag.title = 'Last drawing ' + when(output.created) + ' · ' + Math.max(1, Math.round(output.seconds / 60)) + ' min film'
      tags.append(tag)
    } else tags.append(element('em', 'tag', 'Not drawn yet'))
    if (plan) {
      const tag = element('em', 'tag plan')
      tag.append(icon(Sparkles), 'AI plan saved')
      tag.title = (plan.provider === 'claude' ? 'Claude' : 'Codex') + (plan.model ? ' · ' + plan.model : '') + ' · ' + plan.answer.message
      tags.append(tag)
    }
    info.append(name, meta, tags)
    load.append(pictures, info)
    load.onclick = () => open(file, false, photo)

    const tools = element('div', 'tools')
    const trace = element('button', 'trace')
    trace.title = 'Trace ' + file.name + ' by hand'
    trace.append(icon(ScanLine), element('span', '', 'Trace'))
    trace.onclick = () => open(file, true, photo)
    const remove = element('button', 'remove')
    remove.append(icon(Trash2))
    remove.title = 'Delete from library'
    remove.setAttribute('aria-label', 'Delete ' + file.name)
    remove.onclick = async () => {
      if (!confirm('Delete “' + file.name + '” from this browser’s photo library? Your drawing will stay.')) return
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
    filter === 'all'
      ? true
      : filter === 'fit'
        ? isGoodFit(photo.fit)
        : (filter === 'drawn') === !!photo.output

  function render() {
    const drawn = photos.filter(photo => photo.output).length
    const goodFit = photos.filter(photo => isGoodFit(photo.fit)).length
    count.textContent = String(photos.length)
    drop.classList.toggle('compact', photos.length > 0)
    filters.hidden = photos.length < 2
    for (const button of filters.querySelectorAll<HTMLButtonElement>('button')) {
      const key = button.dataset.filter as Filter
      button.setAttribute('aria-pressed', String(key === filter))
      button.querySelector('span')!.textContent = String(
        key === 'all'
          ? photos.length
          : key === 'fit'
            ? goodFit
            : key === 'drawn'
              ? drawn
              : photos.length - drawn,
      )
    }
    const shown = photos.filter(matches)
    const groups = new Map<string, PhotoRecord[]>()
    for (const photo of shown) {
      const name = dateGroup(photo.added)
      groups.set(name, [...(groups.get(name) ?? []), photo])
    }
    list.replaceChildren(
      ...[...groups].map(([name, members]) => {
        const group = element('section', 'day')
        const head = element('h3', '', name)
        head.append(element('span', '', String(members.length)))
        group.append(head, ...members.map(row))
        return group
      }),
    )
    status.textContent = !photos.length
      ? 'Imported photos will appear here.'
      : shown.length
        ? ''
        : filter === 'fit'
          ? 'No high-contrast sand fits yet. Try the free photo finder below.'
          : filter === 'drawn'
            ? 'No drawings yet. Open a photo and create one.'
            : 'Every photo has a drawing.'
    void showStorage()
  }

  async function showStorage() {
    const used = photos.reduce((sum, photo) => sum + photoBytes(photo), 0)
    storage.hidden = !photos.length
    if (!photos.length) return
    const summary = element('span', 'used', photos.length + (photos.length === 1 ? ' photo · ' : ' photos · ') + formatBytes(used))
    const parts: Node[] = [summary]
    const estimate = await navigator.storage?.estimate?.().catch(() => undefined)
    if (estimate?.quota) {
      const meter = element('meter')
      meter.min = 0
      meter.max = estimate.quota
      meter.value = estimate.usage ?? used
      meter.title = formatBytes(estimate.usage ?? used) + ' of ' + formatBytes(estimate.quota) + ' used by Sand Studio'
      const free = element('small', '', formatBytes(Math.max(0, estimate.quota - (estimate.usage ?? 0))) + ' free')
      parts.push(meter, free)
    }
    const kept = await navigator.storage?.persisted?.().catch(() => false)
    if (kept) {
      const safe = element('small', 'safe', 'Kept on this device')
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
    const missing = photos.filter(photo => !photo.fit && photo.thumbnail)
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
          await update(photo.id, record => record && !record.fit ? { ...record, fit } : record)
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

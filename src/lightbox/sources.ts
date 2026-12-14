import { createElement, BookmarkPlus, Check, ExternalLink, Link2, Search, Sparkles, type IconNode } from 'lucide'
import type { PhotoCredit } from './library.ts'
import { sourcePresets, type ImageBank, type SourceItem, type SourceSearchResponse } from './sourceTypes.ts'
import { assessImage, type PhotoFit } from './suitability.ts'

type ImportActions = {
  openImported: (file: File, credit?: PhotoCredit) => Promise<void>
  saveImported: (file: File, credit?: PhotoCredit) => Promise<boolean>
}

type RankedEntry = {
  item: SourceItem
  order: number
  fit?: PhotoFit
  card: HTMLElement
  badge: HTMLElement
  saveButton: HTMLButtonElement
}

function icon(node: IconNode) {
  const svg = createElement(node)
  svg.setAttribute('aria-hidden', 'true')
  return svg
}

function slugName(title: string, mime: string) {
  const ext =
    mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : mime === 'image/avif' ? '.avif' : '.jpg'
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
  return (base || 'photo') + ext
}

async function fetchRemoteFile(url: string, titleHint: string, signal?: AbortSignal) {
  const response = await fetch('/api/sources/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Sand-Studio': 'sources' },
    body: JSON.stringify({ url }),
    signal,
  })
  if (!response.ok) {
    let message = 'Could not import this image.'
    try {
      const data = (await response.json()) as { error?: string }
      if (data.error) message = data.error
    } catch {
      // Keep fallback message.
    }
    throw Error(message)
  }
  const blob = await response.blob()
  const mime = blob.type || 'image/jpeg'
  return new File([blob], slugName(titleHint, mime), { type: mime })
}

export function sourceFinder(actions: ImportActions) {
  const presetsWrap = document.getElementById('source-presets')!
  const form = document.getElementById('source-form') as HTMLFormElement
  const queryInput = document.getElementById('source-query') as HTMLInputElement
  const bankSelect = document.getElementById('source-bank') as HTMLSelectElement
  const rankToggle = document.getElementById('source-rank') as HTMLInputElement
  const searchButton = document.getElementById('source-search') as HTMLButtonElement
  const resultsWrap = document.getElementById('source-results')!
  const status = document.getElementById('source-status')!
  const moreButton = document.getElementById('source-more') as HTMLButtonElement
  const urlForm = document.getElementById('source-url-form') as HTMLFormElement
  const urlInput = document.getElementById('source-url') as HTMLInputElement
  const urlButton = document.getElementById('source-url-import') as HTMLButtonElement

  let activePreset = ''
  let currentQuery = ''
  let currentBank: ImageBank = 'all'
  let page = 1
  let searchAbort: AbortController | undefined
  let entries: RankedEntry[] = []

  function renderPresetButtons() {
    presetsWrap.replaceChildren(
      ...sourcePresets.map((preset) => {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'preset-chip'
        button.dataset.preset = preset.id
        button.setAttribute('aria-pressed', String(preset.id === activePreset))
        button.title = preset.note
        button.textContent = preset.label
        button.onclick = () => {
          activePreset = preset.id
          queryInput.value = preset.query
          bankSelect.value = preset.bank
          renderPresetButtons()
          void runSearch(preset.query, preset.bank, 1)
        }
        return button
      }),
    )
  }

  function applyOrder() {
    if (!entries.length) return
    const ordered = [...entries].sort((a, b) => {
      if (!rankToggle.checked) return a.order - b.order
      const sa = a.fit?.score ?? -1
      const sb = b.fit?.score ?? -1
      return sb !== sa ? sb - sa : a.order - b.order
    })
    resultsWrap.replaceChildren(...ordered.map((entry) => entry.card))
  }

  function buildCard(item: SourceItem, order: number): RankedEntry {
    const card = document.createElement('article')
    card.className = 'source-card'

    const media = document.createElement('div')
    media.className = 'source-media'
    const img = new Image()
    img.loading = 'lazy'
    img.decoding = 'async'
    img.alt = item.title
    img.src = '/api/sources/thumb?url=' + encodeURIComponent(item.thumbUrl)

    const badge = document.createElement('span')
    badge.className = 'source-badge pending'
    badge.textContent = 'Scoring…'
    media.append(img, badge)

    const body = document.createElement('div')
    body.className = 'source-body'
    const title = document.createElement('strong')
    title.textContent = item.title
    title.title = item.title
    const meta = document.createElement('small')
    const link = document.createElement('a')
    link.href = item.sourceUrl
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.title = `Open source on ${item.bankLabel}`
    link.append(document.createTextNode(`${item.bankLabel} · ${item.license}`), icon(ExternalLink))
    meta.append(document.createTextNode(item.author + ' · '), link)

    const row = document.createElement('div')
    row.className = 'source-actions'
    const saveButton = document.createElement('button')
    saveButton.type = 'button'
    saveButton.className = 'bordered'
    saveButton.append(icon(BookmarkPlus), document.createTextNode('Save'))
    const openButton = document.createElement('button')
    openButton.type = 'button'
    openButton.className = 'primary'
    openButton.textContent = 'Open'

    const credit: PhotoCredit = {
      title: item.title,
      author: item.author,
      license: item.license,
      bankLabel: item.bankLabel,
      sourceUrl: item.sourceUrl,
    }

    async function importItem(openAfter: boolean) {
      saveButton.disabled = true
      openButton.disabled = true
      const previous = openAfter ? openButton.textContent : ''
      if (openAfter) openButton.textContent = 'Loading…'
      status.textContent = `Importing “${item.title}”…`
      try {
        const file = await fetchRemoteFile(item.imageUrl, item.title)
        if (openAfter) {
          await actions.openImported(file, credit)
          status.textContent = `Opened “${item.title}” and saved it to your library.`
        } else {
          const ok = await actions.saveImported(file, credit)
          status.textContent = ok
            ? `Saved “${item.title}” to your local library.`
            : 'Saved for this session only. Check browser storage.'
        }
        saveButton.replaceChildren(icon(Check), document.createTextNode('Saved'))
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : 'Could not import this photo.'
        saveButton.disabled = false
      } finally {
        openButton.disabled = false
        if (openAfter && previous) openButton.textContent = previous
      }
    }

    saveButton.onclick = () => void importItem(false)
    openButton.onclick = () => void importItem(true)
    row.append(saveButton, openButton)
    body.append(title, meta, row)
    card.append(media, body)

    const entry: RankedEntry = { item, order, card, badge, saveButton }
    img.onload = () => {
      try {
        const fit = assessImage(img)
        entry.fit = fit
        badge.className = `source-badge fit-${fit.tier}`
        badge.textContent = `${fit.label} · ${fit.score}`
        badge.title = [fit.reasons.join(', '), fit.suggestion].filter(Boolean).join(' · ')
        if (rankToggle.checked) applyOrder()
      } catch {
        badge.className = 'source-badge'
        badge.textContent = 'Preview'
      }
    }
    img.onerror = () => {
      badge.className = 'source-badge'
      badge.textContent = 'No preview'
    }
    return entry
  }

  async function runSearch(query: string, bank: ImageBank, nextPage: number) {
    const trimmed = query.trim()
    if (!trimmed) {
      status.textContent = 'Pick a preset or enter a search term.'
      return
    }
    searchAbort?.abort()
    const controller = new AbortController()
    searchAbort = controller
    currentQuery = trimmed
    currentBank = bank
    page = nextPage
    searchButton.disabled = true
    moreButton.hidden = true
    if (nextPage === 1) {
      entries = []
      resultsWrap.replaceChildren()
    }
    status.textContent =
      nextPage === 1 ? 'Searching free public image banks…' : `Loading page ${nextPage}…`
    try {
      const response = await fetch('/api/sources/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Sand-Studio': 'sources' },
        body: JSON.stringify({ query: trimmed, bank, page: nextPage }),
        signal: controller.signal,
      })
      if (!response.ok) {
        let message = 'Photo finder needs the local dev or preview server.'
        try {
          const data = (await response.json()) as { error?: string }
          if (data.error) message = data.error
        } catch {
          // Keep fallback message.
        }
        throw Error(message)
      }
      const data = (await response.json()) as SourceSearchResponse
      if (controller.signal.aborted) return
      const existing = new Set(entries.map((e) => e.item.imageUrl))
      const fresh = data.items.filter((item) => !existing.has(item.imageUrl))
      const start = entries.length
      for (let i = 0; i < fresh.length; i++) entries.push(buildCard(fresh[i], start + i))
      applyOrder()
      moreButton.hidden = fresh.length < 4
      if (!entries.length) {
        status.textContent = 'No matching photos found. Try broader words or switch banks.'
      } else {
        const note = data.warnings.length ? ` (${data.warnings.join(', ')})` : ''
        status.textContent =
          `${entries.length} ${entries.length === 1 ? 'result' : 'results'}` +
          (rankToggle.checked ? ' · ranked by Sand fit' : '') +
          note
      }
    } catch (error) {
      if (controller.signal.aborted) return
      status.textContent = error instanceof Error ? error.message : 'Could not search image banks.'
    } finally {
      if (searchAbort === controller) searchButton.disabled = false
    }
  }

  form.onsubmit = (e) => {
    e.preventDefault()
    activePreset = ''
    renderPresetButtons()
    void runSearch(queryInput.value, bankSelect.value as ImageBank, 1)
  }

  bankSelect.onchange = () => {
    if (queryInput.value.trim()) void runSearch(queryInput.value, bankSelect.value as ImageBank, 1)
  }

  rankToggle.onchange = () => {
    applyOrder()
    if (entries.length) {
      status.textContent =
        `${entries.length} ${entries.length === 1 ? 'result' : 'results'}` +
        (rankToggle.checked ? ' · ranked by Sand fit' : '')
    }
  }

  moreButton.onclick = () => {
    if (currentQuery) void runSearch(currentQuery, currentBank, page + 1)
  }

  urlForm.onsubmit = async (e) => {
    e.preventDefault()
    const raw = urlInput.value.trim()
    if (!raw) return
    urlButton.disabled = true
    status.textContent = 'Importing image from link…'
    try {
      const parsed = new URL(raw)
      const tail = parsed.pathname.split('/').filter(Boolean).at(-1) || 'linked-photo'
      const file = await fetchRemoteFile(raw, tail.replace(/\.[a-z0-9]{2,5}$/i, ''))
      await actions.openImported(file, {
        title: tail.replace(/[-_]+/g, ' ').replace(/\.[a-z0-9]{2,5}$/i, '') || 'Linked photo',
        bankLabel: parsed.hostname.replace(/^www\./, ''),
        sourceUrl: raw,
      })
      urlInput.value = ''
      status.textContent = 'Imported from link and scored in your library.'
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Paste a direct image link (PNG, JPEG, or WebP).'
    } finally {
      urlButton.disabled = false
    }
  }

  searchButton.replaceChildren(icon(Search), document.createTextNode('Search'))
  urlButton.replaceChildren(icon(Link2), document.createTextNode('Import URL'))
  document.getElementById('source-rank-icon')?.replaceChildren(icon(Sparkles))
  renderPresetButtons()
}

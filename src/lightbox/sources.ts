import { createElement, BookmarkPlus, Check, ExternalLink, type IconNode } from 'lucide'
import type { PhotoCredit } from './library.ts'
import {
  presetsFor,
  stockBanks,
  type BankStatus,
  type ImageBank,
  type SourceItem,
  type SourceSearchResponse,
} from './sourceTypes.ts'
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

async function fetchRemoteFile(url: string, titleHint: string, signal?: AbortSignal, ping?: string) {
  const response = await fetch('/api/sources/fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Sand-Studio': 'sources' },
    body: JSON.stringify(ping ? { url, ping } : { url }),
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
  const keyHint = document.getElementById('source-keys')!

  let activePreset = ''
  const presets = presetsFor()
  let currentQuery = ''
  let currentBank: ImageBank = 'all'
  let page = 1
  let searchAbort: AbortController | undefined
  let entries: RankedEntry[] = []
  let keys: BankStatus = { pixabay: false, unsplash: false }

  // Banks without a key stay listed but disabled, with a setup hint.
  function applyKeys() {
    const any = stockBanks.some((bank) => keys[bank])
    for (const bank of stockBanks) {
      const option = bankSelect.querySelector<HTMLOptionElement>(`option[value="${bank}"]`)
      if (!option) continue
      option.disabled = !keys[bank]
      option.textContent = (bank === 'pixabay' ? 'Pixabay' : 'Unsplash') + (keys[bank] ? '' : ' (add key)')
    }
    keyHint.hidden = any
  }

  void fetch('/api/sources/banks')
    .then((response) => (response.ok ? (response.json() as Promise<BankStatus>) : undefined))
    .then((status) => {
      if (!status) return
      keys = { pixabay: !!status.pixabay, unsplash: !!status.unsplash }
      applyKeys()
    })
    .catch(() => {})

  function renderPresetButtons() {
    presetsWrap.replaceChildren(
      ...presets.map((preset) => {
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

  // A result tile matches a library tile: open it, or save it for later.
  function buildCard(item: SourceItem, order: number): RankedEntry {
    const card = document.createElement('article')
    card.className = 'source-card tile'

    const openButton = document.createElement('button')
    openButton.type = 'button'
    openButton.className = 'open'
    openButton.title = `Open “${item.title}” in Photo to sand`
    const media = document.createElement('span')
    media.className = 'pictures'
    const img = new Image()
    img.loading = 'lazy'
    img.decoding = 'async'
    img.alt = item.title
    img.src = '/api/sources/thumb?url=' + encodeURIComponent(item.thumbUrl)
    const badge = document.createElement('em')
    badge.className = 'badge pending'
    badge.textContent = 'Scoring…'
    media.append(img, badge)
    const info = document.createElement('span')
    info.className = 'info'
    const title = document.createElement('strong')
    title.textContent = item.title
    info.append(title)
    openButton.append(media, info)

    const meta = document.createElement('small')
    meta.className = 'meta'
    const link = document.createElement('a')
    link.href = item.sourceUrl
    link.target = '_blank'
    link.rel = 'noopener noreferrer'
    link.title = `${item.author} · open the source on ${item.bankLabel}`
    link.append(document.createTextNode(`${item.bankLabel} · ${item.license}`), icon(ExternalLink))
    meta.append(link)

    const tools = document.createElement('div')
    tools.className = 'tools'
    const saveButton = document.createElement('button')
    saveButton.type = 'button'
    saveButton.title = 'Save to library'
    saveButton.setAttribute('aria-label', `Save “${item.title}” to library`)
    saveButton.append(icon(BookmarkPlus))
    tools.append(saveButton)

    // A class search carries its reveal brief to AI Director.
    const brief = presets.find((preset) => preset.id === activePreset)?.brief
    const credit: PhotoCredit = {
      title: item.title,
      author: item.author,
      license: item.license,
      bankLabel: item.bankLabel,
      sourceUrl: item.sourceUrl,
      ...(brief ? { brief } : {}),
    }

    async function importItem(openAfter: boolean) {
      saveButton.disabled = true
      openButton.disabled = true
      status.textContent = `Importing “${item.title}”…`
      try {
        const file = await fetchRemoteFile(item.imageUrl, item.title, undefined, item.downloadPing)
        if (openAfter) {
          await actions.openImported(file, credit)
          status.textContent = `Opened “${item.title}” and saved it to your library.`
        } else {
          const ok = await actions.saveImported(file, credit)
          status.textContent = ok
            ? `Saved “${item.title}” to your library.`
            : 'Saved for this session only. Check browser storage.'
        }
        saveButton.replaceChildren(icon(Check))
        saveButton.title = 'In your library'
        card.classList.add('saved')
      } catch (error) {
        status.textContent = error instanceof Error ? error.message : 'Could not import this photo.'
        saveButton.disabled = false
      } finally {
        openButton.disabled = false
      }
    }

    saveButton.onclick = () => void importItem(false)
    openButton.onclick = () => void importItem(true)
    card.append(openButton, meta, tools)

    const entry: RankedEntry = { item, order, card, badge, saveButton }
    img.onload = () => {
      try {
        const fit = assessImage(img)
        entry.fit = fit
        badge.className = `badge fit-${fit.tier}`
        badge.textContent = `${fit.label} · ${fit.score}`
        badge.title = [fit.reasons.join(', '), fit.suggestion].filter(Boolean).join(' · ')
        if (rankToggle.checked) applyOrder()
      } catch {
        badge.remove()
      }
    }
    img.onerror = () => {
      badge.className = 'badge'
      badge.textContent = 'No preview'
    }
    return entry
  }

  async function runSearch(query: string, bank: ImageBank, nextPage: number) {
    const trimmed = query.trim()
    if (!trimmed) {
      status.textContent = 'Pick a suggestion or type a search.'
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
      nextPage === 1 ? 'Searching image banks…' : `Loading page ${nextPage}…`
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
          (rankToggle.checked ? ' · best for sand first' : '') +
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
    // A pasted link imports that image instead of searching for it.
    if (/^https?:\/\/\S+$/i.test(queryInput.value.trim())) void importLink(queryInput.value.trim())
    else void runSearch(queryInput.value, bankSelect.value as ImageBank, 1)
  }

  bankSelect.onchange = () => {
    if (queryInput.value.trim()) void runSearch(queryInput.value, bankSelect.value as ImageBank, 1)
  }

  rankToggle.onchange = () => {
    applyOrder()
    if (entries.length) {
      status.textContent =
        `${entries.length} ${entries.length === 1 ? 'result' : 'results'}` +
        (rankToggle.checked ? ' · best for sand first' : '')
    }
  }

  moreButton.onclick = () => {
    if (currentQuery) void runSearch(currentQuery, currentBank, page + 1)
  }

  async function importLink(raw: string) {
    searchButton.disabled = true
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
      queryInput.value = ''
      status.textContent = 'Imported from link and saved to your library.'
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : 'Paste a direct image link (PNG, JPEG or WebP).'
    } finally {
      searchButton.disabled = false
    }
  }

  renderPresetButtons()
}

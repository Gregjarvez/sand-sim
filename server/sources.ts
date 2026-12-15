import { lookup } from 'node:dns/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isIP } from 'node:net'
import { z } from 'zod'
import {
  stockBanks,
  type BankStatus,
  type ImageBank,
  type ImageStyle,
  type SourceItem,
} from '../src/lightbox/sourceTypes.ts'

const userAgent = 'SandStudio/0.1 (local backlit sand art studio)'
const maxResultsPerBank = 12
const maxThumbBytes = 2_500_000
const maxImageBytes = 12_000_000
const allowedMime = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif', 'image/gif'])

const searchSchema = z.object({
  query: z.string().trim().min(1).max(160),
  bank: z.enum(['all', 'pixabay', 'unsplash', 'nasa']).default('all'),
  page: z.number().int().min(1).max(20).default(1),
  style: z.enum(['photo', 'art']).default('photo'),
})

const unsplashPing = /^https:\/\/api\.unsplash\.com\/photos\/[A-Za-z0-9_-]+\/download(\?[^#\s]*)?$/

const fetchSchema = z.object({
  url: z.string().trim().url().max(2048),
  ping: z.string().regex(unsplashPing).max(512).optional(),
})

// Free keys from .env.local, which vite.config.ts copies into the environment.
export function stockKeys(env: NodeJS.ProcessEnv = process.env) {
  return {
    pixabay: env.PIXABAY_API_KEY?.trim() || '',
    unsplash: env.UNSPLASH_ACCESS_KEY?.trim() || '',
  }
}

export function bankStatus(env: NodeJS.ProcessEnv = process.env): BankStatus {
  const keys = stockKeys(env)
  return { pixabay: !!keys.pixabay, unsplash: !!keys.unsplash }
}

// Pixabay requires search results to be cached for 24 hours, and Unsplash's
// demo key allows 50 requests an hour, so both are served from memory.
const stockCache = new Map<string, { at: number; items: SourceItem[] }>()
const stockCacheMs = 24 * 3600_000

function tidyTags(tags: string) {
  const words = tags
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
    .slice(0, 3)
  const text = words.join(', ')
  return text ? text[0].toUpperCase() + text.slice(1) : ''
}

export function isPrivateIp(address: string): boolean {
  const lower = address.toLowerCase()
  if (lower.startsWith('::ffff:')) return isPrivateIp(lower.slice(7))
  const family = isIP(lower)
  if (family === 4) {
    const [a, b] = lower.split('.').map(Number)
    if (a === 0 || a === 10 || a === 127) return true
    if (a === 100 && b >= 64 && b <= 127) return true
    if (a === 169 && b === 254) return true
    if (a === 172 && b >= 16 && b <= 31) return true
    if (a === 192 && b === 168) return true
    if (a >= 224) return true
    return false
  }
  if (family === 6) {
    if (lower === '::' || lower === '::1') return true
    const head = parseInt(lower.split(':')[0] || '0', 16)
    if ((head & 0xfe00) === 0xfc00) return true // fc00::/7 unique local
    if ((head & 0xffc0) === 0xfe80) return true // fe80::/10 link local
    if ((head & 0xff00) === 0xff00) return true // multicast
    return false
  }
  return true
}

export function parsePublicImageUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw Error('Enter a valid image URL.')
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw Error('Only HTTP(S) image links are supported.')
  if (url.username || url.password) throw Error('Credentials in image URLs are not allowed.')
  const host = url.hostname.toLowerCase()
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  )
    throw Error('Local network URLs are not allowed.')
  if (isIP(host) && isPrivateIp(host)) throw Error('Private network addresses are not allowed.')
  return url
}

async function assertPublicHost(url: URL) {
  const host = url.hostname
  if (isIP(host)) {
    if (isPrivateIp(host)) throw Error('Private network addresses are not allowed.')
    return
  }
  const records = await lookup(host, { all: true })
  if (!records.length || records.some((r) => isPrivateIp(r.address)))
    throw Error('Host resolves to a private network address.')
}

// Pixabay returns a 1280 pixel large image and a 640 pixel web image. Both
// links last 24 hours, long enough to import from a search.
export function parsePixabay(payload: unknown, fallbackTitle = 'Pixabay photo'): SourceItem[] {
  const hits = (payload as { hits?: Record<string, unknown>[] })?.hits
  if (!Array.isArray(hits)) return []
  const items: SourceItem[] = []
  for (const hit of hits) {
    const imageUrl = typeof hit.largeImageURL === 'string' ? hit.largeImageURL : ''
    const thumbUrl = typeof hit.webformatURL === 'string' ? hit.webformatURL : imageUrl
    if (!imageUrl || hit.id == null) continue
    const width = Number(hit.imageWidth) || 0
    const height = Number(hit.imageHeight) || 0
    items.push({
      id: 'px:' + String(hit.id),
      title: tidyTags(typeof hit.tags === 'string' ? hit.tags : '') || fallbackTitle,
      author: ((typeof hit.user === 'string' && hit.user.trim()) || 'Pixabay contributor').slice(0, 80),
      license: 'Pixabay License',
      bank: 'pixabay',
      bankLabel: 'Pixabay',
      sourceUrl: typeof hit.pageURL === 'string' ? hit.pageURL : imageUrl,
      thumbUrl,
      imageUrl,
      width,
      height,
    })
  }
  return items
}

const utm = 'utm_source=sand_studio&utm_medium=referral'

// Unsplash serves any size from its raw link. Unsplash+ photos are paid, so
// they are skipped.
export function parseUnsplash(payload: unknown): SourceItem[] {
  const rows = (payload as { results?: Record<string, unknown>[] })?.results
  if (!Array.isArray(rows)) return []
  const items: SourceItem[] = []
  for (const row of rows) {
    if (row.premium === true || row.plus === true) continue
    const urls = (row.urls ?? {}) as Record<string, string | undefined>
    const links = (row.links ?? {}) as Record<string, string | undefined>
    const user = (row.user ?? {}) as { name?: string; links?: { html?: string } }
    const raw = urls.raw
    const id = typeof row.id === 'string' ? row.id : ''
    if (!raw || !id) continue
    const sized = (w: number) => raw + (raw.includes('?') ? '&' : '?') + `w=${w}&fm=jpg&q=85&fit=max`
    // The alt text is a plain description. The photographer's own caption can
    // hold social handles, so it is only a fallback.
    const text = [row.alt_description, row.description]
      .map((value) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''))
      .find(Boolean)
    const title = text ? text[0].toUpperCase() + text.slice(1, 90) : 'Unsplash photo'
    const width = Number(row.width) || 0
    const height = Number(row.height) || 0
    items.push({
      id: 'us:' + id,
      title,
      author: (user.name?.trim() || 'Unsplash photographer').slice(0, 80),
      license: 'Unsplash License',
      bank: 'unsplash',
      bankLabel: 'Unsplash',
      sourceUrl: (links.html ?? 'https://unsplash.com/photos/' + id) + '?' + utm,
      ...(links.download_location && unsplashPing.test(links.download_location)
        ? { downloadPing: links.download_location }
        : {}),
      thumbUrl: urls.small ?? sized(480),
      imageUrl: sized(1600),
      width,
      height,
    })
  }
  return items
}

type NasaLink = { href?: string; rel?: string; width?: number; height?: number }

// NASA's own media is public domain. Prefer the 1920 or 1280 pixel JPEG over
// originals, which can be large TIFFs.
export function parseNasa(payload: unknown): SourceItem[] {
  const rows = (payload as { collection?: { items?: Record<string, unknown>[] } })?.collection?.items
  if (!Array.isArray(rows)) return []
  const items: SourceItem[] = []
  for (const row of rows) {
    const data = (row.data as Record<string, unknown>[] | undefined)?.[0]
    const links = ((row.links as NasaLink[] | undefined) ?? []).filter(
      (link) => typeof link.href === 'string' && /\.jpe?g$/i.test(link.href),
    )
    const pick = (size: string) => links.find((link) => link.href!.includes('~' + size + '.'))
    const image = pick('large') ?? pick('medium') ?? pick('orig')
    const thumb = pick('small') ?? pick('thumb') ?? image
    const id = typeof data?.nasa_id === 'string' ? data.nasa_id : ''
    if (!image || !thumb || !id) continue
    const width = Number(image.width) || 0
    const height = Number(image.height) || 0
    if (width && height && Math.max(width, height) < 400) continue
    const credit = [data?.photographer, data?.secondary_creator, data?.center].find(
      (value): value is string => typeof value === 'string' && !!value.trim(),
    )
    items.push({
      id: 'nasa:' + id,
      title: (typeof data?.title === 'string' && data.title.trim()) || 'NASA image',
      author: (credit ? (credit.startsWith('NASA') ? credit : 'NASA · ' + credit) : 'NASA').slice(0, 80),
      license: 'Public Domain (NASA)',
      bank: 'nasa',
      bankLabel: 'NASA',
      sourceUrl: 'https://images.nasa.gov/details/' + encodeURIComponent(id),
      thumbUrl: thumb.href!,
      imageUrl: image.href!,
      width,
      height,
    })
  }
  return items
}

// Alternate lists, such as two banks or Pixabay's vectors and illustrations,
// and drop repeats. Pixabay files the same picture under both types with a
// fresh link each time, so its id counts too.
function interleave(lists: SourceItem[][]) {
  const seen = new Set<string>()
  const items: SourceItem[] = []
  const maxLen = Math.max(0, ...lists.map((l) => l.length))
  for (let i = 0; i < maxLen; i++) {
    for (const list of lists) {
      const item = list[i]
      if (!item || seen.has(item.id) || seen.has(item.imageUrl)) continue
      seen.add(item.id)
      seen.add(item.imageUrl)
      items.push(item)
    }
  }
  return items
}

async function searchPixabay(
  key: string,
  query: string,
  page: number,
  limit: number,
  style: ImageStyle,
  headers: Record<string, string>,
  signal: AbortSignal,
) {
  // The tray is landscape, so horizontal photos fill it without cropping.
  // Drawings sit on a plain ground that extends cleanly into the margins, so
  // any orientation works and many line drawings are upright. Vectors come
  // first: their clean outlines and silhouettes read best. Illustrations add
  // colouring pages, cartoons and ink drawings.
  const types = style === 'art' ? ['vector', 'illustration'] : ['photo']
  // The two types overlap a lot, so each asks for a full page.
  const per = Math.max(3, limit)
  const lists = await Promise.all(
    types.map(async (type) => {
      const params = new URLSearchParams({
        key,
        q: query.slice(0, 100),
        image_type: type,
        orientation: style === 'art' ? 'all' : 'horizontal',
        safesearch: 'true',
        min_width: '1000',
        page: String(page),
        per_page: String(per),
      })
      const res = await fetch(`https://pixabay.com/api/?${params}`, { headers, signal })
      if (!res.ok) throw Error(`Pixabay returned ${res.status}`)
      return parsePixabay(await res.json(), style === 'art' ? 'Pixabay drawing' : 'Pixabay photo')
    }),
  )
  return interleave(lists).slice(0, limit)
}

async function searchBank(
  bank: Exclude<ImageBank, 'all'>,
  query: string,
  page: number,
  limit: number,
  signal: AbortSignal,
  style: ImageStyle = 'photo',
): Promise<SourceItem[]> {
  const headers = { 'User-Agent': userAgent, Accept: 'application/json' }
  if (bank === 'pixabay' || bank === 'unsplash') {
    const key = stockKeys()[bank]
    if (!key) throw Error(`Add a ${bank === 'pixabay' ? 'Pixabay' : 'Unsplash'} key to .env.local`)
    const cacheKey = [bank, style, query.toLowerCase(), page, limit].join('|')
    const cached = stockCache.get(cacheKey)
    if (cached && Date.now() - cached.at < stockCacheMs) return cached.items
    let items: SourceItem[]
    if (bank === 'pixabay') {
      items = await searchPixabay(key, query, page, limit, style, headers, signal)
    } else {
      const params = new URLSearchParams({
        query,
        page: String(page),
        per_page: String(limit),
        orientation: 'landscape',
        content_filter: 'high',
      })
      const res = await fetch(`https://api.unsplash.com/search/photos?${params}`, {
        headers: { ...headers, Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' },
        signal,
      })
      if (!res.ok) throw Error(`Unsplash returned ${res.status}`)
      items = parseUnsplash(await res.json())
    }
    if (stockCache.size > 500) stockCache.clear()
    stockCache.set(cacheKey, { at: Date.now(), items })
    return items
  }
  const params = new URLSearchParams({
    q: query,
    media_type: 'image',
    page: String(page),
    page_size: String(limit),
  })
  const res = await fetch(`https://images-api.nasa.gov/search?${params}`, { headers, signal })
  if (!res.ok) throw Error(`NASA returned ${res.status}`)
  return parseNasa(await res.json())
}

export async function searchSources(
  query: string,
  bank: ImageBank,
  page: number,
  signal: AbortSignal,
  style: ImageStyle = 'photo',
): Promise<{ items: SourceItem[]; warnings: string[] }> {
  // Drawings come from Pixabay alone: Unsplash's free API has no illustration
  // filter and NASA holds photographs.
  if (style === 'art') {
    if (!bankStatus().pixabay)
      return { items: [], warnings: ['Drawings come from Pixabay. Add a Pixabay key to .env.local and restart the dev server'] }
    bank = 'pixabay'
  }
  // All searches every keyed stock bank. NASA joins only when chosen, so space
  // photos stay out of other searches.
  const keyed = stockBanks.filter((b) => bankStatus()[b])
  if (bank === 'all' && !keyed.length)
    return { items: [], warnings: ['Add a Pixabay or Unsplash key to .env.local and restart the dev server'] }
  const banks: Exclude<ImageBank, 'all'>[] = bank === 'all' ? keyed : [bank]
  const limit = bank === 'all' ? 10 : maxResultsPerBank
  const settled = await Promise.allSettled(
    banks.map((b) => searchBank(b, query, page, limit, AbortSignal.any([signal, AbortSignal.timeout(10000)]), style)),
  )
  const lists: SourceItem[][] = []
  const warnings: string[] = []
  settled.forEach((result, i) => {
    if (result.status === 'fulfilled') lists.push(result.value)
    else warnings.push(result.reason instanceof Error ? result.reason.message : `${banks[i]} unavailable`)
  })
  // Interleave results across banks and deduplicate by URL.
  return { items: interleave(lists), warnings }
}

async function downloadPublicImage(rawUrl: string, maxBytes: number, signal: AbortSignal) {
  let current = parsePublicImageUrl(rawUrl)
  const combined = AbortSignal.any([signal, AbortSignal.timeout(12000)])
  for (let hop = 0; hop < 4; hop++) {
    await assertPublicHost(current)
    const response = await fetch(current, {
      redirect: 'manual',
      headers: { 'User-Agent': userAgent, Accept: 'image/avif,image/webp,image/png,image/jpeg,*/*;q=0.5' },
      signal: combined,
    })
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location')
      if (!location) throw Error('Redirect missing location.')
      current = parsePublicImageUrl(new URL(location, current).toString())
      continue
    }
    if (!response.ok) throw Error(`Source returned ${response.status}.`)
    const contentType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
    if (!allowedMime.has(contentType)) throw Error('Link did not return a PNG, JPEG, or WebP image.')
    const declared = Number(response.headers.get('content-length'))
    if (declared && declared > maxBytes) throw Error('Image file is too large.')
    const reader = response.body?.getReader()
    if (!reader) throw Error('Empty image response.')
    const chunks: Uint8Array[] = []
    let total = 0
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel()
        throw Error('Image file is too large.')
      }
      chunks.push(value)
    }
    const buffer = Buffer.concat(chunks, total)
    return { buffer, contentType }
  }
  throw Error('Too many redirects.')
}

export function isLoopbackRequest(req: IncomingMessage) {
  const { host } = req.headers
  return (
    ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress ?? '') &&
    ['localhost', '127.0.0.1', '[::1]'].some((name) => host === name + ':' + req.socket.localPort)
  )
}

export async function sources(req: IncomingMessage, res: ServerResponse) {
  function send(status: number, data: unknown) {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    res.end(JSON.stringify(data))
  }
  if (!isLoopbackRequest(req)) return send(403, { error: 'Use Photo finder on localhost.' })
  const url = new URL(req.url ?? '/', 'http://' + req.headers.host)
  const controller = new AbortController()
  res.on('close', () => controller.abort())

  const site = req.headers['sec-fetch-site']
  const referer = req.headers.referer
  const sameOrigin =
    site === 'same-origin' || (typeof referer === 'string' && referer.startsWith('http://' + req.headers.host + '/'))

  // Which stock banks have a key. Never the keys themselves.
  if (req.method === 'GET' && url.pathname === '/banks') {
    if (!sameOrigin) return send(403, { error: 'Same-origin requests only.' })
    return send(200, bankStatus())
  }

  // Same-origin thumbnail proxy so the browser can score thumbnails cleanly on canvas.
  if (req.method === 'GET' && url.pathname === '/thumb') {
    if (!sameOrigin) return send(403, { error: 'Same-origin thumbnail requests only.' })
    const target = url.searchParams.get('url') ?? ''
    try {
      const { buffer, contentType } = await downloadPublicImage(target, maxThumbBytes, controller.signal)
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(buffer)
    } catch (error) {
      if (!res.destroyed) send(502, { error: error instanceof Error ? error.message : 'Thumbnail unavailable.' })
    }
    return
  }

  const { host, origin } = req.headers
  if (
    req.method !== 'POST' ||
    origin !== 'http://' + host ||
    req.headers['x-sand-studio'] !== 'sources' ||
    req.headers['content-type'] !== 'application/json'
  )
    return send(403, { error: 'Use Photo finder on localhost.' })

  let raw = ''
  try {
    req.setEncoding('utf8')
    for await (const chunk of req) {
      raw += chunk
      if (raw.length > 16_000) return send(413, { error: 'Request too large.' })
    }
  } catch {
    return send(400, { error: 'Could not read request.' })
  }

  if (url.pathname === '/search') {
    let parsed: z.infer<typeof searchSchema>
    try {
      parsed = searchSchema.parse(JSON.parse(raw))
    } catch {
      return send(400, { error: 'Enter a search term.' })
    }
    try {
      send(200, await searchSources(parsed.query, parsed.bank, parsed.page, controller.signal, parsed.style))
    } catch {
      if (!res.destroyed) send(502, { error: 'Could not reach the free image banks. Check your connection.' })
    }
    return
  }

  if (url.pathname === '/fetch') {
    let parsed: z.infer<typeof fetchSchema>
    try {
      parsed = fetchSchema.parse(JSON.parse(raw))
    } catch {
      return send(400, { error: 'Paste a direct HTTP(S) image link.' })
    }
    try {
      const { buffer, contentType } = await downloadPublicImage(parsed.url, maxImageBytes, controller.signal)
      const key = stockKeys().unsplash
      // Unsplash counts downloads for its photographers. A failed ping never blocks the import.
      if (parsed.ping && key)
        void fetch(parsed.ping, {
          headers: { 'User-Agent': userAgent, Authorization: 'Client-ID ' + key, 'Accept-Version': 'v1' },
          signal: AbortSignal.timeout(8000),
        }).catch(() => {})
      res.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      res.end(buffer)
    } catch (error) {
      if (!res.destroyed) send(502, { error: error instanceof Error ? error.message : 'Could not fetch this image.' })
    }
    return
  }

  send(404, { error: 'Unknown source endpoint.' })
}

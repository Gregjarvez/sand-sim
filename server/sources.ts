import { lookup } from 'node:dns/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { isIP } from 'node:net'
import { z } from 'zod'
import type { ImageBank, SourceItem } from '../src/lightbox/sourceTypes.ts'

const userAgent = 'SandStudio/0.1 (local backlit sand art studio)'
const maxResultsPerBank = 12
const maxThumbBytes = 2_500_000
const maxImageBytes = 12_000_000
const allowedMime = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif', 'image/gif'])

const searchSchema = z.object({
  query: z.string().trim().min(1).max(160),
  bank: z.enum(['all', 'openverse', 'wikimedia', 'cleveland', 'nasa']).default('all'),
  page: z.number().int().min(1).max(20).default(1),
})

const fetchSchema = z.object({
  url: z.string().trim().url().max(2048),
})

const stripHtml = (text: string) =>
  text
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

function cleanFilenameTitle(name: string) {
  return name
    .replace(/^File:/i, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_]+/g, ' ')
    .trim()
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

function formatOpenverseLicense(license?: string, version?: string) {
  if (!license) return 'Open license'
  const upper = license.toUpperCase()
  if (upper === 'CC0') return 'CC0'
  if (upper === 'PDM') return 'Public Domain'
  return `CC ${upper}${version ? ' ' + version : ''}`
}

export function parseOpenverse(payload: unknown): SourceItem[] {
  const results = (payload as { results?: Record<string, unknown>[] })?.results
  if (!Array.isArray(results)) return []
  const items: SourceItem[] = []
  for (const row of results) {
    const url = typeof row.url === 'string' ? row.url : ''
    const thumb = typeof row.thumbnail === 'string' ? row.thumbnail : url
    if (!url || /\.svg(\?|$)/i.test(url)) continue
    const width = Number(row.width) || 0
    const height = Number(row.height) || 0
    if (width && height && Math.max(width, height) < 400) continue
    items.push({
      id: 'ov:' + String(row.id ?? url),
      title: (typeof row.title === 'string' && row.title.trim()) || 'Untitled photo',
      author: (typeof row.creator === 'string' && row.creator.trim()) || 'Unknown artist',
      license: formatOpenverseLicense(
        typeof row.license === 'string' ? row.license : undefined,
        typeof row.license_version === 'string' ? row.license_version : undefined,
      ),
      bank: 'openverse',
      bankLabel: 'Openverse',
      sourceUrl: typeof row.foreign_landing_url === 'string' ? row.foreign_landing_url : url,
      thumbUrl: thumb,
      imageUrl: url,
      width,
      height,
    })
  }
  return items
}

export function parseWikimedia(payload: unknown): SourceItem[] {
  const pages = (payload as { query?: { pages?: Record<string, Record<string, unknown>> } })?.query?.pages
  if (!pages || typeof pages !== 'object') return []
  const items: SourceItem[] = []
  const sorted = Object.values(pages).sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0))
  for (const page of sorted) {
    const infoList = page.imageinfo as Record<string, unknown>[] | undefined
    const info = infoList?.[0]
    if (!info) continue
    const mime = typeof info.mime === 'string' ? info.mime.toLowerCase() : ''
    if (mime && !allowedMime.has(mime)) continue
    const width = Number(info.width) || 0
    const height = Number(info.height) || 0
    if (width && height && Math.max(width, height) < 400) continue
    const thumbUrl = typeof info.thumburl === 'string' ? info.thumburl : ''
    const responsive = info.responsiveUrls as Record<string, string> | undefined
    const rawUrl = typeof info.url === 'string' ? info.url : ''
    const size = Number(info.size) || 0
    // Prefer Wikimedia's 2x thumbnail (1280px) over huge 20MB originals for fast local import.
    const imageUrl = (size > 4_000_000 && responsive?.['2']) || responsive?.['2'] || rawUrl || thumbUrl
    if (!thumbUrl || !imageUrl) continue
    const meta = (info.extmetadata ?? {}) as Record<string, { value?: string }>
    const artist = stripHtml(meta.Artist?.value ?? '') || 'Wikimedia contributor'
    const license = stripHtml(meta.LicenseShortName?.value ?? '') || 'Wikimedia'
    const title = cleanFilenameTitle(typeof page.title === 'string' ? page.title : 'Wikimedia image')
    items.push({
      id: 'wm:' + String(page.pageid ?? imageUrl),
      title,
      author: artist.slice(0, 80),
      license,
      bank: 'wikimedia',
      bankLabel: 'Wikimedia',
      sourceUrl: typeof info.descriptionurl === 'string' ? info.descriptionurl : rawUrl,
      thumbUrl,
      imageUrl,
      width,
      height,
    })
  }
  return items
}

export function parseCleveland(payload: unknown): SourceItem[] {
  const rows = (payload as { data?: Record<string, unknown>[] })?.data
  if (!Array.isArray(rows)) return []
  const items: SourceItem[] = []
  for (const row of rows) {
    const images = row.images as { web?: { url?: string; width?: string | number; height?: string | number } } | undefined
    const web = images?.web
    const url = web?.url
    if (!url) continue
    const width = Number(web?.width) || 0
    const height = Number(web?.height) || 0
    const creators = row.creators as { description?: string }[] | undefined
    const author = creators?.[0]?.description?.trim() || 'Cleveland Museum of Art'
    items.push({
      id: 'cma:' + String(row.id ?? url),
      title: (typeof row.title === 'string' && row.title.trim()) || 'Untitled artwork',
      author: author.slice(0, 80),
      license: 'CC0 Public Domain',
      bank: 'cleveland',
      bankLabel: 'Cleveland CC0',
      sourceUrl: typeof row.url === 'string' ? row.url : url,
      thumbUrl: url,
      imageUrl: url,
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

async function searchBank(
  bank: Exclude<ImageBank, 'all'>,
  query: string,
  page: number,
  limit: number,
  signal: AbortSignal,
): Promise<SourceItem[]> {
  const headers = { 'User-Agent': userAgent, Accept: 'application/json' }
  if (bank === 'openverse') {
    const params = new URLSearchParams({
      q: query,
      page: String(page),
      page_size: String(limit),
      aspect_ratio: 'wide',
      mature: 'false',
    })
    const res = await fetch(`https://api.openverse.org/v1/images/?${params}`, { headers, signal })
    if (!res.ok) throw Error(`Openverse returned ${res.status}`)
    return parseOpenverse(await res.json())
  }
  if (bank === 'wikimedia') {
    const offset = (page - 1) * limit
    const params = new URLSearchParams({
      action: 'query',
      format: 'json',
      generator: 'search',
      gsrnamespace: '6',
      gsrlimit: String(limit),
      gsroffset: String(offset),
      gsrsearch: `${query} filetype:bitmap`,
      prop: 'imageinfo',
      iiprop: 'url|size|mime|extmetadata',
      iiurlwidth: '640',
    })
    const res = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`, { headers, signal })
    if (!res.ok) throw Error(`Wikimedia returned ${res.status}`)
    return parseWikimedia(await res.json())
  }
  if (bank === 'nasa') {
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
  const skip = (page - 1) * limit
  const params = new URLSearchParams({
    q: query,
    has_image: '1',
    cc0: '1',
    limit: String(limit),
    skip: String(skip),
  })
  const res = await fetch(`https://openaccess-api.clevelandart.org/api/artworks/?${params}`, { headers, signal })
  if (!res.ok) throw Error(`Cleveland Museum returned ${res.status}`)
  return parseCleveland(await res.json())
}

export async function searchSources(
  query: string,
  bank: ImageBank,
  page: number,
  signal: AbortSignal,
): Promise<{ items: SourceItem[]; warnings: string[] }> {
  // NASA joins only when chosen, so space photos stay out of other searches.
  const banks: Exclude<ImageBank, 'all'>[] =
    bank === 'all' ? ['openverse', 'wikimedia', 'cleveland'] : [bank]
  const limit = bank === 'all' ? 6 : maxResultsPerBank
  const settled = await Promise.allSettled(
    banks.map((b) => searchBank(b, query, page, limit, AbortSignal.any([signal, AbortSignal.timeout(10000)]))),
  )
  const lists: SourceItem[][] = []
  const warnings: string[] = []
  settled.forEach((result, i) => {
    if (result.status === 'fulfilled') lists.push(result.value)
    else warnings.push(`${banks[i]} unavailable`)
  })
  // Interleave results across banks and deduplicate by URL.
  const seen = new Set<string>()
  const items: SourceItem[] = []
  const maxLen = Math.max(0, ...lists.map((l) => l.length))
  for (let i = 0; i < maxLen; i++) {
    for (const list of lists) {
      const item = list[i]
      if (!item || seen.has(item.imageUrl)) continue
      seen.add(item.imageUrl)
      items.push(item)
    }
  }
  return { items, warnings }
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

  // Same-origin thumbnail proxy so the browser can score thumbnails cleanly on canvas.
  if (req.method === 'GET' && url.pathname === '/thumb') {
    const site = req.headers['sec-fetch-site']
    const referer = req.headers.referer
    const sameOrigin = site === 'same-origin' || (typeof referer === 'string' && referer.startsWith('http://' + req.headers.host + '/'))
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
      send(200, await searchSources(parsed.query, parsed.bank, parsed.page, controller.signal))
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

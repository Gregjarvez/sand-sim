import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import {
  bankStatus,
  isPrivateIp,
  searchSources,
  parseNasa,
  parsePixabay,
  parsePublicImageUrl,
  parseUnsplash,
  sources,
} from '../server/sources.ts'
import { drawingPresets, presetsFor, seasonalPreset, sourcePresets } from '../src/lightbox/sourceTypes.ts'

test('private IPs and unsafe URLs are blocked by SSRF guards', () => {
  for (const ip of ['127.0.0.1', '10.0.0.1', '172.16.4.2', '192.168.1.5', '169.254.169.254', '::1', '::ffff:127.0.0.1', 'fc00::1', 'fe80::1'])
    assert.equal(isPrivateIp(ip), true, `expected ${ip} to be private`)
  assert.equal(isPrivateIp('93.184.216.34'), false)

  for (const bad of [
    'http://localhost:5180/a.png',
    'http://127.0.0.1/a.png',
    'http://169.254.169.254/latest/meta-data/',
    'http://user:pass@example.com/a.jpg',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'https://printer.local/image.jpg',
  ])
    assert.throws(() => parsePublicImageUrl(bad), `expected ${bad} to be rejected`)

  const ok = parsePublicImageUrl('https://live.staticflickr.com/3833/photo.jpg')
  assert.equal(ok.hostname, 'live.staticflickr.com')
})

test('source presets are well-formed and unique, each with a reveal brief', () => {
  for (const style of ['photo', 'art']) {
    const presets = presetsFor(new Date(2026, 11, 14), style)
    const ids = new Set(presets.map((p) => p.id))
    assert.equal(ids.size, presets.length)
    for (const preset of presets) {
      assert.ok(preset.query.trim().length > 0)
      assert.ok(preset.brief.trim().length > 20)
      assert.ok(['all', 'nasa', 'pixabay'].includes(preset.bank))
      assert.ok(preset.query.split(' ').length <= 4, `${preset.id} query should be short for Pixabay tags`)
    }
    assert.equal(presets[0].id, 'season')
  }
  assert.ok(sourcePresets.length >= 5)
  assert.ok(drawingPresets.length >= 4)
  // Drawings search Pixabay, the only bank with an illustration filter.
  for (const preset of drawingPresets) {
    assert.equal(preset.style, 'art')
    assert.equal(preset.bank, 'pixabay')
  }
  const all = [...sourcePresets, ...drawingPresets]
  assert.equal(new Set(all.map((p) => p.id)).size, all.length)
  // A small moon on black turns into a film of one dot.
  const space = sourcePresets.find((p) => p.id === 'space')
  assert.equal(space?.bank, 'nasa')
  assert.doesNotMatch(space.query, /moon/)
  // Low-key portraits came out nearly blank in test conversions.
  assert.doesNotMatch(sourcePresets.find((p) => p.id === 'portraits').query, /low key/)
})

test('seasonal preset looks two weeks ahead and covers every month', () => {
  assert.equal(seasonalPreset(new Date(2026, 11, 14)).label, 'Snowy cabins')
  assert.equal(seasonalPreset(new Date(2027, 0, 25)).label, 'Valentine’s')
  const halloween = seasonalPreset(new Date(2026, 9, 1))
  assert.equal(halloween.label, 'Halloween')
  // Halloween is searched as drawings, since night photos come out too dark.
  assert.equal(halloween.style, 'art')
  assert.equal(halloween.bank, 'pixabay')
  assert.equal(seasonalPreset(new Date(2026, 3, 1)).style, 'photo')
  for (let month = 0; month < 12; month++) assert.ok(seasonalPreset(new Date(2026, month, 1)).query)
})

test('NASA parser prefers large JPEGs and skips TIFF-only items', () => {
  const asset = (id, size, ext = 'jpg') => ({
    href: `https://images-assets.nasa.gov/image/${id}/${id}~${size}.${ext}`,
    rel: size === 'orig' ? 'canonical' : 'alternate',
    render: 'image',
    width: { orig: 4000, large: 1920, medium: 1280, small: 640, thumb: 640 }[size],
    height: { orig: 3000, large: 1440, medium: 960, small: 480, thumb: 480 }[size],
  })
  const items = parseNasa({
    collection: {
      items: [
        {
          data: [{ nasa_id: 'art002', title: 'Lunar Sunrise from Orion', photographer: 'SAW 3' }],
          links: ['large', 'medium', 'small', 'thumb', 'orig'].map((s) => asset('art002', s)),
        },
        {
          data: [{ nasa_id: 'NHQ1', title: 'Lunar Transit', photographer: 'NASA/Bill Ingalls' }],
          links: [asset('NHQ1', 'orig', 'tif')],
        },
      ],
    },
  })
  assert.equal(items.length, 1)
  assert.equal(items[0].imageUrl, 'https://images-assets.nasa.gov/image/art002/art002~large.jpg')
  assert.equal(items[0].thumbUrl, 'https://images-assets.nasa.gov/image/art002/art002~small.jpg')
  assert.equal(items[0].license, 'Public Domain (NASA)')
  assert.equal(items[0].author, 'NASA · SAW 3')
  assert.equal(items[0].sourceUrl, 'https://images.nasa.gov/details/art002')
})

test('sources middleware rejects non-loopback or cross-origin requests', async () => {
  const req = Object.assign(new EventEmitter(), {
    method: 'POST',
    url: '/search',
    headers: { host: '127.0.0.1:5180', origin: 'https://evil.example', 'content-type': 'application/json' },
    socket: { remoteAddress: '127.0.0.1', localPort: 5180 },
  })
  let status = 0
  let body = ''
  const res = Object.assign(new EventEmitter(), {
    destroyed: false,
    writeHead(code) { status = code },
    end(chunk = '') { body = String(chunk) },
  })
  await sources(req, res)
  assert.equal(status, 403)
  assert.match(body, /localhost/)
})

test('Pixabay parser credits the photographer and titles photos from tags', () => {
  const items = parsePixabay({
    hits: [
      {
        id: 195893,
        pageURL: 'https://pixabay.com/photos/dog-195893/',
        tags: 'dog, puppy, pet, animal',
        webformatURL: 'https://pixabay.com/get/a_640.jpg',
        largeImageURL: 'https://pixabay.com/get/a_1280.jpg',
        imageWidth: 4000,
        imageHeight: 2667,
        user: 'Kerstin',
      },
      { id: 2, tags: 'broken' },
    ],
  })
  assert.equal(items.length, 1)
  assert.equal(items[0].title, 'Dog, puppy, pet')
  assert.equal(items[0].imageUrl, 'https://pixabay.com/get/a_1280.jpg')
  assert.equal(items[0].author, 'Kerstin')
  assert.equal(items[0].license, 'Pixabay License')
})

test('Unsplash parser sizes raw links, keeps the download ping and skips Unsplash+', () => {
  const items = parseUnsplash({
    results: [
      {
        id: 'Ab_12',
        width: 6000,
        height: 4000,
        alt_description: 'brown dog on black background',
        urls: { raw: 'https://images.unsplash.com/photo-1?ixid=x', small: 'https://images.unsplash.com/photo-1?w=400' },
        links: {
          html: 'https://unsplash.com/photos/Ab_12',
          download_location: 'https://api.unsplash.com/photos/Ab_12/download?ixid=x',
        },
        user: { name: 'Ana Lee' },
      },
      { id: 'paid', premium: true, urls: { raw: 'https://plus.unsplash.com/p' }, links: {} },
    ],
  })
  assert.equal(items.length, 1)
  assert.equal(items[0].title, 'Brown dog on black background')
  assert.equal(items[0].imageUrl, 'https://images.unsplash.com/photo-1?ixid=x&w=1600&fm=jpg&q=85&fit=max')
  assert.equal(items[0].downloadPing, 'https://api.unsplash.com/photos/Ab_12/download?ixid=x')
  assert.match(items[0].sourceUrl, /utm_source=sand_studio/)
  assert.equal(items[0].author, 'Ana Lee')
})

test('bank status reports which keys exist without exposing them', () => {
  assert.deepEqual(bankStatus({}), { pixabay: false, unsplash: false })
  assert.deepEqual(bankStatus({ PIXABAY_API_KEY: ' abc ', UNSPLASH_ACCESS_KEY: '  ' }), { pixabay: true, unsplash: false })
})

test('searching every bank without a key asks for one instead of calling out', async () => {
  const saved = { p: process.env.PIXABAY_API_KEY, u: process.env.UNSPLASH_ACCESS_KEY }
  delete process.env.PIXABAY_API_KEY
  delete process.env.UNSPLASH_ACCESS_KEY
  try {
    const result = await searchSources('dog portrait', 'all', 1, new AbortController().signal)
    assert.equal(result.items.length, 0)
    assert.match(result.warnings[0], /\.env\.local/)
  } finally {
    if (saved.p !== undefined) process.env.PIXABAY_API_KEY = saved.p
    if (saved.u !== undefined) process.env.UNSPLASH_ACCESS_KEY = saved.u
  }
})

test('a drawing search asks Pixabay for vectors and illustrations in any orientation', async () => {
  const saved = { p: process.env.PIXABAY_API_KEY, u: process.env.UNSPLASH_ACCESS_KEY, fetch: globalThis.fetch }
  process.env.PIXABAY_API_KEY = 'test-key'
  process.env.UNSPLASH_ACCESS_KEY = 'test-key'
  const calls = []
  globalThis.fetch = async (url) => {
    const u = new URL(String(url))
    calls.push(u)
    const type = u.searchParams.get('image_type')
    const hit = (id) => ({
      id: type + id,
      pageURL: 'https://pixabay.com/' + type + id,
      tags: type + ', drawing',
      webformatURL: `https://pixabay.com/get/${type}${id}_640.png`,
      largeImageURL: `https://pixabay.com/get/${type}${id}_1280.png`,
      imageWidth: 2000,
      imageHeight: 2000,
      user: 'Artist',
    })
    // Pixabay lists picture 7 under both types, with a different link each time.
    const shared = { ...hit(7), id: 7, largeImageURL: `https://pixabay.com/get/7_${type}_1280.png` }
    return new Response(JSON.stringify({ hits: [hit(1), hit(2), shared] }), { headers: { 'Content-Type': 'application/json' } })
  }
  try {
    // Drawings come from Pixabay even when every bank is chosen.
    const result = await searchSources('cat line art', 'all', 1, new AbortController().signal, 'art')
    assert.deepEqual(calls.map((u) => u.hostname), ['pixabay.com', 'pixabay.com'])
    assert.deepEqual(calls.map((u) => u.searchParams.get('image_type')).sort(), ['illustration', 'vector'])
    for (const u of calls) assert.equal(u.searchParams.get('orientation'), 'all')
    // Vectors and illustrations alternate, vectors first, without repeats.
    assert.deepEqual(result.items.map((item) => item.id), ['px:vector1', 'px:illustration1', 'px:vector2', 'px:illustration2', 'px:7'])

    // Photos keep the horizontal photo search.
    calls.length = 0
    await searchSources('cat line art', 'pixabay', 1, new AbortController().signal, 'photo')
    assert.equal(calls.length, 1)
    assert.equal(calls[0].searchParams.get('image_type'), 'photo')
    assert.equal(calls[0].searchParams.get('orientation'), 'horizontal')

    // Without a Pixabay key, drawings explain where they come from.
    delete process.env.PIXABAY_API_KEY
    calls.length = 0
    const keyless = await searchSources('cat', 'all', 1, new AbortController().signal, 'art')
    assert.equal(calls.length, 0)
    assert.match(keyless.warnings[0], /Drawings come from Pixabay/)
  } finally {
    globalThis.fetch = saved.fetch
    if (saved.p !== undefined) process.env.PIXABAY_API_KEY = saved.p
    else delete process.env.PIXABAY_API_KEY
    if (saved.u !== undefined) process.env.UNSPLASH_ACCESS_KEY = saved.u
    else delete process.env.UNSPLASH_ACCESS_KEY
  }
})

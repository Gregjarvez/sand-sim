import assert from 'node:assert/strict'
import test from 'node:test'
import { EventEmitter } from 'node:events'
import {
  isPrivateIp,
  parseCleveland,
  parseOpenverse,
  parsePublicImageUrl,
  parseWikimedia,
  sources,
} from '../server/sources.ts'
import { sourcePresets } from '../src/lightbox/sourceTypes.ts'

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

test('Openverse parser filters SVGs and small images and formats licenses', () => {
  const items = parseOpenverse({
    results: [
      {
        id: '1',
        title: 'Sunset Ridge',
        creator: 'Jane Doe',
        license: 'by-sa',
        license_version: '2.0',
        url: 'https://example.org/ridge.jpg',
        thumbnail: 'https://api.openverse.org/v1/images/1/thumb/',
        foreign_landing_url: 'https://example.org/p/1',
        width: 1200,
        height: 800,
      },
      { id: '2', title: 'Vector', url: 'https://example.org/icon.svg', width: 1200, height: 800 },
      { id: '3', title: 'Tiny', url: 'https://example.org/tiny.jpg', width: 200, height: 150 },
    ],
  })
  assert.equal(items.length, 1)
  assert.equal(items[0].license, 'CC BY-SA 2.0')
  assert.equal(items[0].bank, 'openverse')
})

test('Wikimedia parser strips HTML metadata and prefers responsive thumbnails over huge originals', () => {
  const items = parseWikimedia({
    query: {
      pages: {
        10: {
          pageid: 10,
          index: 1,
          title: 'File:Mountain_silhouette_dawn.jpg',
          imageinfo: [
            {
              mime: 'image/jpeg',
              size: 18_000_000,
              width: 6000,
              height: 4000,
              thumburl: 'https://thumb.wikimedia.org/640px.jpg',
              responsiveUrls: { '2': 'https://thumb.wikimedia.org/1280px.jpg' },
              url: 'https://upload.wikimedia.org/original.jpg',
              descriptionurl: 'https://commons.wikimedia.org/wiki/File:Mountain_silhouette_dawn.jpg',
              extmetadata: {
                Artist: { value: '<a href="//commons.wikimedia.org/wiki/User:Test">Alex &amp; Co</a>' },
                LicenseShortName: { value: 'CC BY-SA 4.0' },
              },
            },
          ],
        },
        11: {
          pageid: 11,
          index: 2,
          title: 'File:Vector.svg',
          imageinfo: [{ mime: 'image/svg+xml', width: 1000, height: 1000, url: 'https://upload.wikimedia.org/v.svg' }],
        },
      },
    },
  })
  assert.equal(items.length, 1)
  assert.equal(items[0].title, 'Mountain silhouette dawn')
  assert.equal(items[0].author, 'Alex & Co')
  assert.equal(items[0].imageUrl, 'https://thumb.wikimedia.org/1280px.jpg')
})

test('Cleveland Museum parser returns CC0 web images', () => {
  const items = parseCleveland({
    data: [
      {
        id: 77,
        title: 'Moonlit Wave',
        creators: [{ description: 'Hokusai' }],
        url: 'https://clevelandart.org/art/77',
        images: { web: { url: 'https://openaccess-cdn.clevelandart.org/77_web.jpg', width: '900', height: '600' } },
      },
      { id: 78, title: 'No Image', images: {} },
    ],
  })
  assert.equal(items.length, 1)
  assert.equal(items[0].license, 'CC0 Public Domain')
  assert.equal(items[0].width, 900)
})

test('source presets are well-formed and unique', () => {
  const ids = new Set(sourcePresets.map((p) => p.id))
  assert.equal(ids.size, sourcePresets.length)
  assert.ok(sourcePresets.length >= 5)
  for (const preset of sourcePresets) {
    assert.ok(preset.query.trim().length > 0)
    assert.ok(['all', 'openverse', 'wikimedia', 'cleveland'].includes(preset.bank))
  }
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

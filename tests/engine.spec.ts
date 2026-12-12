/// <reference types="node" />
import { readFile } from 'node:fs/promises'
import { ZipReader, Uint8ArrayReader, TextWriter } from '@zip.js/zip.js'
import { expect, test } from '@playwright/test'

test('save, reload and restore a changed preset in relief mode', async ({ page }) => {
  await page.goto('/?relief=1')
  await expect(page.locator('#device')).toHaveText('Relief preview')
  await page.getByTitle('Tidal lines').click()
  await page.getByRole('button', { name: 'Orbit', exact: true }).click()
  await page.locator('#seed').fill('951')
  await page.locator('#seed').press('Enter')
  await page.locator('#save').click()
  await page.locator('#name').fill('Lagoon')
  await page.getByText('Save copy').click()
  await page.reload()
  await expect(page.locator('#title')).toHaveText('Lagoon')
  await page.getByTitle('Golden spiral').click()
  await page.locator('#takes').getByTitle('Lagoon', { exact: true }).click()
  await expect(page.locator('#seed')).toHaveValue('951')
  await expect(page.locator('#paths [aria-pressed=true]')).toHaveText('Orbit')
  await page.locator('#undo').click()
  await expect(page.locator('#title')).toHaveText('Golden spiral')
})

test('GPU export survives cancellation and decodes to changing, nonblank frames', async ({ page }) => {
  await page.goto('/?scene=golden-spiral')
  await expect(page.locator('#device')).toContainText('WebGPU', { timeout: 15000 })
  await page.locator('#duration').fill('4')
  await page.locator('#export').click()
  await page.locator('#resolution').selectOption('540')
  await page.locator('#render').click()
  await page.locator('#cancel').click()
  await expect(page.locator('#render')).toBeEnabled()
  await page.locator('#bounce').check()
  const wait = page.waitForEvent('download')
  await page.locator('#render').click()
  const movie = await wait
  const file = await movie.path()
  await page.evaluate(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.id = 'movie'
    document.body.append(input)
  })
  await page.locator('#movie').setInputFiles(file)
  const meta = await page.evaluate(async () => {
    const movie = document.createElement('video')
    const src = document.querySelector<HTMLInputElement>('#movie')!.files![0]
    movie.src = URL.createObjectURL(src)
    await new Promise((resolve, reject) => {
      movie.onloadeddata = resolve
      movie.onerror = reject
    })
    const c = document.createElement('canvas')
    c.width = movie.videoWidth
    c.height = movie.videoHeight
    const ctx = c.getContext('2d')!
    async function at(t: number) {
      await new Promise((resolve) => {
        movie.onseeked = resolve
        movie.currentTime = t + 0.5 / 30 // Seek to mid-frame to avoid codec timestamp rounding.
      })
      // Average each 10x10 region. Sampling one texel from a noisy sand
      // surface magnifies H.264 quantization differences between passes.
      ctx.drawImage(movie, 0, 0)
      const pixels = ctx.getImageData(0, 0, c.width, c.height).data
      const blocks = new Float32Array((c.width * c.height) / 100)
      for (let y = 0; y < c.height; y++) {
        for (let x = 0; x < c.width; x++) {
          blocks[Math.floor(y / 10) * (c.width / 10) + Math.floor(x / 10)] += pixels[4 * (y * c.width + x)] / 100
        }
      }
      return blocks
    }
    const a = await at(0.1),
      b = await at(3),
      returning = await at(5)
    return {
      w: movie.videoWidth,
      h: movie.videoHeight,
      duration: movie.duration,
      change: a.reduce((sum, n, i) => sum + Math.abs(n - b[i]), 0) / a.length,
      mirror: b.reduce((sum, n, i) => sum + Math.abs(n - returning[i]), 0) / b.length,
      low: Math.min(...[a, b].map((data) => data.reduce((sum, n) => sum + n, 0) / data.length)),
    }
  })
  expect(meta.w).toBe(540)
  expect(meta.h).toBe(960)
  expect(meta.duration).toBeCloseTo(8, 1)
  // Lossy encoding differs across the two passes. Compare against the motion in this clip.
  expect(meta.mirror).toBeLessThan(meta.change / 8)
  expect(meta.change).toBeGreaterThan(3)
  expect(meta.low).toBeGreaterThan(20)
})

test('a linked 3D preset preserves the existing draft until the first edit', async ({ page }) => {
  await page.goto('/?scene=golden-spiral')
  await page.locator('#duration').fill('11')
  await page.goto('/?scene=coral-chime')
  await expect(page.locator('#device')).toContainText('Three.js')
  await page.goto('/')
  await expect(page.locator('#title')).toHaveText('Golden spiral')
  await expect(page.locator('#duration')).toHaveValue('11')
  await page.goto('/?scene=sandfall')
  await page.locator('#turns').fill('7')
  await page.reload()
  await expect(page.locator('#device')).toContainText('Three.js')
  await expect(page.locator('#title')).toHaveText('Sandfall')
  await expect(page.locator('#turns')).toHaveValue('7')
})

test('shortlist holds independent snapshots and exports matching movies and editable takes', async ({ page }) => {
  await page.goto('/?scene=whirlpool')
  await page.locator('#duration').fill('4')
  await page.locator('#favourite').click()
  await page.locator('#teeth').fill('6')
  await page.locator('#favourite').click()
  await page.reload()
  await page.locator('#picks').click()
  await expect(page.locator('#concepts article')).toHaveCount(2)
  await page.locator('#batch').click()
  await page.locator('#resolution').selectOption('540')
  await page.locator('#fps').selectOption('30')
  await page.locator('#sound').uncheck()
  const download = page.waitForEvent('download', { timeout: 60000 })
  await page.locator('#render').click()
  const file = await (await download).path()
  const archive = new ZipReader(new Uint8ArrayReader(await readFile(file)))
  try {
    const entries = await archive.getEntries()
    expect(entries).toHaveLength(4)
    for (const [i, teeth] of [6, 4].entries()) {
      const prefix = '0' + (i + 1) + '-whirlpool'
      const json = entries.find((e) => e.filename === prefix + '.json')
      if (!json || json.directory) throw Error('Missing settings for ' + prefix)
      const take = JSON.parse(await json.getData(new TextWriter()))
      expect(take.shot.teeth).toBe(teeth)
      expect(entries.find((e) => e.filename === prefix + '.mp4')?.uncompressedSize).toBeGreaterThan(10000)
    }
  } finally {
    await archive.close()
  }
})

import { expect, test, type Page } from '@playwright/test'
import { threeTools } from './fixtures/three-tools.ts'
import { exportFilm, exportSound, tab } from './lightbox-ui.ts'

async function open(page: Page, planar = true) {
  await page.goto('/' + (planar ? '?physics=2d' : ''))
  await expect(page.locator('body.art main:not([inert])')).toBeVisible({ timeout: 15000 })
}

async function imageHash(page: Page) {
  return page.locator('.paper canvas').evaluate((canvas: HTMLCanvasElement) => {
    const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
    let hash = 0
    for (let i = 0; i < data.length; i += 16) hash = Math.imul(hash ^ data[i], 16777619)
    return hash
  })
}

test('a fresh Lightbox opens on B, holds a contact for reduced motion and keeps inspection out of the film', async ({
  page,
}) => {
  await open(page)
  const position = page.locator('#position')
  await expect(position).toHaveValue('0')
  await position.fill('0.52')
  await expect(page.locator('#camera')).toHaveValue('story')
  await expect(page.locator('#speed')).toHaveValue('1')
  await expect(page.locator('#mechanism')).toHaveValue('pivot')
  await expect(page.locator('#bloom')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#pour')).not.toBeChecked()
  await expect(page.locator('#listen')).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('#replay')).toHaveText('Play')
  const original = await imageHash(page)
  await page.keyboard.press('i')
  const inspect = await imageHash(page)
  expect(inspect).not.toBe(original)
  await expect(page.locator('#read3')).toHaveText('0 mm lift')
  await tab(page, 'stage')
  await page.locator('#lift').click()
  await tab(page, 'stage')
  await page.locator('#clearance').fill('21')
  await expect(page.locator('#read3')).toHaveText('21 mm lift')
  expect(await imageHash(page)).not.toBe(inspect)
  await tab(page, 'stage')
  await page.locator('#lift').click()
  expect(await imageHash(page)).toBe(inspect)
  await tab(page, 'stage')
  await page.locator('[data-side=left]').click()
  expect(await imageHash(page)).not.toBe(inspect)
  await expect(position).toHaveValue('0.52')
  await tab(page, 'stage')
  await page.locator('[data-side=right]').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('#settings')).toBeHidden()
  expect(await imageHash(page)).toBe(original)
  await page.locator('#theme').click()
  await expect(page.locator('body')).toHaveAttribute('data-look', 'light')
  expect(await imageHash(page)).toBe(original)
  await page.keyboard.press('f')
  await expect(page.locator('.kit')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('.kit')).toBeVisible()
  await tab(page, 'stage')
  await page.locator('#mechanism').selectOption('bridge')
  await expect(page.locator('#inspect')).toBeDisabled()
  expect(await imageHash(page)).not.toBe(original)
  await tab(page, 'stage')
  await page.locator('#mechanism').selectOption('pivot')
  await position.fill('0.52')
  expect(await imageHash(page)).toBe(original)
  await page.reload()
  await expect(page.locator('body.art main:not([inert])')).toBeVisible()
  await expect(page.locator('body')).toHaveAttribute('data-look', 'light')
  await tab(page, 'stage')
  await page.locator('#inspect').click()
  await expect(page.locator('#clearance')).toHaveValue('21')
})

for (const planar of [true, false])
  test(
    'rake and manual paths survive editing, undo and reload on ' + (planar ? 'planar sand' : 'the GPU tray'),
    async ({ page }) => {
      await open(page, planar)
      if (!planar) await expect(page.locator('#solver')).toContainText('3D')
      await page.locator('#position').fill('0.52')
      const initial = await imageHash(page)
      await tab(page, 'draw')
      await page.locator('[data-tool=rake]').click()
      await expect(page.locator('#size')).toHaveValue('22')
      expect(await imageHash(page)).not.toBe(initial)
      await tab(page, 'draw')
      await page.locator('#pressure').fill('65')
      await tab(page, 'draw')
      await page.locator('#size').fill('26')
      await tab(page, 'camera')
      await page.locator('#camera').selectOption('follow')
      // Follow opens at 52% of the source. Story's scrubber uses screen time.
      await page.locator('#position').fill('0.52')
      const rake = await imageHash(page)
      await page.reload()
      await expect(page.locator('body.art main:not([inert])')).toBeVisible()
      await expect(page.locator('#camera')).toHaveValue('follow')
      await expect(page.locator('#size')).toHaveValue('26')
      await expect(page.locator('#pressure')).toHaveValue('65')
      await expect(page.locator('[data-tool=rake]')).toHaveAttribute('aria-pressed', 'true')
      expect(await imageHash(page)).toBe(rake)
      await tab(page, 'draw')
      await page.locator('#ink').click()
      await expect(page.locator('#ink')).toHaveText('Done drawing')
      const glass = page.locator('.paper canvas')
      const box = (await glass.boundingBox())!
      const x = box.x + box.width / 2,
        y = box.y + box.height / 2
      await page.mouse.move(x, y)
      await page.mouse.down()
      await page.mouse.move(x + 45, y + 20, { steps: 5 })
      await page.mouse.up()
      await expect(page.locator('#status')).toContainText('saved')
      const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!))
      const first = await saved()
      expect(first).toHaveLength(1)
      expect(first[0].tip).toBe('rake')
      expect(first[0].points[0]).toEqual([680, 462, 1])
      await page.mouse.click(x - 46, y - 42)
      await expect.poll(async () => (await saved()).length).toBe(2)
      await page.locator('#undo').click()
      expect(await saved()).toEqual(first)
      await page.locator('#redo').click()
      expect(await saved()).toHaveLength(2)
      await tab(page, 'draw')
      await page.locator('#ink').click()
      await expect(page.locator('#replay')).toHaveText('Pause')
      await page.locator('#position').fill('1')
      const done = await imageHash(page)
      await page.locator('#position').fill('0')
      await page.locator('#position').fill('1')
      expect(await imageHash(page)).toBe(done)
      await page.reload()
      await expect(page.locator('body.art main:not([inert])')).toBeVisible()
      await expect(page.locator('[data-tool=rake]')).toHaveAttribute('aria-pressed', 'true')
      await expect(page.locator('#size')).toHaveValue('26')
      expect(await imageHash(page)).toBe(done)
    },
  )

test('the overhead fallback keeps the arm when WebGL 2 is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof get>) {
      return args[0].startsWith('webgl') ? null : get.apply(this, args)
    } as typeof get
  })
  await open(page)
  await expect(page.locator('#camera')).toBeDisabled()
  const visible = await imageHash(page)
  await tab(page, 'stage')
  await page.locator('#machine').uncheck()
  expect(await imageHash(page)).not.toBe(visible)
  await tab(page, 'stage')
  await page.locator('#machine').check()
  expect(await imageHash(page)).toBe(visible)
  await page.locator('#position').fill('0.11')
  expect(await imageHash(page)).not.toBe(visible)
})

test('autoplay, repeat and stepping use the film clock and keep the drawing intact', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await open(page)
  const play = page.locator('#replay')
  const position = page.locator('#position')
  const progress = async () => Number(await position.inputValue())
  await expect(play).toHaveText('Pause')
  await expect.poll(progress).toBeGreaterThan(0)
  await page.locator('.paper canvas').click()
  await expect(play).toHaveText('Play')
  await expect(page.locator('#undo')).toBeDisabled()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowRight')
  expect(await progress()).toBeCloseTo(1 / (60 * 18.2206), 5)
  await page.keyboard.press('Shift+ArrowRight')
  expect(await progress()).toBeCloseTo(61 / (60 * 18.2206), 5)
  await position.fill('0.997')
  await play.click()
  await expect.poll(progress).toBeLessThan(0.5)
  await expect(play).toHaveText('Pause')
  await page.locator('#loop').click()
  await position.fill('0.997')
  await play.click()
  await expect(play).toHaveText('Replay')
  await expect(position).toHaveValue('1')
  await tab(page, 'draw')
  await page.locator('[data-tool=stylus]').focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.locator('[data-tool=ball]')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('[data-tool=stylus]')).toHaveAttribute('aria-pressed', 'true')
})

test('exporting from a lifted inspection produces the selected film camera and tool in the MP4', async ({
  page,
}) => {
  await open(page, false)
  await page.locator('#speed').selectOption('4')
  await tab(page, 'stage')
  await page.locator('#head').selectOption('wheel')
  await exportSound(page, false)
  await page.locator('#position').fill('0.5')
  // Use the exact fraction for seeking. The visible clock rounds to tenths,
  // which can be several frames away on a fast pass.
  const runtime = parseFloat((await page.locator('#clock').innerText()).split(' / ')[1])
  const fraction = Number(await page.locator('#position').inputValue())
  const snapshot = async (selector = '.paper canvas') =>
    page.locator(selector).evaluate((canvas: HTMLCanvasElement) => {
      const target = document.createElement('canvas')
      target.width = 90
      target.height = 160
      const ctx = target.getContext('2d')!
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(canvas, 0, 0, 90, 160)
      return Array.from(ctx.getImageData(0, 0, 90, 160).data)
    })
  const film = await snapshot()
  await tab(page, 'stage')
  await page.locator('#inspect').click()
  await tab(page, 'stage')
  await page.locator('#lift').click()
  const close = await snapshot()
  const download = page.waitForEvent('download', { timeout: 75000 })
  await exportFilm(page)
  const file = await download
  await expect(page.locator('#status')).toContainText('MP4 ready')
  await page.evaluate(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.id = 'movie-test'
    document.body.appendChild(input)
  })
  await page.locator('#movie-test').setInputFiles(await file.path())
  const movie = await page.evaluate(async (fraction) => {
    const f = document.querySelector<HTMLInputElement>('#movie-test')!.files![0]
    const video = document.createElement('video')
    const url = URL.createObjectURL(f)
    try {
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve
        video.onerror = reject
        video.src = url
      })
      await new Promise((resolve, reject) => {
        video.onseeked = resolve
        video.onerror = reject
        // Seek inside the frame so timestamp rounding cannot select its predecessor.
        video.currentTime = (Math.round(video.duration * fraction * 60) + 0.5) / 60
      })
      const canvas = document.createElement('canvas')
      canvas.id = 'decoded'
      canvas.hidden = true
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight
      canvas.getContext('2d')!.drawImage(video, 0, 0)
      document.body.appendChild(canvas)
      return { width: video.videoWidth, height: video.videoHeight, duration: video.duration }
    } finally {
      URL.revokeObjectURL(url)
    }
  }, fraction)
  expect(movie).toMatchObject({ width: 1080, height: 1920 })
  expect(Math.abs(movie.duration - runtime)).toBeLessThan(0.1)
  const actual = await snapshot('#decoded')
  const diff = (ref: number[]) => actual.reduce((d, v, i) => d + Math.abs(ref[i] - v), 0) / actual.length
  expect(diff(film)).toBeLessThan(5)
  expect(diff(film)).toBeLessThan(0.25 * diff(close))
})

test('a portrait phone keeps the film visible while inspecting the arm and changing film settings', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await open(page)
  const canvas = page.locator('.paper canvas')
  const before = await canvas.boundingBox()
  await tab(page, 'stage')
  await page.locator('#inspect').click()
  await expect(page.locator('#lift')).toBeInViewport()
  await tab(page, 'stage')
  await page.locator('#lift').click()
  await expect(page.locator('#read3')).toHaveText('14 mm lift')
  await page.locator('#speed').selectOption('2')
  expect(await canvas.boundingBox()).toEqual(before)
  await page.locator('#focus').click()
  expect((await canvas.boundingBox())!.height).toBeGreaterThan(before!.height)
  await page.locator('#focus').click()
  await page.setViewportSize({ width: 320, height: 568 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await expect(page.locator('#focus')).toBeInViewport()
})

test('the sleeve is the default and the metering wheel, feed and damping survive reload', async ({ page }) => {
  await open(page)
  const head = page.locator('#head')
  await expect(head).toHaveValue('sleeve')
  await tab(page, 'stage')
  await page.locator('#pour').check()
  await tab(page, 'stage')
  await page.locator('#inspect').click()
  await tab(page, 'stage')
  await page.locator('#inspect-pour').click()
  const sleeve = await imageHash(page)
  await tab(page, 'stage')
  await head.selectOption('wheel')
  expect(await imageHash(page)).not.toBe(sleeve)
  await tab(page, 'stage')
  await head.selectOption('sleeve')
  expect(await imageHash(page)).toBe(sleeve)
  await tab(page, 'stage')
  await head.selectOption('wheel')
  await tab(page, 'stage')
  await page.locator('#feed').fill('75')
  await tab(page, 'stage')
  await page.locator('#vibration').fill('15')
  await page.reload()
  await expect(head).toHaveValue('wheel')
  await expect(page.locator('#feed')).toHaveValue('75')
  await tab(page, 'stage')
  await page.locator('#inspect').click()
  await expect(page.locator('#vibration')).toHaveValue('15')
  await tab(page, 'stage')
  await page.locator('#mechanism').selectOption('bridge')
  await expect(head).toBeHidden()
  await tab(page, 'stage')
  await page.locator('#mechanism').selectOption('pivot')
  await expect(head).toHaveValue('wheel')
})

test('Crescent keeps a single fine nozzle through the moon and stars', async ({ page }) => {
  await open(page)
  await tab(page, 'draw')
  await page.locator('#crescent').click()
  await page.locator('#position').fill('1')
  const reveal = await imageHash(page)
  await page.locator('#position').fill('0.38')
  expect(await imageHash(page)).not.toBe(reveal)
  await page.locator('#position').fill('1')
  expect(await imageHash(page)).toBe(reveal)
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).strokes)
  expect(saved[0].grip).toBe('stream')
  expect(saved.slice(1).map((s: { points: number[][] }) => s.points)).toEqual(threeTools().slice(-2).map(s => s.points))
})

test('a saved three-tool study changes cartridges in real time and preview speed leaves the drawing clock alone', async ({
  page,
}) => {
  await page.addInitScript(strokes => {
    localStorage.setItem('sand-lightbox.2', JSON.stringify({ bare: true, strokes }))
    localStorage.setItem('sand-lightbox.film.1', JSON.stringify({ camera: 'story', mechanism: 'pivot', machine: true }))
  }, threeTools())
  await open(page)
  await page.locator('#position').fill('0')
  const runtime = 'MP4 · 20.0s · Story timing'
  await expect(page.locator('#runtime')).toHaveText(runtime)
  await page.locator('#speed').selectOption('0.5')
  await tab(page, 'stage')
  await page.locator('#exchange').click()
  await expect(page.locator('#inspect')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#attachment')).toContainText('Wide diffuser', { timeout: 10000 })
  await page.locator('#speed').selectOption('2')
  await tab(page, 'stage')
  await page.locator('#exchange').click()
  await expect(page.locator('#attachment')).toContainText('Suction tip')
  await tab(page, 'stage')
  await page.locator('#exchange').click()
  await expect(page.locator('#attachment')).toContainText('Fine nozzle')
  await page.locator('#position').fill('1')
  await expect(page.locator('#attachment')).toHaveText('Park · Empty')
  await expect(page.locator('#runtime')).toHaveText(runtime)
  await tab(page, 'draw')
  await page.locator('#bare').click()
  await tab(page, 'draw')
  await page.locator('#nozzle').selectOption('micro')
  await expect(page.locator('#size')).toHaveValue('8')
  await tab(page, 'draw')
  await page.locator('#size').fill('46')
  await expect(page.locator('#nozzle')).toHaveValue('diffuser')
})

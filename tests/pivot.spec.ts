import { expect, test, type Page } from '@playwright/test'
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
      await expect(page.locator('#ink')).toHaveText('Drawing…')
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
  // A 4× close-up moves a lot between frames, so allow for encoding. The
  // lifted inspection view differs far more.
  expect(diff(film)).toBeLessThan(7)
  expect(diff(film)).toBeLessThan(0.25 * diff(close))
})


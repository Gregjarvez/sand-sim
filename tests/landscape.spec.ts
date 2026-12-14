import { expect, test } from '@playwright/test'
import { tab } from './lightbox-ui.ts'

test('a landscape film is framed by its own camera, keeps the pointer on the glass and exports at 16:9', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('sand-lightbox.2')) localStorage.setItem('sand-lightbox.2', '[]')
  })
  await page.goto('/?physics=2d')
  await expect(page.locator('body.art main:not([inert])')).toBeVisible({ timeout: 15000 })
  await tab(page, 'machine')
  await page.locator('#pour').uncheck()
  await tab(page, 'camera')
  await page.locator('#camera').selectOption('side')
  await page.locator('#format-chip').click()
  await expect(page.locator('#orientation')).toHaveValue('landscape')
  await expect(page.locator('#format-chip')).toHaveText('16:9 · 1920 × 1080')
  const canvas = page.locator('.paper canvas')
  expect(await canvas.evaluate((c: HTMLCanvasElement) => [c.width, c.height])).toEqual([1920, 1080])
  // The named view stays named, closer to the tray.
  await expect(page.locator('#camera')).toHaveValue('side')
  const box = (await canvas.boundingBox())!
  expect(box.width / box.height).toBeCloseTo(16 / 9, 1)
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(page.locator('#status')).toContainText('saved')
  const stroke = await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).at(-1))
  const [x, y] = stroke.points[0]
  expect(Math.hypot(x - 680, y - 462)).toBeLessThan(3)

  // The frame survives a reload, and a vertical format turns it back.
  await page.reload()
  await expect(page.locator('body.art main:not([inert])')).toBeVisible({ timeout: 15000 })
  await expect(page.locator('#orientation')).toHaveValue('landscape')
  await page.locator('#export').click()
  await expect(page.locator('input[name=format][value=landscape]')).toBeChecked()
  await expect(page.locator('#export-file')).toContainText('-16x9-')
  await page.locator('input[name=format][value=feed]').check({ force: true })
  await expect(page.locator('#orientation')).toHaveValue('portrait')
  await expect(page.locator('#export-summary')).toContainText('1080 × 1350')
  await page.locator('input[name=format][value=landscape]').check({ force: true })
  await expect(page.locator('#orientation')).toHaveValue('landscape')
  await page.locator('#quality').selectOption('draft')
  await page.locator('#sound').uncheck()
  const download = page.waitForEvent('download', { timeout: 75000 })
  await page.locator('#render').click()
  const file = await download
  await page.evaluate(() => {
    const input = document.createElement('input')
    input.type = 'file'
    input.id = 'proof'
    document.body.appendChild(input)
  })
  await page.locator('#proof').setInputFiles(await file.path())
  const size = await page.evaluate(async () => {
    const video = document.createElement('video')
    video.src = URL.createObjectURL(document.querySelector<HTMLInputElement>('#proof')!.files![0])
    await new Promise((resolve, reject) => {
      video.onloadedmetadata = resolve
      video.onerror = reject
    })
    return [video.videoWidth, video.videoHeight]
  })
  expect(size).toEqual([1280, 720])
})

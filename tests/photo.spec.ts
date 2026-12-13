import { expect, test } from '@playwright/test'

test('image conversion preserves a narrow highlight and dark edge, undoes and replays without the source', async ({
  page,
}) => {
  await page.goto('/?lightbox')
  await page.locator('#camera').selectOption('flat')
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 340
    canvas.height = 231
    const c = canvas.getContext('2d')!
    c.fillStyle = 'white'
    c.fillRect(0, 0, 340, 231)
    c.fillStyle = '#242424'
    c.fillRect(25, 40, 150, 150)
    c.fillRect(240, 40, 3, 150)
    c.fillStyle = 'white'
    c.fillRect(100, 40, 3, 150)
    return canvas.toDataURL().split(',')[1]
  })
  const picker = page.waitForEvent('filechooser')
  await page.locator('#choose-image').click()
  await (await picker).setFiles({ name: 'lines.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.locator('#convert-image').click()
  await expect(page.locator('#image-report')).toContainText('strokes')
  await expect(page.locator('#guide-controls')).toBeHidden()
  const [dark, highlight, line, light] = await page
    .locator('#sand-image')
    .evaluate((canvas: HTMLCanvasElement) => {
      const c = canvas.getContext('2d')!
      return [80, 101, 241, 270].map((x) => {
        const column = c.getImageData(x, 60, 1, 110).data
        return column.reduce((sum, v, i) => sum + (i % 4 === 1 ? v : 0), 0) / 110
      })
    })
  expect(highlight - dark).toBeGreaterThan(90)
  expect(light - line).toBeGreaterThan(90)
  // Hash the glass only. The candle above the tray flickers independently.
  const drawing = () =>
    page.locator('.paper canvas').evaluate(async (canvas: HTMLCanvasElement) => {
      const pixels = canvas.getContext('2d')!.getImageData(54, 443, 971, 660).data
      return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', pixels.buffer))).join('-')
    })
  const end = await drawing()
  await page.locator('#undo').click()
  expect(await drawing()).not.toBe(end)
  await page.locator('#redo').click()
  expect(await drawing()).toBe(end)
  await page.reload()
  await expect(page.locator('#image-tools')).toBeHidden()
  await page.locator('#position').fill('0.3')
  expect(await drawing()).not.toBe(end)
  await page.locator('#position').fill('1')
  expect(await drawing()).toBe(end)
})

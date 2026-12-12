import { expect, test, type Page } from '@playwright/test'

async function loadDrawing(page: Page, flat = false) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('sand-lightbox.2'))
      localStorage.setItem(
        'sand-lightbox.2',
        JSON.stringify([
          {
            tool: 'finger',
            radius: 20,
            points: [
              [40, 670],
              [862, 670],
            ],
          },
        ]),
      )
  })
  await page.goto('/?lightbox' + (flat ? '&physics=2d' : ''))
  await expect(page.locator('#solver')).toContainText(flat ? '2D' : '3D')
}

async function sample(page: Page) {
  return page.locator('.paper canvas').evaluate((c: HTMLCanvasElement) => {
    const ctx = c.getContext('2d')!
    const band = (y: number) => {
      const data = ctx.getImageData(196, y, 676, 102).data
      let red = 0
      for (let i = 0; i < data.length; i += 4) red += data[i]
      return (red * 4) / data.length
    }
    const pixels = ctx.getImageData(108, 300, 864, 1320).data
    let hash = 0
    for (let i = 0; i < pixels.length; i += 7) hash = Math.imul(hash ^ pixels[i], 16777619)
    return { top: band(360), bottom: band(1420), hash }
  })
}

for (const flat of [false, true]) {
  test(`opening in ${flat ? '2D' : '3D'} builds a bed, scrubs exactly and leaves drawing contacts intact`, async ({
    page,
  }) => {
    await loadDrawing(page, flat)
    await page.locator('#hand').uncheck()
    const finished = await sample(page)
    await page.locator('#rewind').click()
    const empty = await sample(page)
    expect(empty.top).toBeGreaterThan(235)
    expect(empty.bottom).toBeGreaterThan(235)
    const position = page.locator('#position')
    await position.fill('0.34')
    const partial = await sample(page)
    expect(partial.top).toBeLessThan(empty.top - 55)
    expect(partial.bottom).toBeGreaterThan(empty.bottom - 5)
    await page.locator('#cut').click()
    const poured = await sample(page)
    expect(poured.bottom).toBeLessThan(empty.bottom - 55)
    expect(poured.hash).not.toBe(finished.hash)
    await position.fill('1')
    expect(await sample(page)).toEqual(finished)
    await position.fill('0.34')
    expect(await sample(page)).toEqual(partial)
    await page.locator('#pour').uncheck()
    expect(await sample(page)).toEqual(poured)
    await position.fill('1')
    expect(await sample(page)).toEqual(finished)
    await page.locator('#material').selectOption('quartz')
    const quartz = await sample(page)
    await page.locator('#material').selectOption('basalt')
    const basalt = await sample(page)
    expect(basalt.top).toBeLessThan(finished.top - 25)
    expect(quartz.top).toBeGreaterThan(finished.top + 8)
    await page.reload()
    await expect(page.locator('body.art main:not([inert])')).toBeVisible()
    await expect(page.locator('#material')).toHaveValue('basalt')
    await expect(page.locator('#hand')).not.toBeChecked()
    await expect(page.locator('#cut')).toBeHidden()
    expect(await sample(page)).toEqual(basalt)
    await page.locator('#material').selectOption('river')
    expect(await sample(page)).toEqual(finished)
  })
}

test('a pour-only take can play without WebGL or WebGPU', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined })
    const get = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof get>) {
      return args[0].startsWith('webgl') ? null : get.apply(this, args)
    } as typeof get
    localStorage.setItem('sand-lightbox.2', '[]')
  })
  await page.goto('/?lightbox')
  await expect(page.locator('#solver')).toContainText('2D')
  await expect(page.locator('#hand')).toBeDisabled()
  await expect(page.locator('#replay')).toBeEnabled()
  await expect(page.locator('#export')).toBeEnabled()
  await page.locator('#position').fill('0.45')
  const mid = await sample(page)
  expect(mid.bottom).toBeGreaterThan(mid.top + 70)
  await page.locator('#pour').uncheck()
  await expect(page.locator('#replay')).toBeDisabled()
  await expect(page.locator('#export')).toBeDisabled()
  await page.locator('#pour').check()
  await page.locator('#rewind').click()
  await page.locator('#replay').click()
  await expect(page.locator('#replay')).toHaveText('Pause')
  await page.locator('#replay').click()
  await expect(page.locator('#replay')).toHaveText('Play')
})

import { Buffer } from 'node:buffer'
import { expect, test, type Page } from '@playwright/test'

async function setup(page: Page) {
  await page.addInitScript(() => localStorage.setItem('sand-lightbox.2', '[]'))
  await page.goto('/?lightbox&physics=2d')
  await expect(page.locator('body.art main:not([inert])')).toBeVisible()
}

async function table(page: Page) {
  return page.locator('.paper canvas').evaluate((canvas: HTMLCanvasElement) => {
    const c = canvas.getContext('2d')!
    const hash = (x: number, y: number, w: number, h: number) => {
      const data = c.getImageData(x, y, w, h).data
      let result = 0
      for (let i = 0; i < data.length; i += 3) result = Math.imul(result ^ data[i], 16777619)
      return result
    }
    return {
      object: hash(510, 0, 570, 230),
      bowl: hash(64, 0, 244, 176),
      glass: hash(135, 340, 800, 1220),
      ledge: hash(60, 1700, 900, 210),
    }
  })
}

test('table objects animate on the film clock and can be swapped without editing the drawing', async ({
  page,
}) => {
  await setup(page)
  const selector = page.locator('#artifact')
  await expect(selector).toHaveValue('candle')
  await page.locator('#hand').uncheck()
  const gate = page.locator('#position')
  const end = await table(page)
  await gate.fill('0')
  const start = await table(page)
  await gate.fill('0.071')
  const live = await table(page)
  expect(live.object).not.toBe(start.object)
  expect(live.glass).toBe(start.glass)
  expect(end.bowl).not.toBe(start.bowl)
  await gate.fill('0')
  expect(await table(page)).toEqual(start)
  await gate.fill('1')
  expect(await table(page)).toEqual(end)
  const choices = await selector
    .locator('option')
    .evaluateAll((options) => options.map((el) => (el as HTMLOptionElement).value))
  const variants = choices.filter((value) => !['local', 'import', 'candle', 'none'].includes(value))
  expect(variants.length).toBeGreaterThan(0)
  await selector.selectOption('none')
  const cleared = await table(page)
  expect(cleared.object).not.toBe(end.object)
  for (const option of variants) {
    await selector.selectOption(option)
    const changed = await table(page)
    expect(changed.object).not.toBe(cleared.object)
    expect(changed.glass).toBe(end.glass)
  }
  const previous = await table(page)
  await page.reload()
  await expect(page.locator('body.art main:not([inert])')).toBeVisible()
  await expect(selector).toHaveValue(variants.at(-1)!)
  expect(await table(page)).toEqual(previous)
})

test('local GLB appears on the table, can be swapped out, and survives a failed replacement', async ({ page }) => {
  await setup(page)
  const select = page.locator('#artifact')
  await select.selectOption('none')
  const empty = await table(page)
  const chooser = page.waitForEvent('filechooser')
  await select.selectOption('import')
  await (await chooser).setFiles('public/lightbox/right.glb')
  await expect(select).toHaveValue('local')
  const loaded = await table(page)
  expect(loaded.object).not.toBe(empty.object)
  expect(loaded.glass).toBe(empty.glass)
  await page
    .locator('#model')
    .setInputFiles({ name: 'broken.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('not a model') })
  await expect(page.locator('#status')).toContainText('glTF')
  expect(await table(page)).toEqual(loaded)
  await select.selectOption('none')
  expect(await table(page)).toEqual(empty)
  await select.selectOption('local')
  expect(await table(page)).toEqual(loaded)
  await page.reload()
  await expect(page.locator('body.art main:not([inert])')).toBeVisible()
  await expect(select).toHaveValue('none')
  await expect(select.locator('[value="local"]')).toBeHidden()
})

for (const webgl of [true, false]) {
  test(`material follows the grains from the bowl to the glass on ${webgl ? 'WebGL' : 'Canvas'}`, async ({
    page,
  }) => {
    if (!webgl)
      await page.addInitScript(() => {
        const get = HTMLCanvasElement.prototype.getContext
        HTMLCanvasElement.prototype.getContext = function (
          this: HTMLCanvasElement,
          ...args: Parameters<typeof get>
        ) {
          return args[0].startsWith('webgl') ? null : get.apply(this, args)
        } as typeof get
      })
    await setup(page)
    const custom = page.locator('#artifact option[value="import"]')
    if (webgl) await expect(custom).toBeEnabled()
    else await expect(custom).toBeDisabled()
    const material = page.locator('#material')
    const river = await table(page)
    for (const kind of ['basalt', 'quartz']) {
      await material.selectOption(kind)
      const current = await table(page)
      expect(current.bowl).not.toBe(river.bowl)
      expect(current.glass).not.toBe(river.glass)
      expect(current.ledge).not.toBe(river.ledge)
      expect(current.object).toBe(river.object)
    }
    await material.selectOption('river')
    expect(await table(page)).toEqual(river)
  })
}

import { Buffer } from 'node:buffer'
import { expect, test, type Page } from '@playwright/test'

async function setup(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('sand-lightbox.2', '[]')
    // These pixel regions belong to the flat overhead plate.
    if (!localStorage.getItem('sand-lightbox.film.1'))
      localStorage.setItem('sand-lightbox.film.1', JSON.stringify({ camera: 'flat' }))
  })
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
      object: hash(780, 250, 300, 165),
      bowl: hash(20, 190, 220, 205),
      glass: hash(110, 500, 860, 540),
      ledge: hash(60, 1130, 900, 210),
    }
  })
}

test('table objects animate on the film clock and can be swapped without editing the drawing', async ({
  page,
}) => {
  await setup(page)
  const selector = page.locator('#artifact')
  await expect(selector).toHaveValue('candle')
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
  await (await chooser).setFiles('tests/fixtures/model.glb')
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

test('an independent movie renderer matches a scrubbed preview and can release the same local prop', async ({
  page,
}) => {
  await page.route('**/film-test', (route) => route.fulfill({ contentType: 'text/html', body: '<main></main>' }))
  await page.goto('/film-test')
  const result = await page.evaluate(async () => {
    const root = '/src/lightbox/'
    const { replay }: typeof import('../src/lightbox/replay.ts') = await import(root + 'replay.ts')
    const { readModel }: typeof import('../src/lightbox/model.ts') = await import(root + 'model.ts')
    const model = await readModel(await (await fetch('/tests/fixtures/model.glb')).arrayBuffer())
    const settings = { artifact: model, pour: true, material: 'quartz' as const, seconds: 15 }
    async function renderer(frames: number) {
      const canvas = document.createElement('canvas')
      canvas.width = 1080
      canvas.height = 1920
      const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!
      const film = await replay(canvas, frames, '3d')
      film.configure(settings)
      film.reset([
        {
          tool: 'palm',
          radius: 56,
          points: [
            [1230, 78],
            [65, 850],
          ],
        },
        {
          tool: 'finger',
          radius: 12,
          points: [
            [41, 360],
            [710, 821],
          ],
        },
      ])
      function at(time: number) {
        film.draw(time)
        const pixels = ctx.getImageData(0, 0, 1080, 1920).data
        const words = new Uint32Array(pixels.buffer)
        let hash = 0
        for (const word of words) hash = Math.imul(hash ^ word, 16777619)
        return hash
      }
      return { at, dispose: film.dispose }
    }
    const preview = await renderer(0)
    const movie = await renderer(15 * 60)
    try {
      const times = [0, 0.085, 0.18, 0.31, 0.45, 0.68, 0.87, 1]
      const reference = times.map((t) => movie.at(t))
      const reverse = times
        .slice()
        .reverse()
        .map((t) => preview.at(t))
        .reverse()
      const early = preview.at(0.12)
      preview.at(0.81)
      const again = preview.at(0.12)
      movie.dispose()
      const after = preview.at(1)
      return { reference, reverse, after, early, again }
    } finally {
      preview.dispose()
      model.dispose()
    }
  })
  expect(result.reverse).toEqual(result.reference)
  expect(result.after).toEqual(result.reference.at(-1))
  expect(result.again).toEqual(result.early)
})

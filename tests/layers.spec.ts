import { expect, test } from '@playwright/test'
import { exportFilm, tab } from './lightbox-ui.ts'

test('Valley builds from glass, restores after seeking, and survives reload', async ({ page }) => {
  await page.goto('/')
  await tab(page, 'camera')
  await page.locator('#camera').selectOption('flat')
  await tab(page, 'draw')
  await page.locator('#valley').click()
  const pane = page.locator('.paper canvas')
  const picture = () =>
    pane.evaluate((canvas: HTMLCanvasElement) => {
      const c = document.createElement('canvas')
      c.width = 680
      c.height = 462
      const ctx = c.getContext('2d')!
      ctx.drawImage(
        canvas,
        (canvas.width * 76) / 1512,
        (canvas.width * 620) / 1512,
        (canvas.width * 1360) / 1512,
        (canvas.width * 924) / 1512,
        0,
        0,
        680,
        462,
      )
      return c.toDataURL()
    })
  await expect(page.locator('#opening')).toBeHidden()
  const end = await picture()
  await page.locator('#position').fill('0.18')
  expect(await picture()).not.toBe(end)
  await page.locator('#position').fill('1')
  expect(await picture()).toBe(end)
  await page.reload()
  await expect(page.locator('#valley')).toHaveAttribute('aria-pressed', 'true')
  expect(await picture()).toBe(end)
})

test('freehand passes add, lift, and restore actual grains on the same pane', async ({ page }) => {
  await page.goto('/')
  await tab(page, 'draw')
  await page.locator('#bare').click()
  await expect(page.locator('#contact')).toHaveValue('pour')
  await expect(page.locator('#ink')).toHaveAttribute('aria-pressed', 'true')
  const pane = page.locator('.paper canvas')
  const light = () =>
    pane.evaluate((canvas: HTMLCanvasElement) => {
      const pixels = canvas.getContext('2d')!.getImageData(canvas.width / 2 - 4, canvas.height / 2 - 4, 8, 8)
      return pixels.data.reduce((n, v, i) => n + (i % 4 === 0 ? v : 0), 0) / 64
    })
  const box = (await pane.boundingBox())!
  async function pass() {
    await page.mouse.move(box.x + box.width * 0.36, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width * 0.64, box.y + box.height / 2, { steps: 4 })
    await page.mouse.up()
  }
  const clump = page.locator('#clump')
  await expect(clump).toBeVisible()
  await tab(page, 'draw')
  await clump.check()
  const snapshot = () => pane.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await pass()
  const packed = await snapshot()
  await page.locator('#undo').click()
  await tab(page, 'draw')
  await clump.uncheck()
  await pass()
  expect(await snapshot()).not.toBe(packed)
  await page.locator('#undo').click()
  const clear = await light()
  await pass()
  const first = await light()
  expect(first).toBeLessThan(clear - 25)
  await pass()
  const dark = await light()
  expect(dark).toBeLessThan(first - 10)
  await tab(page, 'draw')
  await page.locator('#contact').selectOption('lift')
  await expect(clump).toBeHidden()
  await tab(page, 'draw')
  await page.locator('#pressure').fill('100')
  await pass()
  expect(await light()).toBeGreaterThan(dark + 50)
  await page.locator('#undo').click()
  expect(await light()).toBe(dark)
  await page.locator('#redo').click()
  expect(await light()).toBeGreaterThan(dark + 50)
})

test('a layered film exports with the pivot and local pours', async ({ page }) => {
  await page.goto('/')
  await tab(page, 'draw')
  await page.locator('#bare').click()
  const box = (await page.locator('.paper canvas').boundingBox())!
  const mark = async () => page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.locator('#pour-material').selectOption('quartz')
  await mark()
  await tab(page, 'draw')
  await page.locator('#pour-material').selectOption('basalt')
  await mark()
  await expect.poll(() => page.evaluate(() =>
    JSON.parse(localStorage.getItem('sand-lightbox.2')!).strokes.map((s: { material: string }) => s.material),
  )).toEqual(['quartz', 'basalt'])
  await tab(page, 'draw')
  await page.locator('#contact').selectOption('lift')
  await mark()
  await tab(page, 'draw')
  await page.locator('#ink').click()
  await page.locator('#speed').selectOption('4')
  const download = page.waitForEvent('download', { timeout: 75000 })
  await exportFilm(page)
  const file = await download
  await expect(page.locator('#status')).toContainText('MP4 ready')
  expect(await file.failure()).toBeNull()
})

test('pinned grains keep their transmission under a new Look in WebGL and Canvas', async ({ page }) => {
  await page.goto('/?physics=2d')
  const results = await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path)
    const { sand } = await load('/src/lightbox/sand.ts') as typeof import('../src/lightbox/sand.ts')
    const { bareSeed } = await load('/src/lightbox/grains.ts') as typeof import('../src/lightbox/grains.ts')
    const { warmLight } = await load('/src/lightbox/backlight.ts') as typeof import('../src/lightbox/backlight.ts')
    const original = HTMLCanvasElement.prototype.getContext
    const modes = []
    for (const fallback of [false, true]) {
      let webgl: WebGL2RenderingContext | null = null
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, name: string, options: unknown) {
        if (fallback && name === 'webgl2') return null
        const context = Reflect.apply(original, this, [name, options])
        if (name === 'webgl2') webgl = context as WebGL2RenderingContext
        return context
      } as typeof original
      const bed = sand(bareSeed())
      HTMLCanvasElement.prototype.getContext = original
      bed.sprinkle(560, 460, 30, 0, 0.4, 'diffuser', undefined, 'quartz')
      bed.sprinkle(680, 460, 30, 0, 0.4)
      bed.sprinkle(800, 460, 30, 0, 0.4, 'diffuser', undefined, 'basalt')
      bed.sprinkle(920, 460, 30, 0, 0.4, 'diffuser', undefined, 'starry')
      bed.sprinkle(1040, 460, 30, 0, 0.4, 'diffuser', undefined, 'marble')
      function sample(kind: 'quartz' | 'basalt') {
        bed.paint(kind, warmLight, 1)
        return [560, 680, 800, 920, 1040].map(x => {
          const pixels = bed.canvas.getContext('2d')!.getImageData(x - 10, 450, 20, 20).data
          return pixels.reduce((n, value, i) => n + (i % 4 === 0 ? value : 0), 0) / 400
        })
      }
      const light = sample('quartz'), dark = sample('basalt')
      const gl = webgl as WebGL2RenderingContext | null
      modes.push({ light, dark, lost: gl && (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) })
      bed.dispose()
    }
    return modes
  })
  for (const { light, dark, lost } of results) {
    expect(lost).toBeFalsy()
    expect(light[0]).toBeGreaterThan(light[2] + 20)
    expect(light[1]).toBeGreaterThan(dark[1] + 20)
    expect(Math.abs(light[0] - dark[0])).toBeLessThan(0.1)
    expect(light[4]).toBeGreaterThan(light[3] + 20)
    for (const i of [2, 3, 4]) expect(Math.abs(light[i] - dark[i])).toBeLessThan(0.1)
  }
})

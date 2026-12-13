import { expect, test } from '@playwright/test'
import { tab } from './lightbox-ui.ts'

test('the Lightbox opens on a camera above the tray and draws where the pointer meets the glass', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('sand-lightbox.2')) localStorage.setItem('sand-lightbox.2', '[]')
  })
  await page.goto('/?physics=2d')
  await expect(page.locator('body.art main:not([inert])')).toBeVisible({ timeout: 15000 })
  const camera = page.locator('#camera')
  await expect(camera).toHaveValue('crane')
  await tab(page, 'machine')
  await page.locator('#pour').uncheck()
  await tab(page, 'camera')
  await camera.selectOption('side')
  const canvas = page.locator('.paper canvas')
  const box = (await canvas.boundingBox())!
  // The three-quarter camera aims at the centre of the glass.
  const centre = [680, 462]
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(page.locator('#status')).toContainText('saved')
  const stroke = await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).at(-1))
  const [x, y] = stroke.points[0]
  expect(Math.hypot(x - centre[0], y - centre[1])).toBeLessThan(3)
  // From the left of the near side, a move to the right in the picture
  // also comes back towards the camera.
  const end = stroke.points.at(-1)
  expect(end[0]).toBeGreaterThan(x + 20)
  expect(end[1]).toBeGreaterThan(y + 10)

  const lit = () =>
    canvas.evaluate((c: HTMLCanvasElement) => {
      const data = c.getContext('2d')!.getImageData(0, 0, 1080, 1920).data
      let hash = 0
      for (let i = 0; i < data.length; i += 16) hash = Math.imul(hash ^ data[i], 16777619)
      return hash
    })
  const side = await lit()
  // Option-drag orbits the camera and becomes a custom view.
  await page.keyboard.down('Alt')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 - 30, { steps: 3 })
  await page.mouse.up()
  await page.keyboard.up('Alt')
  await expect(camera).toHaveValue('custom')
  await expect(page.locator('#view-orbit-value')).toHaveText('-56°')
  const orbited = await lit()
  expect(orbited).not.toBe(side)
  const strokes = await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).length)
  expect(strokes).toBe(1)
  await page.reload()
  await expect(page.locator('body.art main:not([inert])')).toBeVisible()
  await expect(camera).toHaveValue('custom')
  expect(await lit()).toBe(orbited)
  await tab(page, 'camera')
  await camera.selectOption('side')
  expect(await lit()).toBe(side)
  await tab(page, 'camera')
  await camera.selectOption('flat')
  await expect(page.locator('#boom')).toBeHidden()
  expect(await lit()).not.toBe(side)
})

test('a movie through a moving camera matches the scrubbed preview', async ({ page }) => {
  await page.route('**/camera-test', (route) => route.fulfill({ contentType: 'text/html', body: '<main></main>' }))
  await page.goto('/camera-test')
  const result = await page.evaluate(async () => {
    const root = '/src/lightbox/'
    const { replay }: typeof import('../src/lightbox/replay.ts') = await import(root + 'replay.ts')
    const { views }: typeof import('../src/lightbox/camera.ts') = await import(root + 'camera.ts')
    const { backlight }: typeof import('../src/lightbox/backlight.ts') = await import(root + 'backlight.ts')
    const settings = {
      backlight: backlight(205, 75),
      brightness: 0.65,
      artifact: 'candle' as const,
      setting: 'rain' as const,
      tray: 'brass' as const,
      pour: true,
      material: 'river' as const,
      view: views.side,
      move: 'push' as const,
      machine: true,
    }
    async function renderer(frames: number) {
      const canvas = document.createElement('canvas')
      canvas.width = 1080
      canvas.height = 1920
      const ctx = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!
      const film = await replay(canvas, frames, '2d')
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
      ])
      function at(time: number) {
        film.draw(time)
        const words = new Uint32Array(ctx.getImageData(0, 0, 1080, 1920).data.buffer)
        let hash = 0
        for (const word of words) hash = Math.imul(hash ^ word, 16777619)
        return hash
      }
      return { at, film }
    }
    const preview = await renderer(0)
    const movie = await renderer(15 * 60)
    try {
      const times = [0, 0.09, 0.2, 0.33, 0.6, 1]
      const reference = times.map((t) => movie.at(t))
      const reverse = times
        .slice()
        .reverse()
        .map((t) => preview.at(t))
        .reverse()
      // The machine stands in the set and can be left out of the film.
      const drawing = preview.at(0.6)
      preview.film.configure({ ...settings, brightness: 1 })
      const brighter = preview.at(0.6)
      preview.film.configure({ ...settings, machine: false })
      const bare = preview.at(0.6)
      preview.film.configure({ ...settings, view: undefined })
      const flat = preview.at(1)
      return {
        reference,
        reverse,
        moving: new Set(reference).size === times.length,
        flat: flat !== reference.at(-1),
        relit: brighter !== drawing,
        machine: drawing === reference[4] && bare !== drawing,
        spatial: !!movie.film.camera && !preview.film.camera,
      }
    } finally {
      preview.film.dispose()
      movie.film.dispose()
    }
  })
  expect(result.reverse).toEqual(result.reference)
  expect(result).toMatchObject({ moving: true, flat: true, spatial: true, machine: true, relit: true })
})

test('cinematic shot buttons seek the current edit and the selected view survives reload', async ({ page }) => {
  await page.goto('/?physics=2d')
  await expect(page.locator('body.art main:not([inert])')).toBeVisible()
  const camera = page.locator('#camera')
  const shots = page.locator('#camera-shots')
  await tab(page, 'camera')
  await camera.selectOption('story')
  await expect(shots.locator('button')).toHaveText(['Arm', 'Detail', 'Wide', 'Reveal'])
  await expect(page.locator('#manual-camera')).toBeHidden()
  const current = shots.locator('[aria-current=true]')
  await tab(page, 'camera')
  await shots.getByText('Detail').click()
  await expect(current).toHaveText('Detail')
  await expect(page.locator('#replay')).toHaveText('Play')
  await tab(page, 'camera')
  await shots.getByText('Reveal').click()
  await expect(page.locator('#position')).toHaveValue('1')
  await tab(page, 'machine')
  await page.locator('#machine').uncheck()
  await expect(shots.locator('button').first()).toHaveText('Side')
  await tab(page, 'machine')
  await page.locator('#machine').check()
  await tab(page, 'machine')
  await page.locator('#pour').check()
  await page.locator('#speed').selectOption('2')
  await expect(shots.locator('button')).toHaveText(['Pour', 'Arm', 'Detail', 'Wide', 'Reveal'])
  await tab(page, 'camera')
  await camera.selectOption('arm')
  await page.reload()
  await expect(camera).toHaveValue('arm')
  await expect(shots.locator('button')).toHaveText(['Pour', 'Arm', 'Reveal'])
  await tab(page, 'machine')
  await page.locator('#inspect').click()
  await expect(shots).toBeHidden()
  await tab(page, 'machine')
  await page.locator('#inspect').click()
  await tab(page, 'camera')
  await camera.selectOption('detail')
  await expect(shots.locator('button')).toHaveText(['Pour', 'Detail', 'Reveal'])
  await tab(page, 'camera')
  await camera.selectOption('side')
  await expect(shots).toBeHidden()
  await expect(page.locator('#manual-camera')).toBeVisible()
})

test('a close camera resolves sand facets while clear glass stays smooth', async ({ page }) => {
  await page.route('**/grain-test', (route) => route.fulfill({ contentType: 'text/html', body: '<main></main>' }))
  await page.goto('/grain-test')
  const result = await page.evaluate(async () => {
    const root = '/src/lightbox/'
    const { replay }: typeof import('../src/lightbox/replay.ts') = await import(root + 'replay.ts')
    const { views }: typeof import('../src/lightbox/camera.ts') = await import(root + 'camera.ts')
    const canvas = document.createElement('canvas')
    canvas.width = 1080
    canvas.height = 1920
    const c = canvas.getContext('2d', { alpha: false, willReadFrequently: true })!
    const film = await replay(canvas, 0, '2d')
    const view = { ...views.crane, distance: 25, lens: 135, stop: 16, tilt: 90 }
    film.configure({ view, material: 'river', artifact: 'none', pour: false })
    function contrast(bare: boolean) {
      film.reset([], 'replace', bare)
      film.draw(1)
      const rgba = c.getImageData(440, 860, 200, 200).data
      let sum = 0
      for (let i = 4; i < rgba.length; i += 4) sum += Math.abs(rgba[i] - rgba[i - 4])
      return (4 * sum) / rgba.length
    }
    try {
      return { sand: contrast(false), clear: contrast(true), again: contrast(false) }
    } finally {
      film.dispose()
    }
  })
  expect(result.clear).toBeLessThan(2)
  expect(result.sand).toBeGreaterThan(5)
  expect(result.again).toEqual(result.sand)
})

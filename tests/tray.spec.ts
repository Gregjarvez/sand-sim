import { expect, test } from '@playwright/test'
import { tab } from './lightbox-ui.ts'

test('Kare tray conserves grains, banks and settles after lift, and resumes exactly from rest', async ({
  page,
}) => {
  await page.route('**/blank', (route) => route.fulfill({ contentType: 'text/html', body: '' }))
  await page.goto('/blank')
  const result = await page.evaluate(async () => {
    const src = '/src/'
    const { createTray, wakeSteps }: typeof import('../src/engine/tray.ts') = await import(src + 'engine/tray.ts')
    const { gestures }: typeof import('../src/lightbox/gesture.ts') = await import(src + 'lightbox/gesture.ts')
    const { sweeps }: typeof import('../src/lightbox/sweeps.ts') = await import(src + 'lightbox/sweeps.ts')
    const { pour, supply }: typeof import('../src/lightbox/pour.ts') = await import(src + 'lightbox/pour.ts')
    const device = await (await navigator.gpu.requestAdapter())!.requestDevice()
    try {
      const w = 192,
        h = 128
      const grains = new Uint32Array(supply(w, h))
      pour(w, h)((k, x, y) => (grains[k] = x | (y << 16)))
      const tray = await createTray(device, w, h, grains, true)
      const buffer = device.createBuffer({
        size: tray.positions.size,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      })
      async function read() {
        const encoder = device.createCommandEncoder()
        encoder.copyBufferToBuffer(tray.positions, 0, buffer, 0, buffer.size)
        device.queue.submit([encoder.finish()])
        await buffer.mapAsync(GPUMapMode.READ)
        const data = new Float32Array(buffer.getMappedRange()).slice()
        buffer.unmap()
        return data
      }
      const initial = await read()
      const stroke = (pressure: number): import('../src/lightbox/sand.ts').Stroke => ({
        tool: 'finger',
        radius: 14,
        pressure,
        points: [
          [22, 64],
          [174, 64],
        ],
      })
      async function blade(angle: number, gather = false) {
        const mark = { ...stroke(1), tool: 'palm' as const, radius: 22, expression: { angle: [angle], gather } }
        const { steps } = sweeps(gestures([mark]).samples)
        tray.advance(steps, 0, steps.length)
        const data = await read()
        tray.reset()
        let shoulder = 0, ahead = 0
        for (let i = 0; i < data.length; i += 4) {
          const dy = Math.abs(data[i + 1] - 64)
          if (data[i] > 46 && data[i] < 146 && dy > 10 && dy < 17) shoulder++
          if (data[i] > 162 && dy < 20) ahead++
        }
        return { shoulder, ahead }
      }
      const broad = await blade(Math.PI / 2)
      const narrow = await blade(0)
      const gathered = await blade(Math.PI / 2, true)
      const { steps: light } = sweeps(gestures([stroke(0.25)]).samples)
      tray.advance(light, 0, light.length)
      const graze = await read()
      tray.reset()
      const cut = stroke(1)
      const first = sweeps(gestures([cut]).samples).steps.length
      const { steps } = sweeps(
        gestures([
          cut,
          {
            tool: 'blend',
            radius: 32,
            points: [
              [96, 90],
              [96, 30],
            ],
          },
          {
            tool: 'palm',
            radius: 28,
            points: [
              [-20, 2],
              [195, 2],
              [191, 145],
            ],
          },
        ]).samples,
      )
      const lift = first - wakeSteps + 1
      tray.advance(steps, 0, lift)
      const moving = await read()
      tray.advance(steps, lift, first)
      tray.history!.record(first)
      const settled = await read()
      tray.advance(steps, first, steps.length)
      const final = await read()
      const checkpoint = tray.history!.restore(first, 0)
      if (checkpoint !== first) throw Error('Missing tray checkpoint')
      tray.advance(steps, checkpoint, steps.length)
      const resumed = await read()
      tray.reset()
      tray.advance(steps, 0, steps.length)
      const straight = await read()

      function centre(data: Float32Array) {
        let n = 0
        for (let i = 0; i < data.length; i += 4) {
          if (data[i] > 46 && data[i] < 146 && Math.abs(data[i + 1] - 64) < 8) n++
        }
        return n
      }
      let fallen = 0,
        banks = 0,
        lost = 0
      for (let i = 0; i < final.length; i += 4) {
        const x = final[i],
          y = final[i + 1],
          z = final[i + 2],
          r = final[i + 3]
        if (!(
          r === initial[i + 3] &&
          x >= r &&
          x <= w - r + 0.001 &&
          y >= r &&
          y <= h - r + 0.001 &&
          z >= r &&
          Number.isFinite(z)
        ))
          lost++
        if (moving[i + 2] - settled[i + 2] > 0.1) fallen++
        if (Math.abs(settled[i + 1] - 64) < 25 && settled[i + 2] > initial[i + 2] + 1) banks++
      }
      return {
        broad,
        narrow,
        gathered,
        lost,
        fallen,
        banks,
        before: centre(initial),
        light: centre(graze),
        firm: centre(settled),
        refilled: centre(final),
        exact: final.every((v, i) => v === resumed[i] && v === straight[i]),
      }
    } finally {
      device.destroy()
    }
  })
  expect(result.broad.shoulder).toBeLessThan(result.narrow.shoulder / 2)
  expect(result.gathered.ahead).toBeGreaterThan(result.broad.ahead)
  expect(result.lost).toBe(0)
  expect(result.firm).toBeLessThan(result.before / 20)
  expect(result.light).toBeGreaterThan(result.firm)
  expect(result.light).toBeLessThan(result.before)
  expect(result.fallen).toBeGreaterThan(50)
  expect(result.banks).toBeGreaterThan(200)
  expect(result.refilled).toBeGreaterThan(result.firm + 50)
  expect(result.exact).toBe(true)
})

test('a saved Lightbox drawing can still be edited without WebGPU', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'gpu', { value: undefined })
    // These pixel regions belong to the flat overhead plate.
    if (!localStorage.getItem('sand-lightbox.film.1'))
      localStorage.setItem('sand-lightbox.film.1', JSON.stringify({ camera: 'flat' }))
    localStorage.setItem(
      'sand-lightbox.2',
      JSON.stringify([
        {
          tool: 'finger',
          points: [
            [40, 240],
            [830, 240],
          ],
          radius: 20,
        },
      ]),
    )
  })
  await page.goto('/')
  await expect(page.locator('#solver')).toContainText('2D')
  const brightness = () =>
    page.locator('.paper canvas').evaluate((el: HTMLCanvasElement) => {
      const data = el.getContext('2d')!.getImageData(500, 609, 40, 10).data
      return data.reduce((sum, v, i) => sum + (i % 4 === 0 ? v : 0), 0) / 400
    })
  const lit = await brightness()
  await tab(page, 'draw')
  await page.locator('#new').click()
  expect(await brightness()).toBeLessThan(lit - 40)
  await page.locator('#undo').click()
  expect(await brightness()).toBe(lit)
})

test('the default 3D Lightbox replays a live stroke and reopens the same settled bed', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('sand-lightbox.2')) localStorage.setItem('sand-lightbox.2', '[]')
    // These pixel regions belong to the flat overhead plate.
    if (!localStorage.getItem('sand-lightbox.film.1'))
      localStorage.setItem('sand-lightbox.film.1', JSON.stringify({ camera: 'flat' }))
  })
  await page.goto('/')
  const solver = page.locator('#solver')
  await expect(solver).toContainText('3D')
  const canvas = page.locator('.paper canvas')
  const image = () =>
    canvas.evaluate((c: HTMLCanvasElement) => {
      const pixels = c.getContext('2d')!.getImageData(150, 640, 770, 240).data
      let hash = 0
      for (let i = 0; i < pixels.length; i++) hash = Math.imul(hash ^ pixels[i], 16777619)
      return hash
    })
  const before = await image()
  // Test the old settled-bed entry point independently of the opening film.
  await tab(page, 'stage')
  await page.locator('#pour').uncheck()
  const box = (await canvas.boundingBox())!
  const drag = (x: number, y: number, steps = 1) =>
    page.mouse.move(box.x + x * box.width, box.y + y * box.height, { steps })
  await drag(0.23, 0.38)
  await page.mouse.down()
  await drag(0.46, 0.42, 8)
  await drag(0.74, 0.37, 8)
  await page.mouse.up()
  await expect(page.locator('#status')).toContainText('saved')
  // Jump past the last banks still settling after the lift.
  await page.locator('#position').fill('1')
  const settled = await image()
  expect(settled).not.toBe(before)
  await tab(page, 'stage')
  await page.locator('#light-hue').fill('215')
  expect(await image()).not.toBe(settled)
  await tab(page, 'stage')
  await page.locator('#reset-light').click()
  expect(await image()).toBe(settled)
  await page.locator('#position').fill('0')
  expect(await image()).toBe(before)
  await page.locator('#position').fill('1')
  expect(await image()).toBe(settled)
  await page.reload()
  await expect(solver).toContainText('3D')
  await expect(page.locator('#pour')).not.toBeChecked()
  expect(await image()).toBe(settled)
})

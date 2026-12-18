import { expect, test } from '@playwright/test'
import { loadLines, tab } from './lightbox-ui.ts'

test('image conversion preserves a narrow highlight and dark edge, undoes and replays without the source', async ({
  page,
}) => {
  await page.goto('/')
  await tab(page, 'camera')
  await page.locator('#camera').selectOption('flat')
  const models: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.pathname.endsWith('.onnx')) models.push(url.pathname)
  })
  await loadLines(page)
  await page.locator('#image-mode').selectOption('ai')
  await tab(page, 'photo')
  await page.locator('#convert-image').click()
  await expect(page.locator('#image-report')).toContainText(/Local AI .*strokes/, { timeout: 15000 })
  await expect(page.locator('#photo-list')).toContainText(/Local AI · [\d,]+ strokes/)
  await expect(page.locator('#photo-list img.drawn')).toHaveCount(1)
  expect(models).toEqual(['/lightbox/models/u2netp.onnx', '/lightbox/models/teed.onnx'])
  await expect(page.locator('#image-analysis')).toBeVisible()
  const attention = await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).story.attention)
  expect(Math.max(...attention)).toBeGreaterThan(0)
  const contour = await page.locator('#image-map').evaluate((canvas: HTMLCanvasElement) => {
    const pixels = canvas.getContext('2d')!.getImageData(475, 120, 16, 220).data
    return pixels.filter((v, i) => i % 4 === 2 && v > 150).length
  })
  expect(contour).toBeGreaterThan(150)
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


test('photo library keeps originals across reloads for conversion and tracing', async ({ page }) => {
  await page.goto('/?physics=2d')
  await loadLines(page)
  const library = page.locator('#photo-list')
  await expect(library.getByText('lines.png')).toBeAttached()
  // An open photo replaces the library until you go back.
  await expect(page.locator('#photo-browse')).toBeHidden()
  await page.locator('#trace').click()
  await expect(page.locator('#guide-controls')).toBeVisible()
  await page.reload()
  await tab(page, 'photo')
  await expect(library.locator('img')).toHaveCount(1)
  await library.getByText('lines.png').click()
  await expect(page.locator('#image-tools')).toBeVisible()
  await expect(page.locator('#image-name')).toHaveText('lines.png')
  await expect(library.locator('[aria-current=true]')).toContainText('Open')
  await page.locator('#close-image').click()
  await expect(library.getByText('lines.png')).toBeVisible()
  await library.getByRole('button', { name: 'Trace lines.png' }).click()
  await expect(page.locator('#guide-controls')).toBeVisible()
  await expect(library.locator('[aria-current=true]')).toContainText('Guide')
  await expect(page.locator('#library-storage')).toContainText('1 photo')
  page.once('dialog', dialog => dialog.accept())
  await library.getByRole('button', { name: 'Delete lines.png' }).click()
  await expect(library).toBeEmpty()
  await page.reload()
  await tab(page, 'photo')
  await expect(page.locator('#photo-count')).toHaveText('0')
})


test('Photo directs one image, saves its plan and replays it offline after reload', async ({ page }) => {
  const requests: import('../src/ai/contract.ts').Brief[] = []
  await page.route('**/api/studio', route => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({ json: {
      message: 'Reveal the stripe last.',
      changes: [{ control: 'light-brightness', value: '70' }],
      marks: [{ tool: 'micro', width: 8, pressure: 45, points: [{ x: 40, y: 50 }] }],
      artist: { palette: 'full', detail: 50, contrast: 95, texture: 50, relief: 0, passes: 1,
        regions: [{ label: 'Stripe', x: 30, y: 50, radius: 8, order: 'late' }] },
      shots: [{ at: 40, seconds: 2, angle: 'Side', pip: 'curious', motion: 'still', zoom: 105, light: 'amber', speed: 'slow' }],
    } })
  })
  await page.route('**/api/studio/models', route => route.fulfill({ json: {
    codex: [{ id: 'gpt-test', label: 'GPT Test' }],
    claude: [{ id: 'opus', label: 'Opus (latest)' }, { id: 'sonnet', label: 'Sonnet (latest)' }],
  } }))
  await page.goto('/?physics=2d')
  await loadLines(page)
  await expect(page.locator('#image-mode')).toHaveValue('director')
  await expect(page.locator('#image-director #image-provider')).toHaveValue('codex')
  await expect(page.locator('#image-model option')).toHaveText(['CLI default', 'GPT Test'])
  await page.locator('#image-provider').selectOption('claude')
  await expect(page.locator('#image-model option')).toHaveText(['CLI default', 'Opus (latest)', 'Sonnet (latest)'])
  await page.locator('#image-model').selectOption('opus')
  await page.locator('#image-palette').selectOption('duo')
  await page.locator('#image-brief').fill('Highlight the stripe.')
  await page.locator('#image-crop').fill('3')
  expect(requests).toHaveLength(0)
  await page.locator('#convert-image').click()
  await expect(page.locator('#image-report')).toContainText('Story edits applied', { timeout: 20000 })
  expect(requests).toHaveLength(1)
  expect(requests[0]).toMatchObject({ provider: 'claude', model: 'opus', intent: 'generate', attachment: 'photo', history: [] })
  expect(requests[0].question).toContain('Highlight the stripe.')
  const scene = JSON.parse(requests[0].scene)
  expect(scene.photoPalette).toBe('duo')
  expect(scene.surface).toBe('layered glass')
  expect(scene.controls).not.toHaveProperty('pour')
  expect(scene.controls).not.toHaveProperty('feed')
  await expect(page.locator('#image-report')).toContainText('Duotone')
  const strokeHash = () => page.evaluate(async () => {
    const strokes = JSON.parse(localStorage.getItem('sand-lightbox.2')!).strokes
    const encoded = new TextEncoder().encode(JSON.stringify(strokes))
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', encoded)))
  })
  const savedDrawing = await strokeHash()
  const reactions = () => page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).story.markers
    .map((m: { pip?: string }) => m.pip))
  expect(await reactions()).toContain('curious')
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).story.markers
    .some((m: { name: string }) => m.name === 'Side'))).toBe(false)
  expect(JSON.parse(requests[0].scene).controls['light-hue'].max).toBe(359)
  await expect(page.locator('#light-brightness')).toHaveValue('70')
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).strokes.at(-1).radius)).toBe(4)
  expect(requests[0].image).toMatch(/^data:image\/jpeg;base64,/)
  await expect(page.locator('#image-analysis')).toBeVisible()
  await expect(page.locator('#photo-list')).toContainText('AI plan saved')
  await page.locator('#undo').click()
  await expect(page.locator('#light-brightness')).toHaveValue('100')
  await expect(page.locator('#drawing-name')).toHaveText('Bloom')
  await page.reload()
  await tab(page, 'photo')
  await page.locator('#photo-list').getByText('lines.png').click()
  await expect(page.locator('#image-summary')).toContainText('Reveal the stripe last.')
  await expect(page.locator('#image-summary')).toContainText('Claude · Opus (latest)')
  await expect(page.locator('#image-palette')).toHaveValue('mono')
  // Each provider remembers its model on this device.
  await page.locator('#image-provider').selectOption('claude')
  await expect(page.locator('#image-model')).toHaveValue('opus')
  await page.getByRole('button', { name: 'Rebuild in one sand' }).click()
  await expect(page.locator('#image-report')).toContainText('Story edits applied', { timeout: 20000 })
  await expect(page.locator('#image-report')).toContainText('River sand')
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).strokes
    .every((s: { material?: string }) => !s.material))).toBe(true)
  expect(await reactions()).toContain('curious')
  // The one-sand version leaves the original saved colour plan available.
  await page.locator('#image-crop').fill('5')
  await page.locator('#reuse-plan').click()
  await expect(page.locator('#image-report')).toContainText('Story edits applied', { timeout: 20000 })
  await expect(page.locator('#light-brightness')).toHaveValue('70')
  await expect(page.locator('#image-palette')).toHaveValue('duo')
  expect(await strokeHash()).toEqual(savedDrawing)
  expect(await reactions()).toContain('curious')
  await expect(page.locator('#image-crop')).toHaveValue('3')
  await expect(page.locator('#image-brief')).toHaveValue('Highlight the stripe.')
  expect(requests).toHaveLength(1)
})


test('a second photo develops the existing tray and leaves the first scene undoable', async ({ page }) => {
  await page.goto('/?physics=2d')
  await tab(page, 'camera')
  await page.locator('#camera').selectOption('flat')
  await loadLines(page)
  await page.locator('#image-mode').selectOption('classic')
  await page.locator('#convert-image').click()
  const append = page.locator('#append-image')
  await expect(append).toBeVisible({ timeout: 15000 })
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).strokes)
  const first = await saved()
  await page.locator('#close-image').click()
  await loadLines(page, true)
  await append.click()
  await expect(page.locator('#image-report')).toContainText('Added scene 2', { timeout: 15000 })
  const both = await saved()
  expect(both.length).toBeGreaterThan(first.length)
  expect(both.slice(1, first.length - 1)).toEqual(first.slice(1, -1))
  expect(both[first.length - 1].scene).toBe('Scene 1')
  expect(both.at(-1).scene).toBe('Scene 2')
  await tab(page, 'draw')
  await expect(page.locator('#scene-list button')).toHaveCount(2)
  await page.locator('#undo').click()
  expect(await saved()).toEqual(first)
})

test('Mica Orbit saves a local photo performance that can be replayed without the photo', async ({ page }) => {
  await page.goto('/?physics=2d')
  await tab(page, 'camera')
  await page.locator('#camera').selectOption('flat')
  await loadLines(page)
  await page.locator('#image-mode').selectOption('orbit')
  await page.locator('#image-pace').selectOption('30')
  await page.locator('#convert-image').click()
  await expect(page.locator('#image-report')).toContainText(/Mica Orbit .*strokes/, { timeout: 30000 })
  await expect(page.locator('#saved')).toHaveText('Saved')
  const strokes = await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).strokes)
  expect(strokes[0].action).toBe('pour')
  expect(strokes[0].radius).toBeGreaterThan(22)
  await page.reload()
  await expect(page.locator('#undo')).toBeDisabled()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).strokes)).toEqual(strokes)
})

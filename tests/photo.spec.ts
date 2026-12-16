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

test('a manual guide survives unavailable AI and can still be drawn with Classic', async ({ page }) => {
  await page.goto('/?physics=2d')
  await tab(page, 'camera')
  await page.locator('#camera').selectOption('flat')
  await loadLines(page)
  await page.locator('#trace').click()
  await tab(page, 'photo')
  await page.locator('#guide-to-image').click()
  await page.locator('#image-mode').selectOption('ai')
  const saved = () => page.evaluate(() => localStorage.getItem('sand-lightbox.2'))
  const before = await saved()
  let requests = 0
  await page.route('**/lightbox/models/*.onnx', (route) => {
    requests++
    return route.abort()
  })
  await tab(page, 'photo')
  await page.locator('#convert-image').click()
  await expect(page.locator('#image-report')).toContainText('AI analysis failed', { timeout: 15000 })
  expect(await saved()).toBe(before)
  await expect(page.locator('#guide-controls')).toBeVisible()
  await tab(page, 'photo')
  await page.locator('#image-mode').selectOption('classic')
  await tab(page, 'photo')
  await page.locator('#convert-image').click()
  await expect(page.locator('#image-report')).toContainText(/Classic .*strokes/)
  await expect(page.locator('#image-analysis')).toBeHidden()
  await expect(page.locator('#guide-controls')).toBeHidden()
  expect(requests).toBe(1)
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

test('blocked library storage leaves the imported image usable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', { get() { throw new DOMException('Blocked', 'SecurityError') } })
  })
  await page.goto('/?physics=2d')
  await loadLines(page)
  await expect(page.locator('#library-status')).toContainText('this session only')
  await expect(page.locator('#convert-image')).toBeEnabled()
})

test('Photo directs one image, saves its plan and replays it offline after reload', async ({ page }) => {
  const requests: import('../src/studio/contract.ts').Brief[] = []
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

test('a directed film keeps Mica and the chosen Look sand despite contrary suggestions', async ({ page }) => {
  await page.route('**/api/studio', route => route.fulfill({ json: {
    message: 'A quiet study.', shots: [],
    marks: [{ tool: 'micro', width: 8, pressure: 45, material: 'starry', points: [{ x: 40, y: 50 }] }],
    changes: [{ control: 'scout', value: 'false' }, { control: 'material', value: 'coral' }, { control: 'tray', value: 'oak' }],
    artist: { palette: 'full', detail: 50, contrast: 95, texture: 50, relief: 0, passes: 1,
      regions: [{ label: 'Shadow', x: 30, y: 50, radius: 8, order: 'early', material: 'basalt' }] },
  } }))
  await page.goto('/?physics=2d')
  await tab(page, 'stage')
  await page.locator('#material').selectOption('quartz')
  await tab(page, 'stage')
  await page.locator('#scout').uncheck()
  await loadLines(page)
  await page.locator('#convert-image').click()
  await expect(page.locator('#image-report')).toContainText('AI Director · Fine quartz', { timeout: 20000 })
  await expect(page.locator('#reuse-mono')).toBeHidden()
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).strokes
    .some((s: { material?: string }) => s.material))).toBe(false)
  await tab(page, 'stage')
  await expect(page.locator('#scout')).toBeChecked()
  await expect(page.locator('#machine')).toBeChecked()
  await expect(page.locator('#mechanism')).toHaveValue('pivot')
  await expect(page.locator('#material')).toHaveValue('quartz')
  await expect(page.locator('#tray')).toHaveValue('oak')
})

test('Claude with CLI default chooses the sand and Mica dials its light in before drawing', async ({ page }) => {
  await page.route('**/api/studio', route => route.fulfill({ json: {
    message: 'A red hero glows in garnet under a rose light.', shots: [], marks: [],
    changes: [{ control: 'material', value: 'garnet' }, { control: 'light-hue', value: '350' }, { control: 'light-tint', value: '60' }],
    artist: { palette: 'mono', detail: 50, contrast: 100, texture: 50, relief: 0, passes: 1, regions: [] },
  } }))
  await page.goto('/?physics=2d')
  await loadLines(page)
  await page.locator('#image-provider').selectOption('claude')
  await expect(page.locator('#image-model option:checked')).toHaveText('CLI default')
  const generation = page.waitForRequest('**/api/studio')
  await page.locator('#convert-image').click()
  const brief = (await generation).postDataJSON()
  expect(brief).toMatchObject({ provider: 'claude', intent: 'generate', attachment: 'photo' })
  expect(brief).not.toHaveProperty('model')
  await expect(page.locator('#image-report')).toContainText('AI Director · Garnet', { timeout: 20000 })
  await tab(page, 'stage')
  await expect(page.locator('#material')).toHaveValue('garnet')
  await expect(page.locator('#light-hue')).toHaveValue('350')
  await expect(page.locator('#light-cue')).toHaveValue('opening')
  await expect(page.locator('#cue-note')).toContainText('Before drawing, the arm turns')
})

test('an optional AI accent picks out the red detail and leaves the shadows in River sand', async ({ page }) => {
  await page.route('**/api/studio', route => route.fulfill({ json: {
    message: 'Reveal the red dot last.', changes: [], shots: [], marks: [],
    artist: { palette: 'full', detail: 50, contrast: 100, texture: 50, relief: 0, passes: 1,
      regions: [
        { label: 'Shadow', x: 41, y: 50, radius: 8, order: 'early', material: 'basalt' },
        { label: 'Red dot', x: 18, y: 50, radius: 6, order: 'late', material: 'garnet' },
      ] },
  } }))
  await page.goto('/?physics=2d')
  await loadLines(page, true)
  const palette = page.locator('#image-palette')
  await palette.selectOption('auto')
  await page.locator('#convert-image').click()
  await expect(page.locator('#image-report')).toContainText('River sand + Garnet', { timeout: 20000 })
  const sands = await page.evaluate(() => {
    const strokes = JSON.parse(localStorage.getItem('sand-lightbox.2')!).strokes
    return [...new Set(strokes.filter((s: { action: string }) => s.action === 'pour')
      .map((s: { material?: string }) => s.material ?? 'look'))]
  })
  expect(sands).toEqual(['look', 'garnet'])
  await page.locator('#image-mode').selectOption('classic')
  await expect(palette).toHaveValue('mono')
  await page.locator('#image-mode').selectOption('director')
  await expect(palette).toHaveValue('mono')
})

test('the director reviews rendered rushes of its plan and its revision applies as one undoable edit', async ({ page }) => {
  const requests: import('../src/studio/contract.ts').Brief[] = []
  const keep = { seconds: 1, motion: 'still', zoom: 100, light: 'keep', speed: 'natural', brightness: null, volume: null, orbit: null, stop: null, blend: null }
  await page.route('**/api/studio', route => {
    const request = route.request().postDataJSON()
    requests.push(request)
    if (request.attachment === 'review') return route.fulfill({ json: requests.length === 2 ? {
      verdict: 'revise', message: 'Mica is hard to read. Brighten the table.',
      notes: [{ frame: 2, note: 'The opening moves quickly.' }, { frame: null, note: 'The stripe reads well.' }],
      changes: [{ control: 'light-brightness', value: '80' }], marks: [], artist: null,
      shots: [{ ...keep, at: 0, angle: 'Keep', pip: 'celebrate', acting: null }],
    } : { verdict: 'keep', message: 'This works.', notes: [], changes: [], marks: [], artist: null, shots: [] } })
    return route.fulfill({ json: {
      message: 'Reveal the stripe last.',
      changes: [{ control: 'light-brightness', value: '70' }], marks: [],
      artist: { palette: 'duo', detail: 50, contrast: 95, texture: 50, relief: 0, passes: 1,
        regions: [{ label: 'Stripe', x: 30, y: 50, radius: 8, order: 'late' }] },
      shots: [{ ...keep, at: 40, seconds: 2, angle: 'Side', pip: null, acting: [
        { at: 30, seconds: 1, pause: 0.5, reaction: 'curious', gaze: 'sand', gesture: 'inspect', ears: 'perk', chirp: 'none' },
      ] }],
    } })
  })
  await page.goto('/?physics=2d')
  await loadLines(page)
  await page.locator('#image-brief').fill('Make Mica curious.')
  await expect(page.locator('#image-palette')).toHaveValue('mono')
  await page.locator('#convert-image').click()
  await expect(page.locator('#image-report')).toContainText('Story edits applied', { timeout: 20000 })
  expect(requests[0].question).toContain('Use the mono palette.')
  await expect(page.locator('#image-report')).toContainText('River sand')
  expect(JSON.parse(requests[0].scene).sands.coral).toMatch(/^#dd8777 · salmon pink/)
  // The review runs only on request.
  await expect(page.locator('#image-review')).toBeHidden()
  expect(requests).toHaveLength(1)
  await page.locator('#review-cut').click()
  await expect(page.locator('#image-review')).toBeVisible({ timeout: 40000 })
  await expect(page.locator('#image-report')).toContainText('The director proposes a revision')
  expect(requests.map(r => r.attachment)).toEqual(['photo', 'review'])
  const review = requests[1]
  expect(review.history).toEqual([])
  expect(review.image).toMatch(/^data:image\/jpeg;base64,/)
  expect(review.question).toContain('Make Mica curious.')
  const manifest = JSON.parse(review.scene).review
  const kinds = manifest.frames.map((f: { kind: string }) => f.kind)
  for (const kind of ['opening', 'first sand', 'pip', 'reveal', 'end']) expect(kinds).toContain(kind)
  expect(manifest.frames.length).toBeLessThanOrEqual(12)
  const pip = manifest.frames.find((f: { kind: string }) => f.kind === 'pip')
  expect(pip.label).toContain('curious')
  expect(pip.pip.widthPercent).toBeGreaterThan(0)
  expect(manifest.frames.at(-1).drawingVisiblePercent).toBeGreaterThan(50)
  expect(JSON.parse(review.scene).directorPlan).toBe('Reveal the stripe last.')
  await expect(page.locator('#review-verdict')).toHaveText('Revise')
  await expect(page.locator('#review-notes li')).toHaveText(['#2 · The opening moves quickly.', 'The stripe reads well.'])
  await expect(page.locator('#review-changes')).toContainText('light brightness → 80')
  await expect(page.locator('#review-sheet')).toHaveAttribute('src', /^data:image\/jpeg/)
  if (process.env.REVIEW_SHOT) await page.locator('#image-review').screenshot({ path: process.env.REVIEW_SHOT })
  // The editor returns to where it was after rendering the rushes.
  await expect(page.locator('#position')).toHaveValue('1')
  await expect(page.locator('#light-brightness')).toHaveValue('70')
  await page.locator('#review-apply').click()
  await expect(page.locator('#light-brightness')).toHaveValue('80')
  await expect(page.locator('#image-report')).toContainText('Revision applied')
  await expect(page.locator('#review-actions')).toBeHidden()
  const reactions = await page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).story.markers
    .map((m: { pip?: string }) => m.pip))
  expect(reactions[0]).toBe('celebrate')
  await page.locator('#undo').click()
  await expect(page.locator('#light-brightness')).toHaveValue('70')
  await page.locator('#review-cut').click()
  await expect(page.locator('#review-verdict')).toHaveText('Keep', { timeout: 40000 })
  await expect(page.locator('#review-actions')).toBeHidden()
  await expect(page.locator('#image-report')).toContainText('would keep this cut')
  expect(requests).toHaveLength(3)
})

test('Photo cancels generation and keeps the drawing when the provider is unavailable', async ({ page }) => {
  let requests = 0
  await page.route('**/api/studio', async route => {
    if (++requests === 1) return
    await route.fulfill({ status: 503, json: { error: 'Provider offline.' } })
  })
  await page.goto('/?physics=2d')
  await loadLines(page)
  await page.locator('#convert-image').click()
  await expect.poll(() => requests).toBe(1)
  await page.locator('#cancel-image').click()
  await expect(page.locator('#image-report')).toContainText('Cancelled')
  await page.locator('#convert-image').click()
  await expect(page.locator('#image-report')).toContainText('Provider offline.')
  await expect(page.locator('#drawing-name')).toHaveText('Bloom')
  await page.locator('#image-mode').selectOption('ai')
  // Local conversion keeps one Look sand unless a palette was chosen.
  await expect(page.locator('#image-palette')).toHaveValue('mono')
  await page.locator('#convert-image').click()
  await expect(page.locator('#image-report')).toContainText('Local AI ·', { timeout: 20000 })
  expect(requests).toBe(2)
})

test('free photo finder ranks results by Sand fit and tags saved photos in the library', async ({ page }) => {
  await page.goto('/?physics=2d')
  const [flatPng, crispPng] = await page.evaluate(() => {
    const draw = (paint: (c: CanvasRenderingContext2D) => void) => {
      const canvas = document.createElement('canvas')
      canvas.width = 150
      canvas.height = 100
      paint(canvas.getContext('2d')!)
      return canvas.toDataURL('image/png').split(',')[1]
    }
    const flat = draw((c) => {
      c.fillStyle = '#7c7c7c'
      c.fillRect(0, 0, 150, 100)
    })
    const crisp = draw((c) => {
      c.fillStyle = '#f2f2f2'
      c.fillRect(0, 0, 150, 100)
      c.fillStyle = '#121212'
      c.beginPath()
      c.arc(75, 55, 28, 0, Math.PI * 2)
      c.fill()
      c.fillRect(0, 78, 150, 22)
    })
    return [flat, crisp]
  })
  const flatBuf = Buffer.from(flatPng, 'base64')
  const crispBuf = Buffer.from(crispPng, 'base64')

  await page.route('**/api/sources/search', (route) =>
    route.fulfill({
      json: {
        warnings: [],
        items: [
          {
            id: 'px:flat',
            title: 'Flat Foggy Sky',
            author: 'Tester',
            license: 'Pixabay License',
            bank: 'pixabay',
            bankLabel: 'Pixabay',
            sourceUrl: 'https://example.org/flat',
            thumbUrl: 'https://example.org/flat.png',
            imageUrl: 'https://example.org/flat.png',
            width: 1500,
            height: 1000,
          },
          {
            id: 'px:crisp',
            title: 'Backlit Hill Silhouette',
            author: 'Tester',
            license: 'Pixabay License',
            bank: 'pixabay',
            bankLabel: 'Pixabay',
            sourceUrl: 'https://example.org/crisp',
            thumbUrl: 'https://example.org/crisp.png',
            imageUrl: 'https://example.org/crisp.png',
            width: 1500,
            height: 1000,
          },
        ],
      },
    }),
  )
  await page.route('**/api/sources/thumb*', (route) => {
    const isCrisp = route.request().url().includes('crisp')
    return route.fulfill({ contentType: 'image/png', body: isCrisp ? crispBuf : flatBuf })
  })
  await page.route('**/api/sources/fetch', (route) => {
    const { url } = route.request().postDataJSON() as { url: string }
    return route.fulfill({ contentType: 'image/png', body: url.includes('crisp') ? crispBuf : flatBuf })
  })

  await tab(page, 'photo')
  await page.locator('#photo-views button[data-view="find"]').click()
  await page.locator('#source-presets button[data-preset="silhouettes"]').click()
  const cards = page.locator('#source-results .source-card')
  await expect(cards).toHaveCount(2)
  // Live Sand-Fit ranking moves the high-contrast silhouette above the flat photo.
  await expect(cards.first()).toContainText('Backlit Hill Silhouette')
  await expect(cards.first()).toContainText(/Strong fit · \d+/)

  await cards.first().getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('#photo-list')).toContainText('Backlit Hill Silhouette')
  await expect(page.locator('#photo-list')).toContainText(/Strong fit · \d+/)
  await expect(page.locator('#photo-list')).toContainText('Pixabay · Pixabay License')

  // Opening a photo from a subject search starts AI Director with its reveal brief.
  await cards.first().locator('button.open').click()
  await expect(page.locator('#image-brief')).toHaveValue(/Lay the dark outline early/)
})

test('Drawings searches Pixabay line art and cartoons with their own suggestions', async ({ page }) => {
  await page.goto('/?physics=2d')
  const bodies: { query: string; bank: string; style?: string }[] = []
  await page.route('**/api/sources/search', (route) => {
    bodies.push(route.request().postDataJSON())
    return route.fulfill({ json: { warnings: [], items: [] } })
  })

  await tab(page, 'photo')
  await page.locator('#photo-views button[data-view="find"]').click()
  const style = page.locator('#source-style')
  const bank = page.locator('#source-bank')
  await expect(style.locator('[data-style="photo"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#source-presets')).toContainText('Wildlife')
  await expect(page.locator('#source-presets')).toContainText('Moonlight')

  await style.locator('[data-style="art"]').click()
  await expect(style.locator('[data-style="art"]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#source-presets')).toContainText('Colouring pages')
  await expect(page.locator('#source-presets')).toContainText('Night scenes')
  await expect(page.locator('#source-presets')).not.toContainText('Wildlife')
  await expect(bank).toBeDisabled()
  await expect(bank).toHaveValue('pixabay')

  await page.locator('#source-presets button[data-preset="colouring"]').click()
  await expect.poll(() => bodies.length).toBe(1)
  expect(bodies[0]).toMatchObject({ query: 'coloring page animal', bank: 'pixabay', style: 'art' })
  await expect(page.locator('#source-status')).toContainText('No matching drawings')

  // Typed words search drawings too, and Photos brings the bank back.
  await page.locator('#source-query').fill('cat line art')
  await page.locator('#source-search').click()
  await expect.poll(() => bodies.length).toBe(2)
  expect(bodies[1]).toMatchObject({ query: 'cat line art', style: 'art' })
  await style.locator('[data-style="photo"]').click()
  await expect.poll(() => bodies.length).toBe(3)
  expect(bodies[2]).toMatchObject({ query: 'cat line art', bank: 'all', style: 'photo' })
  await expect(bank).toBeEnabled()
})

test('Sand performance rehearses a single photo locally and reshapes it on the next picture', async ({ page }) => {
  test.setTimeout(60000)
  const requests: string[] = []
  page.on('request', request => {
    if (/\.onnx$|\/api\/studio$/.test(request.url())) requests.push(request.url())
  })
  await page.goto('/?physics=2d')
  const upload = async (r: number) => {
    const png = await page.evaluate(r => {
      const canvas = document.createElement('canvas')
      canvas.width = 680
      canvas.height = 462
      const c = canvas.getContext('2d')!
      c.fillStyle = '#232323'
      c.fillRect(0, 0, 680, 462)
      c.fillStyle = '#f7f7f7'
      c.beginPath()
      c.ellipse(280, 211, r, Math.min(r, 159), 0, 0, 2 * Math.PI)
      c.fill()
      return canvas.toDataURL().split(',')[1]
    }, r)
    await tab(page, 'photo')
    const picker = page.waitForEvent('filechooser')
    await page.locator('#choose-image').click()
    await (await picker).setFiles({ name: 'light-' + r + '.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
    await expect(page.locator('#image-name')).toContainText('light-' + r)
  }
  await upload(203)
  await page.locator('#image-mode').selectOption('performance')
  await expect(page.locator('#image-pace')).toHaveValue('90')
  await expect(page.locator('#image-palette')).toBeHidden()
  await expect(page.locator('#image-manual')).toBeHidden()
  await page.locator('#image-pace').selectOption('60')
  await page.locator('#convert-image').click()
  const report = page.locator('#image-report')
  await expect(report).toContainText('Sand performance ·', { timeout: 20000 })
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('sand-lightbox.2')!).strokes)
  const first = await saved()
  expect(first.at(-1).expression.gather).toBe(true)
  await page.locator('#append-image').click()
  await expect(report).toContainText('already matches', { timeout: 15000 })
  await page.locator('#close-image').click()
  await upload(100)
  await page.locator('#append-image').click()
  await expect(report).toContainText('Added scene 2 · Sand performance', { timeout: 20000 })
  const both = await saved()
  expect(both.slice(first.length).map((s: { tool: string }) => s.tool)).toEqual(['blend', 'palm'])
  expect(both.some((s: { action: string }) => s.action === 'lift')).toBe(false)
  expect(requests).toEqual([])
  await tab(page, 'draw')
  await page.locator('#undo').click()
  expect(await saved()).toEqual(first)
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

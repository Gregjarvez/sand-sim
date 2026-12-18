import { expect, test, type Page } from '@playwright/test'
import { readdir } from 'node:fs/promises'
import { emptyLibrary, library, storyboard } from './lightbox-ui.ts'

test.beforeEach(emptyLibrary)

const edit = (change: object) =>
  ({ do: 'add', id: null, after: null, title: null, prompt: null, direction: null, entrance: null, hold: null, text: null, ...change })
const scenes = (page: Page) => page.locator('#board-scenes .scene')
const next = (page: Page) => page.locator('#board-next')

// Two signs that differ by a few marks, or pictures full of fine detail.
const signs = (page: Page, detailed = false) => page.evaluate(detailed => [0, 1].map(i => {
  const canvas = document.createElement('canvas')
  canvas.width = detailed ? 900 : 300
  canvas.height = detailed ? 600 : 200
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, 900, 600)
  ctx.fillStyle = '#303030'
  if (detailed) for (let n = 0; n < 2600; n++) {
    const a = Math.sin((n + 1) * (i ? 12.9898 : 78.233)) * 43758.5453, b = Math.sin((n + 1) * 39.425 + i) * 24634.6345
    ctx.globalAlpha = 0.25 + 0.6 * Math.abs(a % 1)
    ctx.fillRect(900 * Math.abs(a % 1), 600 * Math.abs(b % 1), 4 + 30 * Math.abs(b * 7 % 1), 3 + 22 * Math.abs(a * 5 % 1))
  } else {
    ctx.fillRect(140, 60, 15, 80)
    ctx.fillRect(i ? 20 : 150, 85, 130, 30)
  }
  return canvas.toDataURL('image/jpeg')
}), detailed)
const upload = (images: string[], count = images.length, name = 'Frame') => Array.from({ length: count }, (_, i) => ({
  name: name + ' ' + (i + 1) + '.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(images[i % images.length].split(',')[1], 'base64'),
}))
async function open(page: Page, count = 0) {
  await page.addInitScript(() => {
    if (!localStorage.getItem('sand-lightbox.film.1'))
      localStorage.setItem('sand-lightbox.film.1', JSON.stringify({ camera: 'flat' }))
    if (!localStorage.getItem('sand-lightbox.2')) localStorage.setItem('sand-lightbox.2', '[]')
  })
  await page.goto('/?physics=2d')
  const images = await signs(page)
  await storyboard(page)
  if (count) {
    await page.locator('#board-files').setInputFiles(upload(images, count))
    await expect(scenes(page)).toHaveCount(count)
  }
  return images
}
const saved = (page: Page) => expect(page.locator('#board-saved')).toHaveText('Saved')

test('plan with AI, make the pictures, draw them in sand and find the film again', async ({ page }) => {
  await page.goto('/?physics=2d')
  const images = await signs(page)
  await expect(page.locator('#storyboard-open')).toBeEnabled()
  const initial = await page.locator('#drawing-name').innerText()
  const calls: { intent: string; question: string; image?: string; pictureModel?: string }[] = []
  await page.route('**/api/studio', route => {
    calls.push(route.request().postDataJSON())
    return route.fulfill({ json: calls.length === 1 ? { message: 'A sign changes its mind.', edits: [
      edit({ do: 'film', title: 'Turning', text: 'One sign, two directions.' }),
      edit({ id: 'a', title: 'East', prompt: 'A sign points right' }),
      edit({ id: 'b', title: 'West', prompt: 'Turns left', entrance: 'carry', hold: 5,
        direction: 'Keep the post. Clear the right side and finish with the new tip.' }),
    ] } : { image: images[calls.length - 2] } })
  })
  await page.keyboard.press('b')
  await page.locator('#home-idea').fill('A turning sign')
  await page.locator('#home-start').click()
  await expect(scenes(page)).toHaveCount(2)
  await expect(page.locator('#board-title')).toHaveValue('Turning')
  await expect(page.locator('#board-log')).toContainText('A sign changes its mind.')
  // Nothing is billed until the pictures are asked for.
  expect(calls.map(c => c.intent)).toEqual(['board'])
  await expect(next(page)).toHaveText('Create 2 images')
  await page.getByLabel('Scene 2 image description').fill('The same sign points left')
  await expect(page.locator('#board-images')).toHaveValue('nano-banana-3')
  await page.locator('#board-images').selectOption('flux-klein')
  await next(page).click()
  await expect(page.locator('#board-scenes .picture canvas')).toHaveCount(2)
  expect(calls.map(c => c.intent)).toEqual(['board', 'illustrate', 'illustrate'])
  expect(calls.slice(1).map(c => c.pictureModel)).toEqual(['flux-klein', 'flux-klein'])
  expect(calls[1].image).toBeUndefined()
  expect(calls[2].image).toMatch(/^data:image\/jpeg;base64,/)
  expect(calls[2].question).toBe('The same sign points left')
  await page.getByLabel('Transition to scene 2: Carry').click()
  await expect(page.locator('#scene-direction')).toHaveValue('Keep the post. Clear the right side and finish with the new tip.')
  await expect(page.locator('#scene-hold')).toHaveValue('5')

  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  const title = page.locator('#drawing-name')
  await expect(title).toHaveText('Turning')
  await expect(page.locator('#scene-list button')).toHaveCount(2)
  await expect(page.getByLabel('Scene 2 hold')).toHaveValue('5')
  await expect(page.locator('#format-chip')).toContainText('16:9')
  await page.locator('#undo').click()
  await expect(title).toHaveText(initial)

  // The film is in the Draw tab after a reload, and on its board.
  await page.reload()
  await page.locator('#film-shelf .composition button').click()
  await expect(title).toHaveText('Turning')
  await page.locator('#scenes-board').click()
  await expect(scenes(page)).toHaveCount(2)
  await expect(page.locator('#board-images')).toHaveValue('flux-klein')
  await expect(page.locator('.scene .in-sand')).toHaveCount(2)
  await expect(next(page)).toHaveText('Open film')
  await expect(page.locator('#board-log')).toContainText('A sign changes its mind.')
  // New names and pauses need no new drawing. New pictures do.
  await page.getByLabel('Scene 1 title').fill('Sunrise')
  await expect(next(page)).toHaveText('Open film')
  await next(page).click()
  await expect(page.getByLabel('Scene 1 name')).toHaveValue('Sunrise')
  await page.locator('#scenes-board').click()
  await page.getByLabel('Scene 2 title').press('Escape')
  await scenes(page).last().press('Delete')
  await expect(scenes(page)).toHaveCount(1)
  await expect(next(page)).toHaveText('Draw again')
  await expect(next(page)).toBeDisabled()
  await page.locator('#board-open-film').click()
  await expect(page.locator('#scene-list button')).toHaveCount(2)
})

test('a film too large for localStorage survives a reload behind its button', async ({ page }) => {
  await page.goto('/?physics=2d')
  const images = await signs(page, true)
  await storyboard(page)
  // Leave room for a small drawing only.
  await page.evaluate(() => localStorage.setItem('filler', 'x'.repeat(4_900_000)))
  await page.locator('#board-files').setInputFiles(upload(images, 6))
  await page.locator('#board-title').fill('Many marks')
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 80000 })
  await expect(page.locator('#saved')).toHaveText('Saved')
  expect(await page.evaluate(() => localStorage.getItem('sand-lightbox.2'))).toBe('{"overflow":true}')
  await page.reload()
  // The page opens on a light drawing and the film waits to be chosen.
  await expect(page.locator('#drawing-name')).toHaveText('Bloom')
  await page.locator('#last-film').click()
  await expect(page.locator('#drawing-name')).toHaveText('Many marks')
  await expect(page.locator('#scene-list button')).toHaveCount(6)
  // A small drawing goes back to localStorage.
  await page.locator('#bloom').click()
  await page.reload()
  await expect(page.locator('#drawing-name')).toHaveText('Bloom')
})


test('cards move freely, reorder on an arrow, and everything returns after a reload', async ({ page }) => {
  await open(page, 4)
  const card = (n: number) => scenes(page).nth(n - 1)
  const centre = async (locator: ReturnType<typeof card>) => {
    const box = (await locator.boundingBox())!
    return [box.x + box.width / 2, box.y + box.height / 2] as const
  }
  async function drag(from: readonly [number, number], to: readonly [number, number]) {
    await page.mouse.move(...from)
    await page.mouse.down()
    await page.mouse.move((from[0] + to[0]) / 2, (from[1] + to[1]) / 2, { steps: 4 })
    await page.mouse.move(...to, { steps: 4 })
    await page.mouse.up()
  }
  await drag(await centre(card(1).locator('header b')), await centre(page.getByLabel('Transition to scene 3: Auto')))
  await expect(page.getByLabel('Scene 2 title')).toHaveValue('Frame 1')
  await expect(page.getByLabel('Scene 1 title')).toHaveValue('Frame 2')
  await page.locator('#board-undo').click()
  await expect(page.getByLabel('Scene 1 title')).toHaveValue('Frame 1')
  await page.locator('#board-redo').click()
  await expect(page.getByLabel('Scene 1 title')).toHaveValue('Frame 2')
  await card(1).focus()
  await page.keyboard.press('Alt+ArrowRight')
  await expect(page.getByLabel('Scene 2 title')).toHaveValue('Frame 2')

  // Away from the arrows, a card stays where it is put.
  const before = (await card(4).boundingBox())!
  const from = await centre(card(4).locator('header b'))
  await drag(from, [from[0] + 330, from[1] + 20])
  const after = (await card(4).boundingBox())!
  expect(Math.abs(after.x - before.x - 330)).toBeLessThan(3)
  await expect(page.getByLabel('Scene 4 title')).toHaveValue('Frame 4')

  await page.getByLabel('Transition to scene 2: Auto').click()
  await page.locator('#scene-entrance').selectOption('isolate')
  await page.locator('#scene-radius').fill('22')
  await page.getByLabel('Insert scene after scene 2').click({ force: true })
  await page.getByLabel('Scene 3 image description').fill('In between')
  await page.locator('#board-canvas').dblclick({ position: { x: 12, y: 500 } })
  await page.keyboard.type('Keep it quiet')
  await saved(page)
  await page.reload()
  await expect(scenes(page)).toHaveCount(5)
  await expect(page.getByLabel('Scene 3 image description')).toHaveValue('In between')
  await expect(page.getByLabel('Note', { exact: true })).toHaveValue('Keep it quiet')
  await expect(page.locator('#board-scenes .picture canvas')).toHaveCount(4)
  await page.getByLabel('Transition to scene 2: Keep part').click()
  await expect(page.locator('#scene-radius')).toHaveValue('22')
})


test('the library keeps several compositions, copies and deletes them, and follows the address', async ({ page }) => {
  await open(page, 2)
  await page.locator('#board-title').fill('First film')
  await saved(page)
  await page.locator('#board-home-link').click()
  const tiles = page.locator('#home-list .composition')
  await expect(tiles).toHaveCount(1)
  // An unused board leaves nothing behind.
  await page.locator('#home-blank').click()
  await expect(page.locator('#board-canvas')).toBeVisible()
  await page.goBack()
  await expect(tiles).toHaveCount(1)
  await page.getByRole('button', { name: 'Duplicate “First film”' }).click()
  await expect(tiles).toHaveCount(2)
  await tiles.filter({ hasText: 'First film copy' }).locator('.open').click()
  await expect(page.locator('#board-scenes .picture canvas')).toHaveCount(2)
  await page.goBack()
  await expect(tiles).toHaveCount(2)
  page.once('dialog', dialog => dialog.accept())
  await page.getByRole('button', { name: 'Delete “First film”' }).click()
  await expect(tiles).toHaveCount(1)
  await tiles.locator('.open').click()
  await expect(page.locator('#board-scenes .picture canvas')).toHaveCount(2)
  await page.locator('#board-back').click()
  await expect(page.locator('#storyboard')).toBeHidden()
  expect(new URL(page.url()).hash).toBe('')
})


test('pictures are files on the server, so another browser opens the same library', async ({ page, browser }) => {
  await open(page, 2)
  await page.locator('#board-title').fill('Shared film')
  await saved(page)
  const [id] = await readdir(library)
  const files = await readdir(library + '/' + id + '/pictures')
  expect(files).toHaveLength(2)
  for (const file of files) expect(file).toMatch(/\.jpg$/)
  const context = await browser.newContext()
  const other = await context.newPage()
  const served: string[] = []
  other.on('response', response => { if (response.url().includes('/pictures/')) served.push(response.headers()['content-type']) })
  await other.goto('/?physics=2d#storyboard/' + id)
  await expect(other.locator('#board-title')).toHaveValue('Shared film')
  await expect(other.locator('#board-scenes .picture canvas')).toHaveCount(2)
  expect(served).toEqual(['image/jpeg', 'image/jpeg'])
  // A served picture can still be drawn in sand and saved as a file.
  await other.getByRole('button', { name: 'Scene settings' }).first().click()
  const download = other.waitForEvent('download')
  await other.locator('#scene-crop summary').click()
  await other.locator('#scene-save').click()
  expect((await download).suggestedFilename()).toBe('1-Frame 1.jpg')
  await next(other).click()
  await expect(other.locator('#drawing-name')).toHaveText('Shared film', { timeout: 45000 })
  await context.close()
})


test('a storyboard reveal has the same light and banks as a full replay of its marks', async ({ page }) => {
  await page.route('**/blank', route => route.fulfill({ contentType: 'text/html', body: '' }))
  await page.goto('/blank')
  const same = await page.evaluate(async () => {
    const src = '/src/'
    const { riverProof, sand, width, height }: typeof import('../src/sand/sand.ts') = await import(src + 'sand/sand.ts')
    const { artist }: typeof import('../src/drawing/artist.ts') = await import(src + 'drawing/artist.ts')
    const { warmLight }: typeof import('../src/sand/backlight.ts') = await import(src + 'sand/backlight.ts')
    const { grains, bareSeed, applyContact }: typeof import('../src/sand/grains.ts') = await import(src + 'sand/grains.ts')
    const { gestures }: typeof import('../src/tools/gesture.ts') = await import(src + 'tools/gesture.ts')
    const source = grains(width, height, bareSeed())
    const played = sand(bareSeed()), proof = riverProof()
    const read = (canvas: HTMLCanvasElement) => canvas.getContext('2d')!.getImageData(0, 0, width, height).data
    try {
      const result: boolean[] = []
      for (const mark of [
        artist('cast', [[180, 250], [740, 475], [1030, 210]], 127),
        artist('gather', [[250, 180], [650, 470], [920, 200]], 108, { skew: -0.5, pressure: 1 }),
        artist('carve', [[865, 140], [975, 300]], 15, { pressure: 1 }),
      ]) {
        const samples = gestures([mark]).samples
        for (const [i, step] of samples.entries()) {
          applyContact(source, step, samples[i - 1] ?? step)
          applyContact(played, step, samples[i - 1] ?? step)
        }
        const { coverage, loads } = source
        const planned = read(proof.render(structuredClone({ coverage, loads })))
        played.paint('river', warmLight, 0)
        const actual = read(played.canvas)
        result.push(actual.every((v, i) => planned[i] === v))
      }
      return result
    } finally {
      played.dispose()
      proof.dispose()
    }
  })
  expect(same).toEqual([true, true, true])
})

const signRepair = {
  message: 'The tip blends into the background.',
  revision: { contrast: 125, regions: [{ x: 84, y: 43, radius: 10 }], marks: [
    { tool: 'precision', width: 28, pressure: 92, points: [{ x: 83, y: 34 }, { x: 95, y: 50 }, { x: 83, y: 66 }] },
  ] },
}


test('rehearsal saves the better sand for each scene and its replay matches the chosen Jev frames', async ({ page }) => {
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: true } }))
  const frames: { required: string; image: string }[] = []
  const feedback: string[] = []
  await page.route('**/api/studio/jev', route => {
    frames.push(route.request().postDataJSON())
    return route.fulfill({ json: { kind: 'scene', subject: [0.29, 0.95, 0.42, 0.23][frames.length - 1] } })
  })
  await page.route('**/api/studio', route => {
    const q = route.request().postDataJSON()
    expect(q).toMatchObject({ attachment: 'review', frameOnly: true, repair: 'storyboard', history: [] })
    expect(JSON.parse(q.scene).review.drawing).toEqual({ contrast: 110, regions: [], marks: [] })
    feedback.push(q.image)
    return route.fulfill({ json: signRepair })
  })
  await open(page, 2)
  await page.getByLabel('Scene 1 image description').fill('East')
  await page.getByLabel('Scene 2 image description').fill('West')
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  expect(frames.map(f => f.required)).toEqual(['East', 'East', 'West', 'West'])
  expect(new Set(frames.map(f => f.image)).size).toBe(4)
  expect(feedback).toEqual([frames[0].image, frames[2].image])
  const replay = await page.evaluate(async images => {
    const src = '/src/'
    const { readFilm, listCompositions }: typeof import('../src/storyboard/compositions.ts') = await import(src + 'storyboard/compositions.ts')
    const { thumbnail }: typeof import('../src/ai/client.ts') = await import(src + 'ai/client.ts')
    const { poster }: typeof import('../src/storyboard/pictures.ts') = await import(src + 'storyboard/pictures.ts')
    const { scenes }: typeof import('../src/story/composition.ts') = await import(src + 'story/composition.ts')
    const { sand }: typeof import('../src/sand/sand.ts') = await import(src + 'sand/sand.ts')
    const { warmLight }: typeof import('../src/sand/backlight.ts') = await import(src + 'sand/backlight.ts')
    const { bareSeed, applyContact }: typeof import('../src/sand/grains.ts') = await import(src + 'sand/grains.ts')
    const { gestures }: typeof import('../src/tools/gesture.ts') = await import(src + 'tools/gesture.ts')
    const film = (await readFilm((await listCompositions())[0].id))!
    const bed = sand(bareSeed())
    const canvas = document.createElement('canvas')
    canvas.width = 680
    canvas.height = 462
    let start = 0
    try {
      return scenes(film.strokes).map(({ end }, i) => {
        const { samples } = gestures(film.strokes.slice(start, end + 1))
        start = end + 1
        samples.forEach((s, j) => applyContact(bed, s, samples[j - 1]))
        bed.paint('river', warmLight, 0)
        canvas.getContext('2d')!.drawImage(bed.canvas, 0, 0, canvas.width, canvas.height)
        return { frame: images.indexOf(thumbnail(canvas)), poster: Object.values(film.sand!)[i].image === poster(canvas) }
      })
    } finally {
      bed.dispose()
    }
  }, frames.map(f => f.image))
  expect(replay).toEqual([{ frame: 1, poster: true }, { frame: 2, poster: true }])
  await page.locator('#scenes-board').click()
  await expect(page.locator('.in-sand').first()).toHaveAttribute('title', /Jev passed · 29% → 95% · Redrawn/)
  await expect(page.locator('.in-sand').last()).toHaveAttribute('title', /Jev flagged · 42% · Kept original \(redraw 23%\)/)
  await page.locator('#board-tab-film').click()
  await expect(page.locator('#board-jev')).toContainText('may redraw a scene once')
  await page.locator('#board-recheck').click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  expect(frames).toHaveLength(4)
  expect(feedback).toHaveLength(2)
})


test('a drawn film is cut on its board, saved beside its sand and shared with the Lightbox', async ({ page }) => {
  await open(page, 2)
  await saved(page)
  await expect(page.locator('#board-mode')).toBeHidden()
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  await page.locator('#scenes-board').click()
  await page.locator('#mode-cut').click()
  const rows = page.locator('.scene-row'), cells = page.locator('.strip .cell')
  await expect(rows).toHaveCount(2)
  await expect(page.locator('#sheet-count')).toHaveText('Automatic cut')
  // The film itself is the preview.
  await expect(page.locator('#board-cut .frame canvas')).toBeVisible()
  const count = await cells.count()
  // Another angle, then a longer hold, each one step of undo.
  const artwork = rows.first().locator('.cell[aria-label^="Artwork"]').first()
  await artwork.click()
  await page.locator('.bench [data-angle=Low]').click()
  await expect(page.locator('#sheet-count')).toHaveText('1 change')
  await expect(page.locator('.bench [data-angle=Low]')).toHaveAttribute('aria-pressed', 'true')
  const held = rows.first().locator('.held')
  const before = Number((await held.innerText()).match(/\d+/)![0])
  const kept = page.waitForResponse(r => r.url().endsWith('/cut') && r.request().method() === 'PUT' && r.request().postDataJSON().holds[0] === before + 2)
  await rows.first().getByRole('button', { name: 'Longer hold' }).click()
  await expect(held).toHaveText(`Hold ${before + 1}s`)
  await page.keyboard.press('Meta+z')
  await expect(held).toHaveText(`Hold ${before}s`)
  await page.locator('#cut-redo').click()
  await rows.first().getByRole('button', { name: 'Longer hold' }).click()
  await expect(held).toHaveText(`Hold ${before + 2}s`)
  await expect(page.locator('.cell[aria-label^="Low"]')).toHaveCount(1)
  expect((await kept).ok()).toBe(true)
  // Escape closes the shot, then the cut. The board has the new hold.
  await page.locator('.cell[aria-label^="Low"]').click()
  await expect(page.locator('.bench')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('.bench')).toBeHidden()
  await page.keyboard.press('Escape')
  await expect(page.locator('#board-canvas')).toBeVisible()
  await scenes(page).first().click({ position: { x: 150, y: 100 } })
  await page.locator('#board-tab-scene').click()
  await expect(page.locator('#scene-hold')).toHaveValue(String(before + 2))
  await saved(page)
  // Everything is there in a browser that never had the film.
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.locator('#mode-cut').click()
  await expect(page.locator('.cell[aria-label^="Low"]')).toHaveCount(1)
  await expect(rows.first().locator('.held')).toHaveText(`Hold ${before + 2}s`)
  await expect(cells).toHaveCount(count)
  // Leave a scene out, and find the same cut in the Lightbox.
  await rows.first().getByRole('button', { name: 'Cut this scene out' }).click()
  await expect(rows.first()).toHaveClass(/off/)
  await page.locator('#cut-open').click()
  await expect(page.locator('#storyboard')).toBeHidden()
  await expect(page.locator('.film .frame canvas')).toBeVisible()
  await expect(page.locator('.lane.scenes .scar')).toHaveCount(1)
  await expect(page.locator('.lane.scenes .sc')).toHaveCount(1)
})

test('Mica Orbit draws a local film through the worker and reopens its saved scenes', async ({ page }) => {
  await open(page, 2)
  await page.locator('#board-tab-film').click()
  await page.locator('#board-method').selectOption('orbit')
  await page.locator('#board-pace').selectOption('30')
  await saved(page)
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  await expect(page.locator('#scene-list button')).toHaveCount(2)
  await page.locator('#scenes-board').click()
  await page.reload()
  await expect(next(page)).toHaveText('Open film')
  await expect(page.locator('#board-method')).toHaveValue('orbit')
  await expect(page.locator('.scene .in-sand')).toHaveCount(2)
  await next(page).click()
  await expect(page.locator('#scene-list button')).toHaveCount(2)

  // Simulate a pre-Orbit selection and film key without changing the recorded strokes.
  await page.locator('#scenes-board').click()
  await page.route('**/api/compositions/*/{board,film}', async route => {
    if (route.request().method() !== 'GET') return route.continue()
    const response = await route.fetch()
    const data = await response.json()
    if (route.request().url().endsWith('/board')) data.method = 'fidelity'
    else data.key = data.key.replace('"orbit"', '"fidelity"')
    await route.fulfill({ response, json: data })
  })
  await page.reload()
  await expect(page.locator('#board-saved-drawing')).toContainText('Fidelity')
  await expect(page.locator('#board-method')).toHaveValue('orbit')
  await page.locator('#board-open-film').click()
  await expect(page.locator('#storyboard')).toBeHidden()
  await expect(page.locator('#scene-list button')).toHaveCount(2)
})

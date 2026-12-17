import { expect, test, type Page } from '@playwright/test'
import { readFile, readdir } from 'node:fs/promises'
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

test('a film too large for localStorage survives a reload', async ({ page }) => {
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
  await expect(page.locator('#drawing-name')).toHaveText('Many marks')
  await expect(page.locator('#scene-list button')).toHaveCount(6)
  // A small drawing goes back to localStorage.
  await page.locator('#bloom').click()
  await page.reload()
  await expect(page.locator('#drawing-name')).toHaveText('Bloom')
})

test('the scene length sets how much is drawn, at natural speed with sound', async ({ page }) => {
  await page.goto('/?physics=2d')
  const images = await signs(page, true)
  await storyboard(page)
  await page.locator('#board-files').setInputFiles(upload(images))
  await expect(scenes(page)).toHaveCount(2)
  await page.locator('#board-tab-film').click()
  await expect(page.locator('#board-pace')).toHaveValue('90')
  await expect(page.locator('#board-pace-note')).toContainText('About 4 min in all')
  await page.locator('#board-pace').selectOption('30')
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 60000 })
  await expect(page.locator('#listen')).toBeEnabled()
  const [, minutes] = (await page.locator('#clock').innerText()).match(/\/ (\d+):/)!
  expect(Number(minutes)).toBeLessThan(3)
  // Another length is another drawing. The finished one stays available.
  await page.locator('#scenes-board').click()
  await page.locator('#board-tab-film').click()
  await expect(page.locator('#board-pace')).toHaveValue('30')
  await expect(page.locator('#board-open-film')).toBeHidden()
  const savedDrawing = page.locator('#board-saved-drawing')
  await expect(savedDrawing).toHaveText('Saved film · Classic · 30 s per scene')
  await expect(page.locator('#board-jev')).toBeHidden()
  await expect(page.locator('#board-recheck')).toBeHidden()
  await page.locator('#board-pace').selectOption('120')
  await page.locator('#board-method').selectOption('local')
  await expect(next(page)).toHaveText('Draw again')
  await expect(page.locator('#board-open-film')).toBeVisible()
  await expect(savedDrawing).toHaveText('Saved film · Classic · 30 s per scene')
})

test('AI edits land on the board as one undoable step and keep the pictures', async ({ page }) => {
  await open(page, 3)
  const calls: { question: string; scene: string; image?: string; history: unknown[] }[] = []
  await page.route('**/api/studio', route => {
    calls.push(route.request().postDataJSON())
    const board = JSON.parse(calls.at(-1)!.scene)
    if (calls.length === 2) return route.fulfill({ status: 502, json: { error: 'No valid reply' } })
    return route.fulfill({ json: { message: 'Moved it up and left an idea.', edits: [
      edit({ do: 'change', id: board.selected, title: 'Bolder', prompt: 'One big sign' }),
      edit({ do: 'move', id: board.selected, after: 'start' }),
      edit({ do: 'note', text: 'What if it spins?' }),
    ] } })
  })
  await scenes(page).nth(2).locator('header b').click()
  await expect(page.locator('#board-about')).toContainText('Scene 3')
  await page.locator('#board-message').fill('Make this open the film')
  await page.keyboard.press('Enter')
  await expect(page.getByLabel('Scene 1 title')).toHaveValue('Bolder')
  await expect(page.getByLabel('Note from Studio AI')).toHaveValue('What if it spins?')
  await expect(page.locator('#board-scenes .picture canvas')).toHaveCount(3)
  expect(calls[0].image).toMatch(/^data:image\/jpeg;base64,/)
  await page.getByRole('button', { name: 'Undo these changes' }).click()
  await expect(page.getByLabel('Scene 1 title')).toHaveValue('Frame 1')
  await expect(page.locator('.sticky')).toHaveCount(0)
  await page.locator('#board-redo').click()
  await expect(page.getByLabel('Scene 1 title')).toHaveValue('Bolder')
  // A failed message gives your words back. Pictures can stay private.
  await page.locator('#board-look').uncheck()
  await page.locator('#board-message').fill('And again')
  await page.locator('#board-send').click()
  await expect(page.locator('#board-chat-state')).toHaveText('No valid reply')
  await expect(page.locator('#board-message')).toHaveValue('And again')
  await expect(page.locator('#board-log .user')).toHaveCount(1)
  expect(calls[1].image).toBeUndefined()
  expect(calls[1].history).toHaveLength(2)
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

test('your own pictures need no AI, and cancelling leaves the lightbox alone', async ({ page }) => {
  await open(page, 2)
  const initial = await page.locator('#drawing-name').innerText()
  let requests = 0
  page.on('request', request => { if (request.url().endsWith('/api/studio')) requests++ })
  await page.getByRole('button', { name: 'Scene settings' }).last().click()
  await page.locator('#scene-crop summary').click()
  await page.locator('#scene-zoom').fill('120')
  await next(page).click()
  await page.locator('#board-cancel').click()
  await expect(page.locator('#board-status')).toContainText('Cancelled')
  await expect(next(page)).toHaveText('Draw in sand')
  await page.locator('#board-back').click()
  await expect(page.locator('#drawing-name')).toHaveText(initial)
  await expect(page.locator('#film-shelf .composition')).toHaveCount(0)
  expect(requests).toBe(0)
})

test('a failed picture keeps the others and the next try only makes what is missing', async ({ page }) => {
  const images = await open(page)
  let calls = 0
  await page.route('**/api/studio', route => {
    calls++
    return calls === 2 ? route.fulfill({ status: 502, json: { error: 'Image request failed' } })
      : route.fulfill({ json: { image: images[calls === 1 ? 0 : 1] } })
  })
  for (const text of ['Right', 'Left']) {
    await page.locator('#board-add').click()
    await page.keyboard.type(text)
  }
  await next(page).click()
  await expect(page.locator('#board-status')).toContainText('Image request failed')
  await expect(page.locator('#board-scenes .picture canvas')).toHaveCount(1)
  await expect(next(page)).toHaveText('Create 1 image')
  await next(page).click()
  await expect(page.locator('#board-scenes .picture canvas')).toHaveCount(2)
  expect(calls).toBe(3)
  await page.getByLabel('Scene 1 image description').fill('Right, at night')
  await expect(scenes(page).first()).toContainText('Outdated')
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

test('the single draft of earlier versions moves into the library', async ({ page }) => {
  await page.goto('/mark.svg')
  await page.evaluate(() => new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('sand-storyboard', 1)
    request.onerror = () => reject(request.error)
    request.onupgradeneeded = () => request.result.createObjectStore('drafts')
    request.onsuccess = () => {
      const tx = request.result.transaction('drafts', 'readwrite')
      const image = 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="30" height="20"><rect width="9" height="9"/></svg>'
      tx.objectStore('drafts').put({ title: 'Old draft', idea: 'A brief', method: 'local', imageProvider: 'openai', frames: [
        { title: 'One', prompt: 'First', x: 50, y: 50, zoom: 130, image },
        { title: 'Two', prompt: 'Second', x: 50, y: 50, zoom: 100, entrance: 'clear', hold: 5 },
      ] }, 'current')
      tx.oncomplete = () => { request.result.close(); resolve() }
    }
  }))
  await page.goto('/?physics=2d#storyboard')
  await page.locator('#home-list .open').click()
  await expect(page.locator('#board-title')).toHaveValue('Old draft')
  await expect(page.locator('#board-scenes .picture canvas')).toHaveCount(1)
  await expect(page.getByLabel('Transition to scene 2: Clear')).toBeVisible()
  await page.locator('#board-tab-film').click()
  await expect(page.locator('#board-idea')).toHaveValue('A brief')
  await expect(page.locator('#board-method')).toHaveValue('local')
  await expect(page.locator('#board-images')).toHaveValue('gpt-image-sunburst')
  await page.reload()
  await page.locator('#board-home-link').click()
  await expect(page.locator('#home-list .composition')).toHaveCount(1)
})

test('the AI Director sees continuity, respects the cards and resumes after an error', async ({ page }) => {
  await open(page, 2)
  const previews: string[] = []
  const corrections: string[] = []
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: true } }))
  await page.route('**/api/studio/jev', route => {
    previews.push(route.request().postDataJSON().image)
    return route.fulfill({ json: { kind: 'scene', subject: previews.length === 1 ? 0.26 : 0.94 } })
  })
  const calls: { image: string; scene: string; intent: string }[] = []
  await page.route('**/api/studio', route => {
    const q = route.request().postDataJSON()
    if (q.repair) {
      const { review } = JSON.parse(q.scene)
      expect(review.sheet).toContain('Left: fitted target')
      expect(review.drawing).toMatchObject({ regions: [{ x: 50, y: 45, radius: 10 }], note: 'Finish the sign last.' })
      corrections.push(q.image)
      return route.fulfill({ json: signRepair })
    }
    calls.push(q)
    if (calls.length === 2) return route.fulfill({ status: 502, json: { error: 'Try again' } })
    return route.fulfill({ json: {
      artist: { detail: 45, contrast: 110, texture: 40, relief: 0, passes: 1, regions: [
        { label: 'Sign', order: 'late', x: 50, y: 45, radius: 10, material: null },
      ] },
      marks: [], transition: 'carry', subject: { x: 50, y: 50, radius: 12 }, hold: 4, note: 'Finish the sign last.',
      shots: [{ phase: 'drawing', at: 25, seconds: 2, angle: 'Above', motion: 'push', zoom: 100,
        light: 'amber', speed: 'natural', brightness: null, volume: null, orbit: null, stop: null,
        blend: null, acting: null, pip: 'curious' }],
    } })
  })
  await page.locator('#board-tab-film').click()
  await page.locator('#board-method').selectOption('director')
  await page.getByLabel('Transition to scene 2: Auto').click()
  await page.locator('#scene-direction').fill('Reveal the sign last')
  await page.locator('#scene-entrance').selectOption('clear')
  await page.locator('#scene-hold').selectOption('6')
  await next(page).click()
  await expect(page.locator('#board-status')).toContainText('Try again', { timeout: 45000 })
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  expect(calls.map(c => c.intent)).toEqual(['direct', 'direct', 'direct'])
  expect(calls[2]).toEqual(calls[1])
  expect(calls[1].image).not.toEqual(calls[0].image)
  expect(previews).toHaveLength(3)
  expect(corrections).toHaveLength(1)
  // The second scene's top-right panel must carry the accepted sand.
  const closest = await page.evaluate(async ({ sheet, previews, comparison }) => {
    async function panel(url: string, x: number, y: number, w: number, h: number) {
      const image = new Image()
      image.src = url
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = 96
      canvas.height = 65
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, x, y, w, h, 0, 0, canvas.width, canvas.height)
      return ctx.getImageData(0, 0, canvas.width, canvas.height).data
    }
    const candidates = await Promise.all(previews.slice(0, 2).map(url => panel(url, 0, 0, 680, 462)))
    const nearest = (frame: Uint8ClampedArray) => {
      const [first, second] = candidates.map(p => p.reduce((sum, n, i) => sum + Math.abs(n - frame[i]), 0))
      return first < second ? 0 : 1
    }
    return [nearest(await panel(comparison, 384, 0, 384, 261)), nearest(await panel(sheet, 384, 0, 384, 261))]
  }, { sheet: calls[1].image, previews, comparison: corrections[0] })
  expect(closest).toEqual([0, 1])
  expect(JSON.parse(calls[1].scene)).toMatchObject({ direction: 'Reveal the sign last', previous: { hold: 4 }, entrance: 'clear' })
  await expect(page.getByLabel('Scene 1 hold')).toHaveValue('4')
  await expect(page.getByLabel('Scene 2 hold')).toHaveValue('6')
})

test('a 24-scene board draws while you keep working, then waits for you', async ({ page }) => {
  await open(page, 24)
  await expect(page.locator('#board-add')).toBeDisabled()
  await next(page).click()
  await page.getByLabel('Scene 24 title').fill('New ending')
  await expect(page.locator('#board-status')).toContainText('drawn and saved', { timeout: 80000 })
  await expect(page.locator('#storyboard')).toBeVisible()
  await expect(page.locator('.scene .in-sand')).toHaveCount(24)
  await next(page).click()
  await expect(page.locator('#scene-list button')).toHaveCount(24)
  await expect(page.getByLabel('Scene 24 name')).toHaveValue('New ending')
})

test('a film built by hand can be kept in the library', async ({ page }) => {
  await page.goto('/?physics=2d')
  await page.locator('#performance').click()
  await expect(page.locator('#scenes-board')).toBeHidden()
  await page.locator('#keep-film').click()
  await expect(page.locator('#film-shelf .composition')).toContainText('The Last Light')
  await page.locator('#bloom').click()
  await page.locator('#film-shelf .composition button').click()
  await expect(page.locator('#drawing-name')).toHaveText('The Last Light')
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

test('a save that fails says so and goes through when the server is back', async ({ page }) => {
  await open(page, 1)
  await saved(page)
  await page.route('**/api/compositions/**', route => route.abort())
  await page.locator('#board-title').fill('Kept')
  await expect(page.locator('#board-saved')).toContainText('Not saved')
  await page.unroute('**/api/compositions/**')
  await saved(page)
  await page.reload()
  await expect(page.locator('#board-title')).toHaveValue('Kept')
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

test('rehearsal automatically checks the simulated tray and refers only flagged scenes', async ({ page }) => {
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: true } }))
  const frames: string[] = []
  const reviews: string[] = []
  await page.route('**/api/studio/jev', async route => {
    const q = route.request().postDataJSON()
    expect(q.kind).toBe('scene')
    expect(q.required).toBe(frames.length ? 'A sign pointing left' : 'A sign pointing right')
    frames.push(q.image)
    return route.fulfill({ json: { kind: 'scene', subject: frames.length === 1 ? 0.91 : 0.35 } })
  })
  await page.route('**/api/studio', route => {
    const q = route.request().postDataJSON()
    expect(q.attachment).toBe('review')
    expect(q.frameOnly).toBe(true)
    reviews.push(q.image)
    return route.fulfill({ json: { message: 'Check the left edge.' } })
  })
  const originals = await open(page, 2)
  await page.getByLabel('Scene 1 image description').fill('A sign pointing right')
  await page.getByLabel('Scene 2 image description').fill('A sign pointing left')
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  expect(frames).toHaveLength(2)
  expect(frames[0]).not.toBe(frames[1])
  expect(frames.some(frame => originals.includes(frame))).toBe(false)
  expect(reviews).toEqual([frames[1]])
  await page.locator('#scenes-board').click()
  await expect(page.locator('.in-sand').first()).toHaveAttribute('title', /Jev passed/)
  await expect(page.locator('.in-sand').last()).toHaveAttribute('title', /Jev flagged.*Check the left edge/)
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden()
  expect(frames).toHaveLength(2)
})

const signRepair = {
  message: 'The tip blends into the background.',
  revision: { contrast: 125, regions: [{ x: 84, y: 43, radius: 10 }], marks: [
    { tool: 'precision', width: 28, pressure: 92, points: [{ x: 83, y: 34 }, { x: 95, y: 50 }, { x: 83, y: 66 }] },
  ] },
}

test('Local AI sends only sand previews for correction and skips a duplicate Jev reading for identical sand', async ({ page }) => {
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: true } }))
  const frames: string[] = []
  const referrals: string[] = []
  await page.route('**/api/studio/jev', route => {
    frames.push(route.request().postDataJSON().image)
    return route.fulfill({ json: { kind: 'scene', subject: frames.length < 3 ? 0.35 : 0.9 } })
  })
  await page.route('**/api/studio', route => {
    const q = route.request().postDataJSON()
    expect(q.repair).toBe('storyboard')
    expect(JSON.parse(q.scene).review.sheet).toBe('One rendered sand drawing')
    referrals.push(q.image)
    return route.fulfill({ json: referrals.length === 1
      ? { message: 'Keep the existing detail.', revision: { contrast: 110, regions: [], marks: [] } } : signRepair })
  })
  const sources = await open(page, 2)
  await page.locator('#board-tab-film').click()
  await page.locator('#board-method').selectOption('local')
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  expect(frames).toHaveLength(3)
  expect(frames.some(image => sources.includes(image))).toBe(false)
  expect(referrals).toEqual(frames.slice(0, 2))
  await page.locator('#scenes-board').click()
  await expect(page.locator('.in-sand').first()).toHaveAttribute('title', /Drawing unchanged/)
  await expect(page.locator('.in-sand').last()).toHaveAttribute('title', /Jev passed · 35% → 90%/)
})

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

test('an outage during an explicit recheck leaves the previously saved film intact', async ({ page }) => {
  let enabled = false
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: enabled } }))
  let reads = 0
  await page.route('**/api/studio/jev', route => ++reads === 1
    ? route.fulfill({ json: { kind: 'scene', subject: 0.9 } })
    : route.fulfill({ status: 502, json: { error: 'Unavailable' } }))
  await open(page, 2)
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  const path = library + '/' + (await readdir(library))[0] + '/film.json'
  const before = await readFile(path, 'utf8')
  enabled = true
  await page.reload()
  await page.locator('#scenes-board').click()
  await page.locator('#board-tab-film').click()
  await page.locator('#board-recheck').click()
  await expect(page.locator('#board-status')).toContainText('Your saved film is unchanged.', { timeout: 45000 })
  expect(reads).toBe(2)
  expect(await readFile(path, 'utf8')).toEqual(before)
  await expect(page.locator('.in-sand').first()).not.toHaveAttribute('title', /Jev/)
  await expect(next(page)).toHaveText('Open film')
})

test('cancelling a recheck discards the trial and retry reuses successful readings and advice', async ({ page }) => {
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: true } }))
  const frames: string[] = []
  let reviews = 0
  await page.route('**/api/studio/jev', async route => {
    frames.push(route.request().postDataJSON().image)
    if (frames.length === 2) {
      await page.locator('#board-cancel').click()
      return route.abort()
    }
    return route.fulfill({ json: { kind: 'scene', subject: frames.length === 1 ? 0.21 : 0.92 } })
  })
  await page.route('**/api/studio', route => {
    reviews++
    return route.fulfill({ json: signRepair })
  })
  await open(page, 2)
  await next(page).click()
  await expect(page.locator('#board-status')).toContainText('Cancelled', { timeout: 30000 })
  await expect(page.locator('.in-sand')).toHaveCount(0)
  await expect(next(page)).toHaveText('Draw in sand')
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  expect(reviews).toBe(1)
  expect(frames).toHaveLength(4)
  expect(frames[1]).toEqual(frames[2])
})

test('an invalid revision or missing recheck keeps the first hand and later scenes still draw', async ({ page }) => {
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: true } }))
  let reads = 0, reviews = 0
  await page.route('**/api/studio/jev', route => {
    if (++reads === 3) return route.fulfill({ status: 502, json: { error: 'Timed out' } })
    return route.fulfill({ json: { kind: 'scene', subject: 0.24 } })
  })
  await page.route('**/api/studio', route => route.fulfill({ json: ++reviews === 1
    ? { ...signRepair, revision: { ...signRepair.revision, hold: 9 } } : signRepair }))
  await open(page, 3)
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  expect(reads).toBe(3)
  expect(reviews).toBe(2)
  await expect(page.getByLabel('Scene 1 hold')).toHaveValue('3')
  await page.locator('#scenes-board').click()
  const notes = page.locator('.in-sand')
  await expect(notes.nth(0)).toHaveAttribute('title', /Kept original, redraw unavailable/)
  await expect(notes.nth(1)).toHaveAttribute('title', /Kept original, recheck unavailable/)
  await expect(notes.nth(2)).toHaveAttribute('title', /Jev unavailable/)
})

test('a Jev outage leaves the rehearsal usable and does not send frames to the Director', async ({ page }) => {
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: true } }))
  let calls = 0, reviews = 0
  await page.route('**/api/studio/jev', route => {
    calls++
    return route.fulfill({ status: 502, json: { error: 'Jev unavailable' } })
  })
  await page.route('**/api/studio', route => { reviews++; return route.abort() })
  await open(page, 2)
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  await expect(page.locator('#scene-list button')).toHaveCount(2)
  expect(calls).toBe(1)
  expect(reviews).toBe(0)
})

test('a missing Director leaves the Jev flag visible and the rest of rehearsal continues', async ({ page }) => {
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: true } }))
  let count = 0
  await page.route('**/api/studio/jev', route => {
    expect(route.request().postDataJSON().required).toBe('A clearly recognisable subject in sand')
    return route.fulfill({ json: { kind: 'scene', subject: ++count === 1 ? 0.1 : 0.9 } })
  })
  await page.route('**/api/studio', route => route.fulfill({ status: 502, json: { error: 'Offline' } }))
  await open(page, 2)
  await next(page).click()
  await expect(page.locator('#storyboard')).toBeHidden({ timeout: 45000 })
  await page.locator('#scenes-board').click()
  await expect(page.locator('.in-sand').first()).toHaveAttribute('title', /Jev flagged.*Second opinion unavailable/)
  await expect(page.locator('.in-sand').last()).toHaveAttribute('title', /Jev passed/)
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

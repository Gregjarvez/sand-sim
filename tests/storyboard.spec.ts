import { expect, test, type Page } from '@playwright/test'
import { tab } from './lightbox-ui.ts'

async function open(page: Page) {
  await page.goto('/?physics=2d')
  await tab(page, 'compose')
  await page.locator('#board > summary').click()
  return page.evaluate(() => [0, 1].map(i => {
    const canvas = document.createElement('canvas')
    canvas.width = 300
    canvas.height = 200
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = 'white'
    ctx.fillRect(0, 0, 300, 200)
    ctx.fillStyle = '#303030'
    ctx.fillRect(140, 60, 15, 80)
    ctx.fillRect(i ? 20 : 150, 85, 130, 30)
    return canvas.toDataURL('image/jpeg')
  }))
}

test('plan, illustrate from the previous image, simulate real photo strokes and undo', async ({ page }) => {
  const prefixes: number[] = []
  await page.exposeFunction('recordPrefix', (count: number) => prefixes.push(count))
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = function(message, ...args: unknown[]) {
      if (message?.pixels && message.options && message.film)
        void (window as unknown as { recordPrefix(n: number): void }).recordPrefix(message.options.previous?.length ?? 0)
      Reflect.apply(send, this, [message, ...args])
    }
  })
  const images = await open(page)
  const title = page.locator('#drawing-name')
  const initial = await title.innerText()
  const calls: { intent: string, question: string, image?: string, imageProvider?: string }[] = []
  await page.route('**/api/studio', route => {
    calls.push(route.request().postDataJSON())
    return route.fulfill({ json: calls.length === 1 ? {
      title: 'Turning', scenes: [{ title: 'East', prompt: 'A sign points right' }, { title: 'West', prompt: 'Turns left' }],
    } : { image: images[calls.length - 2] } })
  })
  await page.locator('#board-idea').fill('A turning sign')
  await page.locator('#board-plan').click()
  await page.locator('#board-scenes textarea').last().fill('The same sign points left')
  await page.locator('#board-generate').click()
  await expect(page.locator('#board-scenes canvas')).toHaveCount(2)
  expect(calls.map(c => c.intent)).toEqual(['storyboard', 'illustrate', 'illustrate'])
  expect(calls[1].imageProvider).toBe('gemini')
  expect(calls[1].image).toBeUndefined()
  expect(calls[2].image).toMatch(/^data:image\/jpeg;base64,/)
  expect(calls[2].question).toBe('The same sign points left')
  await page.locator('#board-preview').click()
  await expect(page.locator('#board-sand canvas')).toHaveCount(2, { timeout: 45000 })
  expect(prefixes).toHaveLength(2)
  expect(prefixes[0]).toBe(0)
  // The film worker now keeps its own tray, so carry needs no history replay.
  expect(prefixes[1]).toBe(0)
  await expect(title).toHaveText(initial)
  await page.locator('#board-apply').click()
  await expect(title).toHaveText('Turning')
  await expect(page.locator('#scene-list button')).toHaveCount(2)
  await page.locator('#undo').click()
  await expect(title).toHaveText(initial)
})

test('import and align offline, cancel rehearsal without touching the film', async ({ page }) => {
  const images = await open(page)
  const initial = await page.locator('#drawing-name').innerText()
  let requests = 0
  page.on('request', request => { if (request.url().endsWith('/api/studio')) requests++ })
  await page.locator('#board-files').setInputFiles(images.map((image, i) => ({
    name: i + '.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(image.split(',')[1], 'base64'),
  })))
  await page.locator('#board-scenes summary').last().click()
  await page.locator('#board-scenes section').last().locator('input[type=range]').first().fill('120')
  await page.locator('#board-preview').click()
  await page.locator('#board-cancel').click()
  await expect(page.locator('#board-status')).toContainText('Cancelled')
  await expect(page.locator('#board-apply')).toBeHidden()
  await expect(page.locator('#drawing-name')).toHaveText(initial)
  expect(requests).toBe(0)
})

test('a failed edit keeps its predecessor and retry only generates the missing scene', async ({ page }) => {
  const images = await open(page)
  let calls = 0
  await page.route('**/api/studio', route => {
    calls++
    if (calls === 1) return route.fulfill({ json: { title: 'Signs', scenes: [
      { title: 'One', prompt: 'Right' }, { title: 'Two', prompt: 'Left' },
    ] } })
    if (calls === 3) return route.fulfill({ status: 502, json: { error: 'Image request failed' } })
    return route.fulfill({ json: { image: images[calls === 2 ? 0 : 1] } })
  })
  await page.locator('#board-idea').fill('Signs')
  await page.locator('#board-plan').click()
  await page.locator('#board-generate').click()
  await expect(page.locator('#board-status')).toContainText('Image request failed')
  await expect(page.locator('#board-scenes canvas')).toHaveCount(1)
  await expect(page.locator('#board-preview')).toBeDisabled()
  await page.locator('#board-generate').click()
  await expect(page.locator('#board-scenes canvas')).toHaveCount(2)
  expect(calls).toBe(4)
  await page.getByRole('button', { name: 'Move earlier' }).click()
  await expect(page.locator('#board-scenes textarea').first()).toHaveValue('Left')
})

test('a long board supports drag, undo, restore and clearing around a chosen subject', async ({ page }) => {
  const images = await open(page)
  await page.locator('#board-files').setInputFiles(Array.from({ length: 6 }, (_, i) => ({
    name: 'Frame ' + (i + 1) + '.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(images[i % 2].split(',')[1], 'base64'),
  })))
  const cards = page.locator('#board-scenes section')
  await expect(cards).toHaveCount(6)
  await page.locator('#board-overview').click()
  await cards.first().locator('[draggable]').dragTo(cards.nth(2).locator('[draggable]'))
  await page.locator('#board-overview').click()
  const first = page.getByLabel('Scene 1 title')
  await expect(first).toHaveValue('Frame 2')
  await page.locator('#board-undo').click()
  await expect(first).toHaveValue('Frame 1')
  await page.locator('#board-redo').click()
  await expect(first).toHaveValue('Frame 2')
  await cards.nth(1).getByLabel('Entrance').selectOption('isolate')
  await cards.nth(1).getByLabel('Radius').fill('22')
  await expect(page.locator('#board-saved')).toHaveText('Saved locally')
  await page.reload()
  await tab(page, 'compose')
  await page.locator('#board > summary').click()
  await page.locator('#board-open').click()
  await expect(first).toHaveValue('Frame 2')
  await expect(cards.nth(1).getByLabel('Radius')).toHaveValue('22')
  await expect(page.locator('#board-scenes .picture canvas')).toHaveCount(6)
  await cards.nth(1).getByText('Remove').click()
  await expect(cards).toHaveCount(5)
  await page.locator('#board-undo').click()
  await expect(cards).toHaveCount(6)
})

test('Director sees continuity, respects overrides and leaves approval to the artist', async ({ page }) => {
  const images = await open(page)
  const calls: { image: string; scene: string; intent: string }[] = []
  await page.route('**/api/studio', route => {
    calls.push(route.request().postDataJSON())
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
  await page.locator('#board-files').setInputFiles(images.map((image, i) => ({
    name: i + '.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(image.split(',')[1], 'base64'),
  })))
  await page.locator('#board-method').selectOption('director')
  await page.getByLabel('Scene 2 direction').fill('Reveal the sign last')
  const second = page.locator('#board-scenes section').last()
  await second.getByLabel('Entrance').selectOption('clear')
  await second.getByLabel('Hold').selectOption('6')
  await page.locator('#board-preview').click()
  await expect(page.locator('#board-status')).toContainText('Try again', { timeout: 45000 })
  await expect(page.locator('#board-apply')).toBeHidden()
  await page.locator('#board-preview').click()
  await expect(page.locator('#board-apply')).toBeVisible({ timeout: 45000 })
  expect(calls.map(c => c.intent)).toEqual(['direct', 'direct', 'direct'])
  expect(calls[2]).toEqual(calls[1])
  expect(calls[1].image).not.toEqual(calls[0].image)
  expect(JSON.parse(calls[1].scene)).toMatchObject({ direction: 'Reveal the sign last', previous: { hold: 4 }, entrance: 'clear' })
  await expect(page.locator('#board-sand figure').last()).toContainText('clear · 6s hold')
  await page.getByLabel('Scene 2 transition stages').fill('0')
  await page.locator('#board-apply').click()
  await expect(page.locator('#scene-list button')).toHaveCount(2)
})

test('a 24-scene local rehearsal can be reviewed and edited before applying', async ({ page }) => {
  const images = await open(page)
  await page.locator('#board-files').setInputFiles(Array.from({ length: 24 }, (_, i) => ({
    name: 'Scene ' + i + '.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(images[i % 2].split(',')[1], 'base64'),
  })))
  await page.locator('#board-preview').click()
  await expect(page.locator('#board-sand figure')).toHaveCount(24, { timeout: 75000 })
  await page.getByRole('button', { name: 'Edit scene 24', exact: true }).click()
  await page.getByLabel('Scene 24 title').fill('New ending')
  await expect(page.locator('#board-apply')).toBeHidden()
  await expect(page.locator('#board-add')).toBeDisabled()
})

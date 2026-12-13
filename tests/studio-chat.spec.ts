import { expect, test } from '@playwright/test'
import type { Brief } from '../src/studio/contract.ts'

const shot = { at: 25, angle: 'Side', motion: 'still', seconds: 2, zoom: 105, light: 'amber', speed: 'slow' }

test('chat shares only selected images, remembers follow-ups and waits for Apply', async ({ page }) => {
  const requests: Brief[] = []
  await page.route('**/api/studio', (route) => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({ json: { message: 'Give this shot more room.', artist: null, shots: [shot] } })
  })
  await page.goto('/?physics=2d')
  await page.locator('#tab-photo').click()
  await expect(page.locator('#tab-chat')).toHaveCount(0)
  await page.locator('#photo-chat summary').click()
  const question = page.locator('#chat-question')
  await question.pressSequentially('edit story 1')
  await question.press('Enter')
  await expect(page.locator('#chat-apply')).toBeVisible()
  expect(requests[0].image).toBeUndefined()
  expect(requests[0].history).toHaveLength(0)
  await expect(page.locator('#story-source')).toHaveText('Automatic')
  await page.locator('#chat-attach').selectOption('frame')
  await question.fill('try that with this shot')
  await page.locator('#chat-send').click()
  await expect(page.locator('#chat-log .assistant')).toHaveCount(2)
  expect(requests[1].image).toMatch(/^data:image\/jpeg;base64,/)
  expect(requests[1].history).toHaveLength(2)
  await expect(page.locator('#chat-attach')).toHaveValue('none')
  await page.locator('#chat-apply').click()
  await expect(page.locator('#story-source')).toHaveText('Edited')
  await page.locator('#undo').click()
  await expect(page.locator('#story-source')).toHaveText('Automatic')
  await page.locator('#tab-photo').click()
  await page.locator('#image-provider').selectOption('claude')
  await expect(page.locator('#chat-log')).toBeEmpty()
})

test('Ask Studio applies artist regions and a story to a fitted photo as one drawing', async ({ page }) => {
  const requests: Brief[] = []
  await page.route('**/api/studio', (route) => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({
      json: {
        message: 'Keep the centre clear.',
        shots: [shot],
        artist: {
          detail: 50,
          contrast: 95,
          texture: 50,
          relief: 0,
          passes: 1,
          regions: [{ label: 'Centre', x: 50, y: 50, radius: 25, order: 'late' }],
        },
      },
    })
  })
  await page.goto('/?physics=2d')
  await page.locator('#tab-photo').click()
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    const c = canvas.getContext('2d')!
    c.fillStyle = 'white'
    c.fillRect(0, 0, 300, 150)
    c.fillStyle = '#282828'
    c.fillRect(50, 30, 200, 90)
    return canvas.toDataURL().split(',')[1]
  })
  await page
    .locator('#photo')
    .setInputFiles({ name: 'demo.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await page.locator('#image-mode').selectOption('classic')
  await page.locator('#discuss-photo').click()
  expect(requests).toHaveLength(0)
  await page.locator('#chat-send').click()
  await expect(page.locator('#chat-changes')).toContainText('Centre')
  expect(requests[0].attachment).toBe('photo')
  await page.locator('#chat-apply').click()
  await expect(page.locator('#image-report')).toContainText('Story edits applied', { timeout: 20000 })
  await expect(page.locator('#image-detail')).toHaveValue('50')
  await expect(page.locator('#story-source')).toHaveText('Edited')
  await page.locator('#undo').click()
  await expect(page.locator('#drawing-name')).toHaveText('Bloom')
})

test('local bridge rejects foreign origins and malformed requests before provider invocation', async ({
  request,
  baseURL,
}) => {
  for (const [origin, expected] of [
    ['https://example.org', 403],
    [baseURL!, 400],
  ] as const) {
    const response = await request.post('/api/studio', {
      headers: { origin, 'x-sand-studio': 'chat' },
      data: { provider: 'other' },
    })
    expect(response.status()).toBe(expected)
  }
})

test('the old chat tab and Camera shortcut open Studio inside Photo', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('sand-lightbox.film.1', JSON.stringify({ tab: 'chat' })))
  await page.goto('/?physics=2d')
  await expect(page.locator('#panel-photo #chat-question')).toBeVisible()
  await expect(page.locator('.tabs [role=tab]')).toHaveCount(6)
  await page.locator('#photo-chat summary').click()
  await page.locator('#tab-camera').click()
  await page.locator('#discuss-story').click()
  await expect(page.locator('#tab-photo')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#chat-question')).toBeFocused()
  await expect(page.locator('#chat-attach')).toHaveValue('none')
})

import { expect, test, type Page } from '@playwright/test'
import { threeTools } from './fixtures/three-tools.ts'

// Blind review samples distinct shots and reveals. The single sweep
// has fewer cuts than the saved study with two cartridge changes.
const crescentFrames = 9

async function openReview(page: Page, film: 'performance' | 'crescent' | 'saved-crescent') {
  if (film === 'saved-crescent') await page.addInitScript(strokes => {
    localStorage.setItem('sand-lightbox.2', JSON.stringify({ bare: true, study: 'crescent', strokes }))
    localStorage.setItem('sand-lightbox.film.1', JSON.stringify({ camera: 'story', mechanism: 'pivot', machine: true }))
  }, threeTools())
  await page.goto('/?physics=2d')
  await expect(page.locator('body.art main:not([inert])')).toBeVisible({ timeout: 15000 })
  if (film !== 'saved-crescent') await page.locator('#' + film).click()
  await page.locator('#film-review').click()
  await expect(page.locator('#timeline-seek')).toBeVisible({ timeout: 60000 })
}

test('scene checks use only the chosen frame and refer a flagged scene on request', async ({ page }) => {
  const calls: { image: string; required: string }[] = []
  const director: { scene: string; image: string }[] = []
  await page.route('**/api/studio/jev', async route => {
    const request = route.request().postDataJSON()
    calls.push(request)
    await route.fulfill({ json: { kind: 'scene', subject: calls.length === 2 ? 0.79 : 0.91, spoiler: 0.05 } })
  })
  await page.route('**/api/studio', async route => {
    director.push(route.request().postDataJSON())
    await route.fulfill({ json: { message: 'I can see the lighthouse.' } })
  })
  await openReview(page, 'performance')
  await page.locator('#timeline-scene-tab').click()
  expect(calls).toHaveLength(0)
  await page.locator('#vision-all').click()
  await expect(page.locator('#vision-summary')).toHaveText('1 of 3 to review')
  expect(new Set(calls.map(c => c.image)).size).toBe(3)
  expect(calls[1].required).toContain('lighthouse')
  await expect(page.locator('#vision-detail')).toContainText('Review · The beacon')
  await page.locator('#vision-gate').press('ArrowLeft')
  await expect(page.locator('#vision-summary')).toHaveText('0 of 3 to review')
  await expect(page.locator('.vision-ask')).toHaveCount(0)
  await page.locator('#vision-gate').press('ArrowRight')
  await page.locator('#vision-frame').click()
  expect(calls).toHaveLength(3)
  expect(director).toHaveLength(0)
  await page.locator('.vision-ask').click()
  await expect(page.locator('#vision-detail')).toContainText('I can see the lighthouse.')
  expect(director).toHaveLength(1)
  expect(JSON.parse(director[0].scene).review.required).toBe(calls[1].required)
  expect(director[0].image).toMatch(/^data:image\/jpeg;base64,/)
  await page.locator('#timeline-next').click()
  await expect(page.locator('#vision-detail')).toBeHidden()
  await page.locator('#vision-results button').nth(1).click()
  await expect(page.locator('#vision-detail')).toContainText('I can see the lighthouse.')
  await page.locator('#vision-required').fill('One small boat')
  await expect(page.locator('#vision-results button')).toHaveCount(2)
  await page.locator('#vision-frame').click()
  await expect(page.locator('#vision-results button')).toHaveCount(3)
  expect(calls.at(-1)?.required).toBe('One small boat')
  await page.locator('#timeline-close').click()
})

test('blind readings omit context and guesses, reuse samples and keep local playback independent', async ({ page }) => {
  await checkBlindReadings(page, 'crescent', crescentFrames)
})

test('blind readings still cover twelve frames of a saved three-tool crescent', async ({ page }) => {
  await checkBlindReadings(page, 'saved-crescent', 12)
})

async function checkBlindReadings(page: Page, film: 'crescent' | 'saved-crescent', frames: number) {
  let count = 0
  await page.route('**/api/studio/jev', async route => {
    const request = route.request().postDataJSON()
    count++
    expect(Object.keys(request).sort()).toEqual(['image', 'kind', 'subjects'])
    expect(request.kind).toBe('blind')
    expect(request.subjects).toEqual(['A crescent moon with two stars', 'A crescent moon without stars'])
    await route.fulfill({ json: { kind: 'blind', choice: 3, probabilities: [0.01, 0, 0, 0.98, 0.01] } })
  })
  await openReview(page, film)
  const before = await page.locator('#position').inputValue()
  await page.locator('#timeline-scene-tab').click()
  await page.locator('#vision-required').fill('Private scene notes')
  await page.locator('#timeline-blind-tab').click()
  await page.locator('#vision-guess').selectOption({ label: 'Robot portrait' })
  await page.locator('#vision-frame').click()
  await expect(page.locator('#vision-detail')).toContainText('Your pickRobot portrait')
  await expect(page.locator('#vision-summary')).toHaveText('Intended subject matched · 1 / 1')
  await expect(page.locator('#vision-sample')).toHaveText(`Sample ${frames} frames`)
  await page.locator('#vision-sample').click()
  await expect(page.locator('#vision-cancel')).toBeHidden({ timeout: 20000 })
  await expect(page.locator('#vision-results button')).toHaveCount(frames)
  expect(count).toBe(frames)
  await expect(page.locator('#vision-results button[aria-pressed=true]')).toContainText('Mismatch')
  await expect(page.locator('#vision-detail')).toContainText('IntendedRobot portrait')
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.locator('#review-timeline').evaluate(e => e.scrollWidth <= e.clientWidth)).toBe(true)
  await page.locator('#vision-subjects').fill('Moon')
  await expect(page.locator('#vision-results button')).toHaveCount(0)
  await page.locator('#timeline-local-tab').click()
  await expect(page.locator('#timeline-moments')).toBeVisible()
  await page.locator('#timeline-close').click()
  await expect(page.locator('#position')).toHaveValue(before)
}

test('a failed or cancelled run leaves the local review usable', async ({ page }) => {
  let release: () => void = () => {}
  const waiting = new Promise<void>(resolve => { release = resolve })
  let calls = 0
  await page.route('**/api/studio/jev', async route => {
    if (++calls === 1) return route.fulfill({ status: 503, json: { error: 'Set TYPESAFE_API_KEY' } })
    await waiting
    await route.abort()
  })
  await openReview(page, 'crescent')
  await page.locator('#timeline-blind-tab').click()
  await page.locator('#vision-sample').click()
  await expect(page.locator('#vision-status')).toHaveText('Set TYPESAFE_API_KEY')
  await page.locator('#vision-sample').click()
  await expect.poll(() => calls).toBe(2)
  await page.locator('#vision-cancel').click()
  await expect(page.locator('#vision-status')).toHaveText('Cancelled.')
  release()
  await page.locator('#timeline-local-tab').click()
  await page.locator('#timeline-moments button').first().click()
  await expect(page.locator('#timeline-detail')).toBeVisible()
  await page.locator('#timeline-close').click()
  expect(calls).toBe(2)
})

test('opening review runs Jev without moving the playhead, and reuses the readings', async ({ page }) => {
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: true } }))
  const calls: string[] = []
  await page.route('**/api/studio/jev', async route => {
    const q = route.request().postDataJSON()
    calls.push(q.kind)
    if (q.kind === 'scene') {
      expect(q.required).toContain('two stars')
      return route.fulfill({ json: { kind: 'scene', subject: 0.96, spoiler: 0.03 } })
    }
    expect(Object.keys(q).sort()).toEqual(['image', 'kind', 'subjects'])
    return route.fulfill({ json: { kind: 'blind', choice: 3, probabilities: [0, 0, 0, 1, 0] } })
  })
  await openReview(page, 'crescent')
  const start = await page.locator('#timeline-clock').innerText()
  const checks = `${1 + crescentFrames} checks`
  await expect(page.locator('#timeline-auto-status')).toContainText(checks, { timeout: 15000 })
  expect(calls.filter(k => k === 'scene')).toHaveLength(1)
  expect(calls.filter(k => k === 'blind')).toHaveLength(crescentFrames)
  await expect(page.locator('#timeline-clock')).toHaveText(start)
  await expect(page.locator('#timeline-local-tab')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('#timeline-blind-tab').click()
  await expect(page.locator('#vision-results button')).toHaveCount(crescentFrames)
  await expect(page.locator('#vision-timing')).toContainText('before reveal')
  await page.locator('#vision-timing button').click()
  await expect(page.locator('#vision-detail')).toContainText('two stars')
  await page.locator('#timeline-scene-tab').click()
  await expect(page.locator('#vision-detail')).toContainText('Pass · Crescent')
  const before = calls.length
  await page.locator('#vision-frame').click()
  await page.locator('#timeline-close').click()
  await page.locator('#film-review').click()
  await expect(page.locator('#timeline-seek')).toBeVisible({ timeout: 40000 })
  await expect(page.locator('#timeline-auto-status')).toContainText(checks, { timeout: 40000 })
  await expect(page.locator('#timeline-auto-stop')).toBeHidden()
  expect(calls).toHaveLength(before)
})

test('automatic review can be stopped without closing the timeline', async ({ page }) => {
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: true } }))
  let release: () => void = () => {}
  const waiting = new Promise<void>(resolve => { release = resolve })
  let calls = 0
  await page.route('**/api/studio/jev', async route => {
    calls++
    await waiting
    await route.abort()
  })
  await openReview(page, 'crescent')
  await expect.poll(() => calls).toBe(1)
  await page.locator('#timeline-blind-tab').click()
  await page.locator('#timeline-auto-stop').click()
  await expect(page.locator('#timeline-auto-status')).toContainText('Cancelled')
  release()
  await expect(page.locator('#vision-frame')).toBeEnabled()
  await page.locator('#timeline-local-tab').click()
  await page.locator('#timeline-next').click()
  await page.locator('#timeline-close').click()
  expect(calls).toBe(1)
})

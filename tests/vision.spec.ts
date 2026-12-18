import { expect, test, type Page } from '@playwright/test'

// Blind review samples distinct shots and reveals.
const crescentFrames = 8

async function openReview(page: Page, film: 'crescent') {
  await page.goto('/?physics=2d')
  await expect(page.locator('body.art main:not([inert])')).toBeVisible({ timeout: 15000 })
  await page.locator('#' + film).click()
  await page.locator('#film-review').click()
  await expect(page.locator('#timeline-seek')).toBeVisible({ timeout: 60000 })
}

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


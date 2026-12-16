import { expect, test, type Page } from '@playwright/test'
import type { Brief } from '../src/ai/contract.ts'
import { emptyLibrary, loadLines, storyboard } from './lightbox-ui.ts'

test.beforeEach(emptyLibrary)

// Ask the director to review the cut on the glass and wait for its revision.
async function reviewCut(page: Page) {
  await loadLines(page)
  await page.locator('#review-cut').click()
  await expect(page.locator('#review-actions')).toBeVisible({ timeout: 40000 })
}
const revision = { verdict: 'revise', notes: [], artist: null, shots: [], marks: [], changes: [] }
const shot = { at: 25, angle: 'Side', motion: 'still', seconds: 2, zoom: 105, light: 'amber', speed: 'slow' }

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
  // A model outside the provider's list never reaches the CLI.
  const unknown = await request.post('/api/studio', {
    headers: { origin: baseURL!, 'x-sand-studio': 'chat' },
    data: { provider: 'claude', model: 'claude-unlisted', history: [], question: 'Hi', scene: '{}', intent: 'board', attachment: 'none' },
  })
  expect(unknown.status()).toBe(400)
  expect((await unknown.json()).error).toContain('not available from Claude')
  // The model list needs the Studio header, which other sites cannot send.
  expect((await request.get('/api/studio/models')).status()).toBe(403)
  const list = await (await request.get('/api/studio/models', { headers: { 'x-sand-studio': 'chat' } })).json()
  expect(Array.isArray(list.codex)).toBe(true)
  expect(list.claude.map((m: { id: string }) => m.id)).toContain('opus')
})

test('settings saved with the old Studio sheet open the Inspector', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) localStorage.setItem('sand-lightbox.film.1', JSON.stringify({ tab: 'machine', studio: true }))
    sessionStorage.setItem('seeded', '1')
  })
  await page.goto('/?physics=2d')
  // Look and Machine are one Stage tab now.
  await expect(page.locator('.tabs [role=tab]')).toHaveCount(5)
  await expect(page.locator('#tab-stage')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#storyboard-open')).toBeEnabled()
  await expect(page.locator('.appbar').getByRole('button', { name: 'Studio', exact: true })).toHaveCount(0)
  await page.evaluate(() => localStorage.setItem('sand-lightbox.film.1', JSON.stringify({ tab: 'chat' })))
  await page.reload()
  await expect(page.locator('.tabs [aria-selected=true]')).toHaveCount(1)
})

test('the storyboard and AI Director share one provider', async ({ page }) => {
  const requests: Brief[] = []
  await page.route('**/api/studio', route => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({ status: 502, json: { error: 'Offline' } })
  })
  await page.goto('/?physics=2d')
  await storyboard(page)
  await page.locator('#board-chat [aria-label="AI provider for this page"]').selectOption('claude')
  await page.locator('#board-message').fill('A robin')
  await page.locator('#board-send').click()
  await expect(page.locator('#board-chat-state')).toHaveText('Offline')
  await page.locator('#board-home-link').click()
  await page.locator('#home-strokes').click()
  await expect(page.locator('#strokes-dialog [aria-label="AI provider for this page"]')).toHaveValue('claude')
  await page.locator('#artist-idea').fill('A drop')
  await page.locator('#artist-generate').click()
  await expect(page.locator('#artist-status')).toHaveText('Offline')
  expect(requests.map(r => [r.intent, r.provider])).toEqual([['board', 'claude'], ['compose', 'claude']])
  await page.locator('#strokes-close').click()
  await page.locator('#board-back').click()
  await expect(page.locator('#image-provider')).toHaveValue('claude')
})

test('Inspector sections fold from their heading and stay folded', async ({ page }) => {
  await page.goto('/?physics=2d')
  await page.locator('#tab-stage').click()
  const light = page.locator('#panel-stage .group-head .fold[aria-label="Table light"]')
  await light.click()
  await expect(light).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('#light-brightness')).toBeHidden()
  await page.reload()
  await page.locator('#tab-stage').click()
  await expect(page.locator('#light-brightness')).toBeHidden()
  await light.click()
  await expect(page.locator('#light-brightness')).toBeVisible()
  // Inspecting the arm opens its folded section.
  await page.locator('#panel-stage .group-head .fold >> nth=-1').click()
  await page.keyboard.press('i')
  await expect(page.locator('#settings')).toBeVisible()
})

test('a revision can relight a scene and change machine, camera, mix and export settings in one undoable edit', async ({ page }) => {
  const requests: Brief[] = []
  const changes = {
    'light-hue': '195', 'light-tint': '75', 'light-brightness': '68', 'light-cue': 'reveal',
    setting: 'rain', tray: 'oak', material: 'basalt', artifact: 'tea',
    vibration: '65', head: 'wheel', 'joints-volume': '20', camera: 'low', quality: 'draft', format: 'square',
  }
  await page.route('**/api/studio', route => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({ json: {
      ...revision, message: 'Dim the table and bring in blue at the reveal.',
      changes: Object.entries(changes).map(([control, value]) => ({ control, value })),
    } })
  })
  await page.goto('/?physics=2d')
  await reviewCut(page)
  await expect(page.locator('#review-changes')).toContainText('68')
  const { controls, tools } = JSON.parse(requests[0].scene)
  expect(Object.keys(tools)).toHaveLength(10)
  expect(controls['light-brightness']).toMatchObject({ value: '100', min: 25, max: 125 })
  expect(controls.artifact.choices).not.toContain('import')
  expect(controls['light-cue'].choices).toContain('reveal')
  await expect(page.locator('#light-brightness')).toHaveValue('100')
  const verify = async (restored: boolean) => {
    for (const [control, value] of Object.entries(changes)) {
      const selector = control === 'format' ? 'input[name=format]:checked' : '#' + control
      await expect(page.locator(selector)).toHaveValue(restored ? controls[control].value : value)
    }
  }
  await page.locator('#review-apply').click()
  await verify(false)
  await page.locator('#undo').click()
  await verify(true)
  await page.locator('#redo').click()
  await verify(false)
  await page.reload()
  await verify(false)
})

test('an invalid revision is rejected before changing any setting', async ({ page }) => {
  await page.route('**/api/studio', route => route.fulfill({ json: {
    ...revision, message: 'Change lights.',
    changes: [{ control: 'light-hue', value: '200' }, { control: 'light-brightness', value: '150' }],
  } }))
  await page.goto('/?physics=2d')
  await reviewCut(page)
  await page.locator('#review-apply').click()
  await expect(page.locator('#image-report')).toContainText('Invalid value')
  await expect(page.locator('#light-hue')).toHaveValue('35')
  await expect(page.locator('#light-brightness')).toHaveValue('100')
})

test('a revision directs Mica on the existing opening shot and leaves the cuts editable', async ({ page }) => {
  await page.route('**/api/studio', route => route.fulfill({ json: {
    ...revision, message: 'Mica nods.',
    shots: [{ ...shot, at: 0, angle: 'Keep', pip: 'nod', acting: [
      { at: 10, seconds: 1, pause: 0.8, gaze: 'scan', gesture: 'inspect', ears: 'uneven', chirp: 'curious', reaction: 'focus' },
      { at: 70, seconds: 0.6, pause: 0, gaze: 'camera', gesture: 'shy', ears: 'perk', chirp: 'soft', reaction: 'blink' },
    ] }],
  } }))
  await page.goto('/?physics=2d')
  const shots = page.locator('#shot-marks button')
  await expect(shots).not.toHaveCount(0)
  const cuts = await shots.count()
  await reviewCut(page)
  await expect(page.locator('#review-changes')).toContainText('Mica · nod')
  await page.locator('#review-apply').click()
  await expect(page.locator('#image-report')).toContainText('Revision applied')
  await expect(shots).toHaveCount(cuts)
  await shots.first().click()
  const reaction = page.locator('#marker-pip')
  await expect(reaction).toHaveValue('nod')
  await expect(page.locator('#marker-pause')).toHaveValue('0.8')
  await expect(page.locator('#marker-gaze')).toHaveValue('scan')
  await page.getByText('Mica performance').click()
  await page.locator('#marker-beat').selectOption('1')
  await expect(page.locator('#marker-gaze')).toHaveValue('camera')
  await page.locator('#marker-gesture').selectOption('wiggle')
  await expect(page.locator('#marker-gesture')).toHaveValue('wiggle')
  await page.locator('#beat-add').click()
  await expect(page.locator('#marker-beat option')).toHaveCount(3)
  await page.locator('#beat-remove').click()
  await expect(page.locator('#marker-beat option')).toHaveCount(2)
  await reaction.selectOption('sleepy')
  await page.locator('#undo').click()
  await expect(reaction).toHaveValue('nod')
  await page.reload()
  await page.locator('#tab-camera').click()
  await shots.first().click()
  await expect(reaction).toHaveValue('nod')
  await expect(page.locator('#marker-pause')).toHaveValue('0.8')
  await expect(page.locator('#marker-beat option')).toHaveCount(2)
})

import { expect, test, type Page } from '@playwright/test'
import type { Brief } from '../src/ai/contract.ts'
import { emptyLibrary, loadLines } from './lightbox-ui.ts'

test.beforeEach(emptyLibrary)

// Ask the director to review the cut on the glass and wait for its revision.
async function reviewCut(page: Page) {
  await loadLines(page)
  await page.locator('#review-cut').click()
  await expect(page.locator('#review-actions')).toBeVisible({ timeout: 40000 })
}
const revision = { verdict: 'revise', notes: [], artist: null, shots: [], marks: [], changes: [] }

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


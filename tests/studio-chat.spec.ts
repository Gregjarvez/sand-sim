import { expect, test } from '@playwright/test'
import type { Brief } from '../src/studio/contract.ts'
import { emptyLibrary, storyboard } from './lightbox-ui.ts'

test.beforeEach(emptyLibrary)

const shot = { at: 25, angle: 'Side', motion: 'still', seconds: 2, zoom: 105, light: 'amber', speed: 'slow' }

test('chat shares only selected images, remembers follow-ups and waits for Apply', async ({ page }) => {
  const requests: Brief[] = []
  await page.route('**/api/studio', (route) => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({ json: { message: 'Give this shot more room.', artist: null, shots: [shot] } })
  })
  await page.goto('/?physics=2d')
  await expect(page.locator('#tab-chat')).toHaveCount(0)
  await page.locator('#studio-open').click()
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
        changes: [{ control: 'material', value: 'basalt' }],
        artist: {
          palette: 'full',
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
  // A sand picked by hand in Stage outranks the director's suggestion.
  await page.locator('#tab-stage').click()
  await page.locator('#material').selectOption('river')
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
  await expect(page.locator('#chat-changes')).not.toContainText('basalt')
  expect(requests[0].attachment).toBe('photo')
  await page.locator('#chat-apply').click()
  await expect(page.locator('#image-report')).toContainText('Story edits applied', { timeout: 20000 })
  await expect(page.locator('#image-report')).toContainText('River sand')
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
  // A model outside the provider's list never reaches the CLI.
  const unknown = await request.post('/api/studio', {
    headers: { origin: baseURL!, 'x-sand-studio': 'chat' },
    data: { provider: 'claude', model: 'claude-unlisted', history: [], question: 'Hi', scene: '{}', attachment: 'none' },
  })
  expect(unknown.status()).toBe(400)
  expect((await unknown.json()).error).toContain('Choose a model')
  // The model list needs the Studio header, which other sites cannot send.
  expect((await request.get('/api/studio/models')).status()).toBe(403)
  const list = await (await request.get('/api/studio/models', { headers: { 'x-sand-studio': 'chat' } })).json()
  expect(Array.isArray(list.codex)).toBe(true)
  expect(list.claude.map((m: { id: string }) => m.id)).toContain('opus')
})

test('the old chat tab opens the Studio sheet, and Ask Studio opens it over any tab', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) localStorage.setItem('sand-lightbox.film.1', JSON.stringify({ tab: 'machine' }))
    sessionStorage.setItem('seeded', '1')
  })
  await page.goto('/?physics=2d')
  // Look and Machine are one Stage tab now.
  await expect(page.locator('.tabs [role=tab]')).toHaveCount(5)
  await expect(page.locator('#tab-stage')).toHaveAttribute('aria-selected', 'true')
  await page.evaluate(() => localStorage.setItem('sand-lightbox.film.1', JSON.stringify({ tab: 'chat' })))
  await page.reload()
  await expect(page.locator('#studio #chat-question')).toBeVisible()
  await expect(page.locator('#studio-open')).toHaveAttribute('aria-expanded', 'true')
  await expect(page.locator('#studio-open')).toBeEnabled()
  await page.keyboard.press('Escape')
  await expect(page.locator('#studio')).toBeHidden()
  await page.locator('#tab-camera').click()
  await page.locator('#discuss-story').click()
  await expect(page.locator('#studio')).toBeVisible()
  await expect(page.locator('#chat-question')).toBeFocused()
  await expect(page.locator('#chat-attach')).toHaveValue('none')
  // Escape closes it from the message box and returns to Camera.
  await page.keyboard.press('Escape')
  await expect(page.locator('#studio')).toBeHidden()
  await expect(page.locator('#tab-camera')).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#studio-open')).toBeFocused()
})

test('each Studio idea drafts its own message', async ({ page }) => {
  await page.goto('/?physics=2d')
  await page.locator('#studio-open').click()
  const drafts = []
  for (const idea of await page.locator('#chat-ideas button').all()) {
    await idea.click()
    drafts.push([await page.locator('#chat-question').inputValue(), await page.locator('#chat-attach').inputValue()])
  }
  expect(drafts).toHaveLength(5)
  expect(drafts[2]).toEqual([expect.stringContaining('Mica'), 'none'])
  expect(drafts[3]).toEqual([expect.stringContaining('Critique'), 'frame'])
  expect(drafts[4]).toEqual([expect.stringContaining('table light'), 'none'])
})

test('the storyboard shares the provider chosen in Studio', async ({ page }) => {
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
  await page.locator('#studio-open').click()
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

test('Studio can relight a scene and change machine, camera, mix and export settings in one undoable edit', async ({ page }) => {
  const requests: Brief[] = []
  const changes = {
    'light-hue': '195', 'light-tint': '75', 'light-brightness': '68', 'light-cue': 'reveal',
    setting: 'rain', tray: 'oak', material: 'basalt', artifact: 'tea',
    vibration: '65', head: 'wheel', 'joints-volume': '20', camera: 'low', quality: 'draft', format: 'square',
  }
  await page.route('**/api/studio', route => {
    requests.push(route.request().postDataJSON())
    return route.fulfill({ json: {
      message: 'Dim the table and bring in blue at the reveal.', artist: null, shots: [], marks: [],
      changes: Object.entries(changes).map(([control, value]) => ({ control, value })),
    } })
  })
  await page.goto('/?physics=2d')
  await page.locator('#studio-open').click()
  await page.locator('#chat-question').fill('Make it a rainy evening.')
  await page.locator('#chat-send').click()
  await expect(page.locator('#chat-changes')).toContainText('68')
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
  await page.locator('#chat-apply').click()
  await verify(false)
  await page.locator('#undo').click()
  await verify(true)
  await page.locator('#redo').click()
  await verify(false)
  await page.reload()
  await verify(false)
})

test('Studio rejects an invalid batch before changing any setting', async ({ page }) => {
  await page.route('**/api/studio', route => route.fulfill({ json: {
    message: 'Change lights.', artist: null, shots: [], marks: [],
    changes: [{ control: 'light-hue', value: '200' }, { control: 'light-brightness', value: '150' }],
  } }))
  await page.goto('/?physics=2d')
  await page.locator('#studio-open').click()
  await page.locator('#chat-question').fill('Change lights.')
  await page.locator('#chat-send').click()
  await page.locator('#chat-apply').click()
  await expect(page.locator('#chat-state')).toContainText('Invalid value')
  await expect(page.locator('#light-hue')).toHaveValue('35')
  await expect(page.locator('#light-brightness')).toHaveValue('100')
})

test('Studio directs Mica on the existing opening shot and leaves the cuts editable', async ({ page }) => {
  await page.route('**/api/studio', route => route.fulfill({ json: {
    message: 'Mica nods.', changes: [], marks: [], artist: null,
    shots: [{ ...shot, at: 0, angle: 'Keep', pip: 'nod', acting: [
      { at: 10, seconds: 1, pause: 0.8, gaze: 'scan', gesture: 'inspect', ears: 'uneven', chirp: 'curious', reaction: 'focus' },
      { at: 70, seconds: 0.6, pause: 0, gaze: 'camera', gesture: 'shy', ears: 'perk', chirp: 'soft', reaction: 'blink' },
    ] }],
  } }))
  await page.goto('/?physics=2d')
  await page.locator('#studio-open').click()
  await page.locator('#chat-question').fill('Have Mica nod at the start')
  await page.locator('#chat-send').click()
  await expect(page.locator('#chat-changes')).toContainText('Mica · nod')
  await page.locator('#chat-apply').click()
  const shots = page.locator('#shot-marks button')
  await expect(shots).toHaveCount(6)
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

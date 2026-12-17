import { expect, test } from '@playwright/test'
import { readFile, readdir } from 'node:fs/promises'
import { emptyLibrary, library, storyboard } from './lightbox-ui.ts'
import { examples } from '../src/storyboard/sequenceExamples.ts'

test.beforeEach(emptyLibrary)

test('the stylised film saves the improved gestures, keeps ties and preserves the motif and holds', async ({ page }) => {
  const plan = { ...examples[0], scenes: examples[0].scenes.slice(0, 2) }
  const updated = plan.scenes.map(scene => scene.marks.slice(0, 2))
  const frames: string[] = []
  let reviews = 0
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: true } }))
  await page.route('**/api/studio/jev', route => {
    const q = route.request().postDataJSON()
    expect(q.required).toBe(plan.scenes[Math.floor(frames.length / 2)].meaning)
    frames.push(q.image)
    return route.fulfill({ json: { kind: 'scene', subject: [0.2, 0.7, 0.61, 0.61][frames.length - 1] } })
  })
  await page.route('**/api/studio', route => {
    const q = route.request().postDataJSON()
    if (q.intent === 'compose') return route.fulfill({ json: plan })
    expect(q.repair).toBe('composition')
    expect(q.image).toEqual(frames.at(-1))
    const scene = plan.scenes[reviews]
    expect(JSON.parse(q.scene).review.drawing).toEqual({ motif: plan.motif, transition: scene.transition, marks: scene.marks })
    return route.fulfill({ json: { message: 'Too many distracting details.', revision: { marks: updated[reviews++] } } })
  })
  await page.goto('/?physics=2d')
  await storyboard(page, false)
  await page.locator('#home-strokes').click()
  await page.locator('#artist-idea').fill('Sound in motion')
  await page.locator('#artist-generate').click()
  await expect(page.locator('#artist-apply')).toBeVisible({ timeout: 30000 })
  expect(reviews).toBe(2)
  expect(new Set(frames).size).toBe(4)
  const notes = page.locator('#artist-preview figcaption')
  await expect(notes.first()).toContainText('Jev flagged · 20% → 70% · Redrawn')
  await expect(notes.last()).toContainText('Jev flagged · 61% · Kept original')
  await page.locator('#artist-apply').click()
  await expect(page.locator('#film-shelf .composition')).toContainText(plan.title)
  const [id] = await readdir(library)
  const film = JSON.parse(await readFile(library + '/' + id + '/film.json', 'utf8'))
  // Compile in the same JS runtime so trigonometric taper values round identically.
  const expected = await page.evaluate(async ({ plan, id }) => {
    const src = '/src/'
    const { compileSequence }: typeof import('../src/ai/sequence.ts') = await import(src + 'ai/sequence.ts')
    const { labelFilm }: typeof import('../src/story/composition.ts') = await import(src + 'story/composition.ts')
    return JSON.parse(JSON.stringify(labelFilm(compileSequence(plan), id, plan.title)))
  }, { id, plan: { ...plan, scenes: [{ ...plan.scenes[0], marks: updated[0] }, plan.scenes[1]] } })
  expect(film.strokes).toEqual(expected)
})

test('the local AI examples preview without a request, apply as one edit and restore', async ({ page }) => {
  let requests = 0
  page.on('request', request => { if (request.url().endsWith('/api/studio')) requests++ })
  await page.goto('/?physics=2d')
  await storyboard(page, false)
  await page.locator('#home-strokes').click()
  const title = page.locator('#drawing-name')
  const initial = await title.innerText()
  for (const [i, score] of examples.entries()) {
    await page.locator('#artist-example').selectOption(String(i))
    await expect(page.locator('#artist-preview canvas')).toHaveCount(score.scenes.length, { timeout: 15000 })
    await expect(page.locator('#artist-preview figcaption')).toContainText(score.scenes.map(s => s.meaning))
    await expect(title).toHaveText(initial)
  }
  expect(requests).toBe(0)
  const selected = examples.at(-1)!
  await page.locator('#artist-apply').click()
  await expect(title).toHaveText(selected.title)
  await expect(page.locator('#storyboard')).toBeHidden()
  await expect(page.locator('#film-shelf .composition')).toContainText(selected.title)
  await expect(page.locator('#format-chip')).toContainText('16:9')
  await page.locator('#undo').click()
  await expect(title).toHaveText(initial)
  await page.locator('#redo').click()
  await page.reload()
  await expect(title).toHaveText(selected.title)
  await expect(page.locator('#scene-list button')).toHaveCount(selected.scenes.length)
})

test('prompt, reference sheet, invalid replies and cancellation leave the open film intact until apply', async ({ page }) => {
  const previews: string[] = []
  await page.route('**/api/studio/jev/status', route => route.fulfill({ json: { automatic: true } }))
  await page.route('**/api/studio/jev', route => {
    const q = route.request().postDataJSON()
    expect(q.kind).toBe('scene')
    previews.push(q.required)
    return route.fulfill({ json: { kind: 'scene', subject: 0.92 } })
  })
  const jobs: {question: string, attachment: string, image?: string, intent: string}[] = []
  await page.route('**/api/studio', async route => {
    jobs.push(route.request().postDataJSON())
    if (jobs.length === 3) {
      await page.locator('#artist-cancel').click()
      await route.abort()
    } else await route.fulfill({json: jobs.length === 1 ? {} : examples[0]})
  })
  await page.goto('/?physics=2d')
  await storyboard(page, false)
  await page.locator('#home-strokes').click()
  const initial = await page.locator('#drawing-name').innerText()
  await page.locator('#artist-style').selectOption('Abstract')
  await page.locator('#artist-idea').fill('Music in motion')
  const generate = page.locator('#artist-generate')
  await generate.click()
  await expect(page.locator('#artist-status')).toContainText('That plan did not work')
  expect(jobs[0].question).toContain('Abstract')
  expect(jobs[0].question).toContain('Music in motion')
  expect(jobs[0].attachment).toBe('none')
  const png = await page.evaluate(() => document.createElement('canvas').toDataURL().split(',')[1])
  const ref = { name: 'ref.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') }
  await page.locator('#artist-files').setInputFiles([ref, ref])
  await expect(page.locator('#artist-sheet')).toBeVisible()
  await generate.click()
  await expect(page.locator('#artist-apply')).toBeVisible({ timeout: 15000 })
  expect(previews).toEqual(examples[0].scenes.map(s => s.meaning))
  await expect(page.locator('#artist-preview figcaption').first()).toContainText('Jev passed')
  expect(jobs[1].intent).toBe('compose')
  expect(jobs[1].attachment).toBe('photo')
  expect(jobs[1].image).toMatch(/^data:image\/jpeg;base64,/)
  await page.locator('#artist-clear').click()
  await expect(page.locator('#artist-apply')).toBeHidden()
  await generate.click()
  await expect(page.locator('#artist-status')).toContainText('Cancelled')
  await expect(page.locator('#drawing-name')).toHaveText(initial)
})

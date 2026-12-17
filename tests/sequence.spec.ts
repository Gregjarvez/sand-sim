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


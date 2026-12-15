import { expect, test } from '@playwright/test'
import { tab } from './lightbox-ui.ts'

test('the arm dials the table light in at the reveal and the film replays it exactly', async ({ page }) => {
  await page.goto('/?physics=2d')
  await expect(page.locator('body.art main:not([inert])')).toBeVisible({ timeout: 15000 })
  const runtime = await page.locator('#runtime').textContent()
  await tab(page, 'stage')
  await page.locator('#light-hue').evaluate((el: HTMLInputElement) => {
    el.value = '195'
    el.dispatchEvent(new Event('input'))
    el.dispatchEvent(new Event('change'))
  })
  await page.locator('#light-cue').selectOption('reveal')
  await expect(page.locator('#cue-note')).toContainText('arm turns the colour and tint knobs')
  await expect(page.locator('#runtime')).not.toHaveText(runtime!)
  const hash = () =>
    page.locator('.paper canvas').evaluate((canvas: HTMLCanvasElement) => {
      const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
      let h = 0
      for (let i = 0; i < data.length; i += 16) h = Math.imul(h ^ data[i], 16777619)
      return h
    })
  // Find the colour knob's turn on the film clock.
  let turning: string | undefined
  for (let p = 0.55; p < 1 && !turning; p += 0.01) {
    await page.locator('#position').fill(p.toFixed(3))
    if ((await page.locator('#attachment').textContent())?.includes('Turn · Colour knob')) turning = p.toFixed(3)
  }
  expect(turning).toBeDefined()
  const during = await hash()
  await page.locator('#position').fill('1')
  const end = await hash()
  expect(end).not.toBe(during)
  await page.locator('#position').fill(turning!)
  expect(await hash()).toBe(during)
  await page.locator('#light-cue').selectOption('none')
  await expect(page.locator('#runtime')).toHaveText(runtime!)
  await page.reload()
  await expect(page.locator('#light-cue')).toHaveValue('none')
})

test('the arm can dial the table light in before it draws', async ({ page }) => {
  await page.goto('/?physics=2d')
  await expect(page.locator('body.art main:not([inert])')).toBeVisible({ timeout: 15000 })
  const runtime = await page.locator('#runtime').textContent()
  await tab(page, 'stage')
  await page.locator('#light-cue').selectOption('opening')
  await expect(page.locator('#cue-note')).toContainText('Before drawing, the arm turns the colour and tint knobs')
  await expect(page.locator('#runtime')).not.toHaveText(runtime!)
  // The colour knob turns early in the film, before the arm holds its first tool.
  let turning: number | undefined
  let holding: number | undefined
  for (let p = 0; p < 0.5 && holding === undefined; p += 0.005) {
    await page.locator('#position').fill(p.toFixed(3))
    const label = await page.locator('#attachment').textContent()
    if (turning === undefined && label?.includes('Turn · Colour knob')) turning = p
    if (label && !/knob|Empty/.test(label)) holding = p
  }
  expect(turning).toBeDefined()
  expect(holding).toBeDefined()
  expect(turning!).toBeLessThan(holding!)
})

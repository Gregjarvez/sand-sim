import { rm } from 'node:fs/promises'
import type { Page } from '@playwright/test'

// The Lightbox Inspector shows one tab at a time.
export type Tab = 'draw' | 'photo' | 'stage' | 'camera' | 'sound'
export async function tab(page: Page, name: Tab) {
  await page.locator('#tab-' + name).click()
}

// Set the MP4 sound switch in the Export sheet and close it again.
export async function exportSound(page: Page, on: boolean) {
  await page.locator('#export').click()
  await page.locator('#sound').setChecked(on)
  await page.locator('#export-close').click()
}

// Set the Export sheet's loudness switch. Off, the film follows the Master volume.
export async function exportLoudness(page: Page, on: boolean) {
  await page.locator('#export').click()
  await page.locator('#loudness').setChecked(on)
  await page.locator('#export-close').click()
}

// Open the Export sheet and render the MP4 with its current options.
export async function exportFilm(page: Page) {
  await page.locator('#export').click()
  await page.locator('#render').click()
}

// Open the storyboard page: the library, or a new empty board.
export async function storyboard(page: Page, board = true) {
  await page.locator('#storyboard-open').click()
  if (!board) return
  await page.locator('#home-blank').click()
  await page.locator('#board-canvas').waitFor()
}

// Each worker has its own server and library. Start with none.
export const library = 'test-results/library-' + (process.env.TEST_PARALLEL_INDEX ?? '0')
export const emptyLibrary = () => rm(library, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 })

// Choose a small photo of two bars, optionally with a red dot, in the Photo tab.
export async function loadLines(page: Page, withAccent = false) {
  const png = await page.evaluate((withAccent) => {
    const canvas = document.createElement('canvas')
    canvas.width = 340
    canvas.height = 231
    const c = canvas.getContext('2d')!
    c.fillStyle = 'white'
    c.fillRect(0, 0, 340, 231)
    c.fillStyle = '#242424'
    c.fillRect(25, 40, 150, 150)
    c.fillRect(240, 40, 3, 150)
    c.fillStyle = 'white'
    c.fillRect(100, 40, 3, 150)
    if (withAccent) {
      c.fillStyle = '#dc2722'
      c.beginPath()
      c.arc(61, 115, 20, 0, Math.PI * 2)
      c.fill()
    }
    return canvas.toDataURL().split(',')[1]
  }, withAccent)
  const picker = page.waitForEvent('filechooser')
  await tab(page, 'photo')
  await page.locator('#choose-image').click()
  await (await picker).setFiles({ name: 'lines.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
}

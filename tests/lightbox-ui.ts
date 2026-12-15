import type { Page } from '@playwright/test'

// The Lightbox Inspector shows one tab at a time.
export type Tab = 'draw' | 'photo' | 'compose' | 'stage' | 'camera' | 'sound'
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

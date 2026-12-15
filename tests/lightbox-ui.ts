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

// The library lives on the server, so tests share it. Start with none.
export const library = 'test-results/library'
export const emptyLibrary = () => rm(library, { recursive: true, force: true })

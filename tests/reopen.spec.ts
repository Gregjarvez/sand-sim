import { expect, test, type Page } from '@playwright/test'
import { tab } from './lightbox-ui'

const ready = (page: Page) => expect(page.locator('main')).not.toHaveAttribute('inert')
const length = async (page: Page) => (await page.locator('#clock').innerText()).split('/ ')[1]
const measured = (page: Page) => page.evaluate(() => new Promise<string[]>(resolve => {
  const request = indexedDB.open('sand-open-drawing', 1)
  request.onupgradeneeded = () => request.result.createObjectStore('open')
  request.onsuccess = () => {
    const kept = request.result.transaction('open').objectStore('open').get('rehearsals')
    kept.onsuccess = () => {
      request.result.close()
      resolve((kept.result ?? []).map((r: { key: string }) => r.key))
    }
  }
}))
const forget = (page: Page) => page.evaluate(() => new Promise<void>(resolve => {
  const request = indexedDB.open('sand-open-drawing', 1)
  request.onsuccess = () => {
    const tx = request.result.transaction('open', 'readwrite')
    tx.objectStore('open').delete('rehearsals')
    tx.oncomplete = () => { request.result.close(); resolve() }
  }
}))
// Count the sand workers the page starts, and hold their answers back.
async function holdWorkers(page: Page) {
  await page.addInitScript(() => {
    const state = window as unknown as { scans: number; release: () => void }
    const open = new Promise<void>(resolve => { state.release = resolve })
    state.scans = 0
    const Original = Worker
    window.Worker = class extends Original {
      constructor(url: string | URL, options?: WorkerOptions) {
        super(url, options)
        if (!String(url).includes('sandChange')) return
        state.scans++
        const post = this.postMessage.bind(this)
        this.postMessage = (message: unknown) => void open.then(() => post(message))
      }
    }
  })
}
const scans = (page: Page) => page.evaluate(() => (window as unknown as { scans: number }).scans)

test('a film without measurements opens first and takes the same pace from a worker', async ({ page }) => {
  await page.goto('/?physics=2d')
  await ready(page)
  await page.locator('#performance').click()
  const paced = await length(page)
  await expect.poll(() => measured(page)).toHaveLength(1)
  const keys = await measured(page)
  await forget(page)

  await holdWorkers(page)
  await page.reload()
  await ready(page)
  // The film can be watched, but its final length is not known yet.
  expect(await scans(page)).toBe(1)
  await expect(page.locator('#replay')).toBeEnabled()
  await expect(page.locator('#export')).toBeDisabled()
  await expect(page.locator('#film-review')).toBeDisabled()
  expect(await length(page)).not.toBe(paced)
  await page.locator('#position').fill('0.5')

  await page.evaluate(() => (window as unknown as { release: () => void }).release())
  // Moving all of the sand again takes a few seconds.
  await expect(page.locator('#export')).toBeEnabled({ timeout: 30_000 })
  await expect(page.locator('#film-review')).toBeEnabled()
  expect(await length(page)).toBe(paced)
  await expect.poll(() => measured(page)).toEqual(keys)

  // The next visit has nothing to measure.
  await page.reload()
  await ready(page)
  expect(await scans(page)).toBe(0)
  await expect(page.locator('#export')).toBeEnabled()
  expect(await length(page)).toBe(paced)
})

test('a changed machine keeps new measurements for the next visit', async ({ page }) => {
  await page.goto('/?physics=2d')
  await ready(page)
  await page.locator('#performance').click()
  await expect.poll(() => measured(page)).toHaveLength(1)
  await tab(page, 'stage')
  await page.locator('#head').evaluate((menu: HTMLSelectElement) => {
    menu.value = 'wheel'
    menu.dispatchEvent(new Event('change', { bubbles: true }))
  })
  const paced = await length(page)
  await expect.poll(() => measured(page)).toHaveLength(2)
  await holdWorkers(page)
  await page.reload()
  await ready(page)
  expect(await scans(page)).toBe(0)
  expect(await length(page)).toBe(paced)
})

test('an edit while the sand is measured drops the old measurement', async ({ page }) => {
  await page.goto('/?physics=2d')
  await ready(page)
  await page.locator('#performance').click()
  await expect.poll(() => measured(page)).toHaveLength(1)
  await forget(page)
  await holdWorkers(page)
  await page.reload()
  await ready(page)
  await expect(page.locator('#export')).toBeDisabled()
  await page.locator('#lotus').click()
  await expect(page.locator('#export')).toBeEnabled()
  const paced = await length(page)
  await page.evaluate(() => (window as unknown as { release: () => void }).release())
  await page.waitForTimeout(500)
  expect(await length(page)).toBe(paced)
})

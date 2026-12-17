import assert from 'node:assert/strict'
import test from 'node:test'
import { dateGroup, formatBytes, photoBytes } from '../src/app/photo/library.ts'

test('photos are grouped by the day they were added', () => {
  const now = new Date(2026, 11, 13, 15, 30).getTime()
  assert.equal(dateGroup(new Date(2026, 11, 13, 0, 5).getTime(), now), 'Today')
  assert.equal(dateGroup(new Date(2026, 11, 12, 23, 59).getTime(), now), 'Yesterday')
  assert.equal(dateGroup(new Date(2026, 11, 7, 9).getTime(), now), 'Previous 7 days')
  assert.equal(dateGroup(new Date(2026, 11, 6, 23).getTime(), now), 'December 2026')
  assert.equal(dateGroup(new Date(2025, 10, 2).getTime(), now), 'November 2025')
})

test('library sizes read naturally and count every stored preview', () => {
  assert.equal(formatBytes(512), '512 B')
  assert.equal(formatBytes(1536), '1.5 KB')
  assert.equal(formatBytes(280 * 1024), '280 KB')
  assert.equal(formatBytes(3.25 * 1024 ** 3), '3.3 GB')
  const file = new Blob([new Uint8Array(1000)])
  assert.equal(photoBytes({ file, thumbnail: 'x'.repeat(200) }), 1200)
  assert.equal(photoBytes({ file, thumbnail: 'x'.repeat(200), output: { thumbnail: 'y'.repeat(50) } }), 1250)
})

import assert from 'node:assert/strict'
import test from 'node:test'
import { crop, estimateBytes, fileName, formatTime, formats, frameSize } from '../src/lightbox/delivery.ts'

test('every format is a centred crop of the vertical picture', () => {
  for (const key of Object.keys(formats)) {
    const area = crop(key)
    assert.equal(area.x, 0)
    assert.equal(area.width, 1080)
    assert.ok(area.y >= 0 && area.y + area.height <= 1920)
    assert.equal(area.y, 1920 - area.y - area.height)
  }
  assert.deepEqual(crop('vertical'), { x: 0, y: 0, width: 1080, height: 1920 })
})

test('frame sizes stay even for H.264 at every quality', () => {
  assert.deepEqual(frameSize('vertical', 'final'), { width: 1080, height: 1920 })
  assert.deepEqual(frameSize('vertical', 'draft'), { width: 720, height: 1280 })
  for (const format of Object.keys(formats))
    for (const quality of ['final', 'standard', 'draft']) {
      const { width, height } = frameSize(format, quality)
      assert.equal(width % 2, 0)
      assert.equal(height % 2, 0)
    }
})

test('file names describe the drawing, format and date', () => {
  const date = new Date(2026, 11, 13, 9, 5)
  assert.equal(fileName('Moon River', 'vertical', 'mp4', date), 'sand-moon-river-9x16-20261213-0905.mp4')
  assert.equal(fileName('Crème brûlée!', 'feed', 'png', date, 'final'), 'sand-creme-brulee-4x5-final-20261213-0905.png')
  assert.equal(fileName('***', 'square', 'mp4', date, '4x'), 'sand-lightbox-1x1-4x-20261213-0905.mp4')
})

test('times and sizes read naturally', () => {
  assert.equal(formatTime(16.76), '16.8s')
  assert.equal(formatTime(75), '1:15')
  assert.equal(formatTime(3725), '1:02:05')
  const bytes = estimateBytes(1080, 1920, 60, 10, true)
  assert.ok(bytes > 50e6 && bytes < 70e6)
})

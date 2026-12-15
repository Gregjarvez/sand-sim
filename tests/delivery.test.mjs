import assert from 'node:assert/strict'
import test from 'node:test'
import {
  crop,
  estimateBytes,
  fileName,
  fits,
  formatTime,
  formats,
  frameSize,
  fullFormat,
  orientationOf,
  orientations,
  pictureSize,
} from '../src/lightbox/delivery.ts'

test('every format is a centred crop of the picture it is cut from', () => {
  for (const orientation of Object.keys(orientations)) {
    const picture = orientations[orientation]
    for (const key of Object.keys(formats)) {
      if (!fits(key, orientation)) continue
      const area = crop(key, orientation)
      assert.ok(area.x >= 0 && area.x + area.width <= picture.width)
      assert.ok(area.y >= 0 && area.y + area.height <= picture.height)
      assert.equal(area.x, picture.width - area.x - area.width)
      assert.equal(area.y, picture.height - area.y - area.height)
    }
    assert.deepEqual(crop(fullFormat[orientation], orientation), { x: 0, y: 0, width: picture.width, height: picture.height })
  }
  assert.deepEqual(crop('vertical'), { x: 0, y: 0, width: 1080, height: 1920 })
  assert.deepEqual(crop('square', 'landscape'), { x: 420, y: 0, width: 1080, height: 1080 })
})

test('a format chooses the frame it is cut from', () => {
  assert.equal(orientationOf('landscape', 'portrait'), 'landscape')
  assert.equal(orientationOf('feed', 'landscape'), 'portrait')
  assert.equal(orientationOf('square', 'landscape'), 'landscape')
  assert.equal(orientationOf('square', 'portrait'), 'portrait')
  assert.ok(!fits('feed', 'landscape'))
  assert.ok(!fits('vertical', 'landscape'))
  assert.deepEqual(frameSize('landscape', 'final'), { width: 1920, height: 1080 })
  assert.deepEqual(pictureSize('landscape', 'draft'), { width: 1280, height: 720 })
  assert.deepEqual(frameSize('landscape', 'uhd'), { width: 3840, height: 2160 })
  assert.deepEqual(frameSize('vertical', 'uhd30'), { width: 2160, height: 3840 })
  assert.deepEqual(pictureSize('portrait', 'uhd'), { width: 2160, height: 3840 })
})

test('frame sizes stay even for H.264 at every quality', () => {
  assert.deepEqual(frameSize('vertical', 'final'), { width: 1080, height: 1920 })
  assert.deepEqual(frameSize('vertical', 'draft'), { width: 720, height: 1280 })
  for (const format of Object.keys(formats))
    for (const quality of ['final', 'standard', 'uhd', 'uhd30', 'draft']) {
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
  assert.equal(fileName('Bloom', 'landscape', 'mp4', date), 'sand-bloom-16x9-20261213-0905.mp4')
})

test('times and sizes read naturally', () => {
  assert.equal(formatTime(16.76), '16.8s')
  assert.equal(formatTime(75), '1:15')
  assert.equal(formatTime(3725), '1:02:05')
  const bytes = estimateBytes(1080, 1920, 60, 10, true)
  assert.ok(bytes > 50e6 && bytes < 70e6)
})

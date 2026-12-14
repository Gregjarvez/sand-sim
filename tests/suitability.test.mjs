import assert from 'node:assert/strict'
import test from 'node:test'
import { assessSandFit, isGoodFit, refineSandFit } from '../src/lightbox/suitability.ts'

function makeImage(w, h, paint) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const v = Math.max(0, Math.min(255, Math.round(paint(x, y, w, h) * 255)))
      const i = (y * w + x) * 4
      data[i] = v
      data[i + 1] = v
      data[i + 2] = v
      data[i + 3] = 255
    }
  }
  return data
}

test('high-contrast backlit silhouette scores as a strong sand fit', () => {
  const w = 150, h = 100
  const pixels = makeImage(w, h, (x, y) => {
    const cx = x - 75, cy = y - 58
    const inFigure = cx * cx + cy * cy < 26 * 26 || y > 76
    return inFigure ? 0.08 : 0.92
  })
  const fit = assessSandFit(pixels, w, h, 1500, 1000)
  assert.equal(fit.tier, 'strong')
  assert.ok(fit.score >= 74, `expected >= 74, got ${fit.score}`)
  assert.equal(isGoodFit(fit), true)
  assert.ok(fit.reasons.includes('High contrast'))
  assert.ok(fit.reasons.includes('Glowing highlights'))
})

test('flat low-contrast grey image is flagged as weak for sand', () => {
  const w = 120, h = 80
  const pixels = makeImage(w, h, (x, y) => 0.48 + 0.04 * Math.sin(x / 10) * Math.cos(y / 10))
  const fit = assessSandFit(pixels, w, h)
  assert.equal(isGoodFit(fit), false)
  assert.ok(fit.score < 45, `expected < 45, got ${fit.score}`)
  assert.ok(fit.reasons.includes('Low contrast'))
})

test('mostly black slab with no highlights scores low', () => {
  const w = 120, h = 80
  const pixels = makeImage(w, h, (x, y) => (x > 50 && x < 70 && y > 35 && y < 45 ? 0.25 : 0.05))
  const fit = assessSandFit(pixels, w, h)
  assert.equal(isGoodFit(fit), false)
  assert.ok(fit.reasons.includes('Few highlights'))
})

test('dense pixel-level noise is penalized as busy texture', () => {
  const w = 120, h = 80
  let seed = 42
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const pixels = makeImage(w, h, () => (rand() > 0.5 ? 0.95 : 0.05))
  const fit = assessSandFit(pixels, w, h)
  assert.notEqual(fit.tier, 'strong')
  assert.ok(fit.reasons.includes('Busy texture'))
})

test('portrait photo with clean margins outscores portrait with busy borders', () => {
  const w = 80, h = 120
  const clean = makeImage(w, h, (x, y) => (Math.hypot(x - 40, y - 55) < 22 ? 0.1 : 0.92))
  const busy = makeImage(w, h, (x, y) => {
    if (x < 10 || x >= w - 10) return (x + y) % 2 ? 0.95 : 0.05
    return Math.hypot(x - 40, y - 55) < 22 ? 0.1 : 0.92
  })
  const cleanFit = assessSandFit(clean, w, h, 800, 1200)
  const busyFit = assessSandFit(busy, w, h, 800, 1200)
  assert.ok(cleanFit.score > busyFit.score, `expected ${cleanFit.score} > ${busyFit.score}`)
})

test('refineSandFit rewards a clear isolated subject and marks fit refined', () => {
  const base = {
    score: 68,
    tier: 'good',
    label: 'Good fit',
    reasons: ['High contrast'],
    suggestion: 'Fine quartz · Relief 0',
  }
  const n = 400
  const focus = new Float32Array(n)
  const contour = new Float32Array(n)
  for (let i = 0; i < 120; i++) focus[i] = 0.9
  for (let i = 0; i < 30; i++) contour[i] = 0.8
  const refined = refineSandFit(base, { focus, contour })
  assert.equal(refined.refined, true)
  assert.ok(refined.score > base.score)
  assert.equal(refined.tier, 'strong')
  assert.ok(refined.reasons.includes('Clear subject'))
})

test('refineSandFit flags a subject too small to read on a phone', () => {
  const base = {
    score: 68,
    tier: 'good',
    label: 'Good fit',
    reasons: ['High contrast', 'Clear subject'],
    suggestion: 'Fine quartz · Relief 0',
  }
  const n = 1000
  const focus = new Float32Array(n)
  const contour = new Float32Array(n)
  for (let i = 0; i < 40; i++) focus[i] = 0.9
  for (let i = 0; i < 50; i++) contour[i] = 0.8
  const refined = refineSandFit(base, { focus, contour })
  assert.ok(refined.score < base.score)
  assert.equal(refined.reasons[0], 'Small on a phone')
  assert.ok(!refined.reasons.includes('Clear subject'))
  assert.equal(refined.suggestion, 'Trim closer to the subject')

  // A landscape with no single subject is not penalised for it.
  const open = refineSandFit(base, { focus: new Float32Array(n), contour })
  assert.ok(open.score >= base.score)
  assert.ok(!open.reasons.includes('Small on a phone'))
})

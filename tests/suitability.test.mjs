import assert from 'node:assert/strict'
import test from 'node:test'
import { assessSandFit, fitVersion, isGoodFit, isStaleFit, refineSandFit } from '../src/lightbox/suitability.ts'

function makeColourImage(w, h, paint) {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [r, g, b] = paint(x, y, w, h)
      const i = (y * w + x) * 4
      data[i] = r
      data[i + 1] = g
      data[i + 2] = b
      data[i + 3] = 255
    }
  }
  return data
}

// A ring outline, like a cat's head in a colouring page, drawn in ink on paper.
function ringLine(x, y, cx, cy, r) {
  return Math.abs(Math.hypot(x - cx, y - cy) - r) < 1.2
}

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
  assert.equal(fit.label, 'Too dark')
  assert.ok(fit.reasons.includes('Mostly dark'))
})

test('dark line art on white scores as a strong fit, not washed out', () => {
  const w = 150, h = 102
  const pixels = makeImage(w, h, (x, y) =>
    ringLine(x, y, 75, 50, 30) || ringLine(x, y, 64, 44, 4) || ringLine(x, y, 86, 44, 4) || (y === 62 && x > 68 && x < 82)
      ? 0.05
      : 0.98,
  )
  const fit = assessSandFit(pixels, w, h)
  assert.equal(fit.tier, 'strong', `got ${fit.label} · ${fit.score}`)
  assert.ok(fit.reasons.includes('Dark lines on a light ground'))
})

test('the same line art in white on black is a strong candidate for carving', () => {
  const w = 150, h = 102
  const pixels = makeImage(w, h, (x, y) =>
    ringLine(x, y, 75, 50, 30) || ringLine(x, y, 64, 44, 4) || ringLine(x, y, 86, 44, 4) || (y === 62 && x > 68 && x < 82)
      ? 0.98
      : 0.02,
  )
  const fit = assessSandFit(pixels, w, h)
  assert.equal(fit.tier, 'strong', `got ${fit.label} · ${fit.score}`)
  assert.ok(fit.reasons.includes('Light lines on a dark ground'))
  assert.match(fit.suggestion, /carve/i)
})

test('a broad moon earns a sweep while isolated or scattered lights on black stay low', () => {
  const w = 150, h = 102
  const score = (lit) => assessSandFit(makeImage(w, h, (x, y) => lit(x, y) ? 0.98 : 0.02), w, h)
  const moon = score((x, y) => Math.hypot(x - 65, y - 48) < 25)
  assert.equal(moon.tier, 'strong')
  assert.ok(moon.reasons.includes('Light framed by shadow'))
  assert.match(moon.suggestion, /rim/i)
  assert.equal(isGoodFit(score((x, y) => Math.hypot(x - 65, y - 48) < 6)), false)
  assert.equal(isGoodFit(score((x, y) => x % 5 === 0 && y % 5 === 0)), false)
})

test('pale sketch lines on white are flagged as faint', () => {
  const w = 150, h = 102
  const pixels = makeImage(w, h, (x, y) => (ringLine(x, y, 75, 50, 30) ? 0.8 : 0.96))
  const fit = assessSandFit(pixels, w, h)
  assert.equal(isGoodFit(fit), false)
  assert.ok(fit.reasons.includes('Faint lines'))
})

test('a subject set apart only by colour is flagged', () => {
  const w = 150, h = 102
  // A red disc on green leaves of the same brightness, with soft texture.
  const pixels = makeColourImage(w, h, (x, y) => {
    const wobble = 10 * Math.sin(x / 5) * Math.cos(y / 6)
    return Math.hypot(x - 75, y - 51) < 30 ? [220 + wobble, 90, 70] : [70, 140 + wobble, 60]
  })
  const fit = assessSandFit(pixels, w, h)
  assert.equal(isGoodFit(fit), false)
  assert.ok(fit.reasons.includes('Subject differs only in colour'), fit.reasons.join(', '))
  assert.match(fit.suggestion, /not colour/)

  // The same shapes in light and dark are not.
  const tonal = makeColourImage(w, h, (x, y) => (Math.hypot(x - 75, y - 51) < 30 ? [40, 30, 30] : [230, 235, 225]))
  assert.ok(!assessSandFit(tonal, w, h).reasons.includes('Subject differs only in colour'))
})

test('scores from an earlier formula are stale', () => {
  const fresh = assessSandFit(makeImage(40, 30, (x) => x / 40), 40, 30)
  assert.equal(fresh.version, fitVersion)
  assert.equal(isStaleFit(fresh), false)
  assert.equal(isStaleFit({ ...fresh, version: fitVersion - 1 }), true)
  assert.equal(isStaleFit({ ...fresh, version: undefined }), true)
  assert.equal(isStaleFit(undefined), true)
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

export type FitTier = 'strong' | 'good' | 'fair' | 'tricky'

export type PhotoFit = {
  score: number
  tier: FitTier
  label: string
  reasons: string[]
  suggestion: string
  refined?: boolean
}

const trayAspect = 1360 / 924
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))

// Score how naturally a photograph translates to backlit monochrome sand depth.
// Pure pixel math so it runs instantly on library import and search thumbnails.
export function assessSandFit(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
  naturalWidth = w,
  naturalHeight = h,
): PhotoFit {
  const count = w * h
  if (!count || pixels.length < count * 4) {
    return {
      score: 0,
      tier: 'tricky',
      label: 'Unreadable',
      reasons: ['Empty image'],
      suggestion: 'Try a PNG or JPEG',
    }
  }

  const luma = new Float32Array(count)
  const hist = new Uint32Array(256)
  let sum = 0
  let brightCount = 0
  let darkCount = 0
  for (let i = 0; i < count; i++) {
    const k = i * 4
    const v = (0.2126 * pixels[k] + 0.7152 * pixels[k + 1] + 0.0722 * pixels[k + 2]) / 255
    luma[i] = v
    sum += v
    hist[Math.min(255, Math.floor(v * 255))]++
    if (v >= 0.72) brightCount++
    if (v <= 0.3) darkCount++
  }

  const mean = sum / count
  let variance = 0
  for (let i = 0; i < count; i++) variance += (luma[i] - mean) ** 2
  const std = Math.sqrt(variance / count)

  const percentile = (fraction: number) => {
    const target = count * fraction
    let seen = 0
    for (let i = 0; i < 256; i++) {
      seen += hist[i]
      if (seen >= target) return i / 255
    }
    return 1
  }
  const p05 = percentile(0.05)
  const p95 = percentile(0.95)
  const spread = p95 - p05
  const brightShare = brightCount / count
  const darkShare = darkCount / count

  // Separate coherent shapes (blurred gradient) from fine grain/clutter noise.
  const smooth = new Float32Array(count)
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - 1) * w
    const y1 = y * w
    const y2 = Math.min(h - 1, y + 1) * w
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - 1)
      const x2 = Math.min(w - 1, x + 1)
      smooth[y1 + x] =
        (luma[y0 + x0] +
          luma[y0 + x] +
          luma[y0 + x2] +
          luma[y1 + x0] +
          luma[y1 + x] +
          luma[y1 + x2] +
          luma[y2 + x0] +
          luma[y2 + x] +
          luma[y2 + x2]) /
        9
    }
  }

  let macroEdgeSum = 0
  let microNoiseSum = 0
  let strongEdgeCount = 0
  let lowerBright = 0
  let lowerDark = 0
  const lowerStart = Math.floor(h * 0.55)
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x
      const gx = smooth[i + 1] - smooth[i - 1]
      const gy = smooth[i + w] - smooth[i - w]
      const edge = Math.hypot(gx, gy)
      macroEdgeSum += edge
      if (edge > 0.12) strongEdgeCount++
      microNoiseSum += Math.abs(luma[i] - smooth[i])
      if (y >= lowerStart) {
        if (luma[i] >= 0.72) lowerBright++
        if (luma[i] <= 0.32) lowerDark++
      }
    }
  }
  const inner = Math.max(1, (w - 2) * (h - 2))
  const strongEdgeShare = strongEdgeCount / inner
  const microNoise = microNoiseSum / inner
  const cleanRatio = macroEdgeSum / (microNoiseSum + 1e-4)

  // 1. Contrast & dynamic range (0..36)
  const spreadFactor = clamp((spread - 0.18) / 0.62)
  const stdFactor = clamp((std - 0.1) / 0.2)
  const contrastPoints = 36 * (0.65 * spreadFactor + 0.35 * stdFactor)

  // 2. Highlight glow & shadow anchor balance (0..28)
  const hasLight = clamp(brightShare / 0.14) * clamp((0.92 - brightShare) / 0.22)
  const hasDark = clamp(darkShare / 0.14) * clamp((0.92 - darkShare) / 0.22)
  const balancePoints = 28 * (0.5 * hasLight + 0.5 * hasDark)

  // 3. Structural clarity vs. high-frequency clutter (0..24)
  const edgePresence = clamp(strongEdgeShare / 0.03) * clamp((0.46 - strongEdgeShare) / 0.24)
  const noisePenalty = clamp((microNoise - 0.055) / 0.085)
  const ratioFactor = clamp((cleanRatio - 1.1) / 2.4)
  const clarityPoints = 24 * (0.55 * edgePresence + 0.45 * ratioFactor) * (1 - 0.65 * noisePenalty)

  // 4. 3:2 glass framing & clean margin extension (0..12)
  const aspect = naturalWidth / Math.max(1, naturalHeight)
  const ratioError = Math.abs(Math.log(aspect / trayAspect))
  let marginNoise = 0
  if (ratioError > 0.25) {
    const vertical = aspect > trayAspect
    const strip = Math.max(1, Math.floor((vertical ? h : w) * 0.1))
    let borderSum = 0
    let borderCount = 0
    if (vertical) {
      for (let y = 0; y < strip; y++)
        for (let x = 0; x < w; x++) {
          borderSum += Math.abs(luma[y * w + x] - smooth[y * w + x])
          borderSum += Math.abs(luma[(h - 1 - y) * w + x] - smooth[(h - 1 - y) * w + x])
          borderCount += 2
        }
    } else {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < strip; x++) {
          borderSum += Math.abs(luma[y * w + x] - smooth[y * w + x])
          borderSum += Math.abs(luma[y * w + (w - 1 - x)] - smooth[y * w + (w - 1 - x)])
          borderCount += 2
        }
    }
    marginNoise = borderSum / Math.max(1, borderCount)
  }
  const aspectFactor = clamp(1 - ratioError / 1.1)
  const marginClean = clamp(1 - marginNoise / 0.08)
  const framingPoints = 12 * Math.max(aspectFactor, 0.78 * marginClean)

  const score = Math.round(clamp(contrastPoints + balancePoints + clarityPoints + framingPoints, 0, 100))

  const tooFlat = spread < 0.36 || std < 0.13
  const tooBusy = microNoise > 0.082 || (strongEdgeShare > 0.34 && cleanRatio < 1.55)
  const tooDark = mean < 0.22 && brightShare < 0.08
  const tooBright = mean > 0.84 && darkShare < 0.08
  const tightCrop = ratioError > 0.42 && marginNoise > 0.038

  let tier: FitTier
  let label: string
  if (score >= 74 && !tooBusy) {
    tier = 'strong'
    label = 'Strong fit'
  } else if (score >= 56 && !tooBusy) {
    tier = 'good'
    label = 'Good fit'
  } else if (score >= 38) {
    tier = 'fair'
    label = tooBusy ? 'Busy detail' : tooFlat ? 'Needs contrast' : tooDark ? 'Very dark' : 'Fair fit'
  } else {
    tier = 'tricky'
    label = tooBusy ? 'Too busy' : tooDark ? 'Too dark' : tooBright ? 'Washed out' : 'Flat light'
  }

  const reasons: string[] = []
  if (spread >= 0.62 && std >= 0.21) reasons.push('High contrast')
  else if (tooFlat) reasons.push('Low contrast')

  if (brightShare >= 0.14 && brightShare <= 0.68 && darkShare >= 0.14) reasons.push('Glowing highlights')
  else if (tooDark) reasons.push('Few highlights')
  else if (tooBright) reasons.push('Few dark shadows')

  if (!tooBusy && cleanRatio >= 2.2 && strongEdgeShare >= 0.025) reasons.push('Clean contours')
  else if (tooBusy) reasons.push('Busy texture')

  if (tightCrop) reasons.push('Busy crop edges')
  else if (ratioError <= 0.22 && reasons.length < 3) reasons.push('3:2 framing')

  const lowerPixels = Math.max(1, (h - 1 - lowerStart) * (w - 2))
  const lowerRich = lowerBright / lowerPixels > 0.08 && lowerDark / lowerPixels > 0.18
  let suggestion = 'Fine quartz · Relief 0'
  if (tooFlat) suggestion = 'Boost Contrast · Volcanic basalt'
  else if (tooBusy) suggestion = 'Lower Detail · 2 passes'
  else if (lowerRich && aspect >= 1.2) suggestion = 'River or Basalt · try Relief'
  else if (brightShare >= 0.22 && darkShare >= 0.22 && cleanRatio >= 2.3) suggestion = 'River sand · try Reveal light'

  return { score, tier, label, reasons: reasons.slice(0, 3), suggestion }
}

// Optionally sharpen the score once local U2-Net subject and TEED contour maps exist.
export function refineSandFit(base: PhotoFit, guidance: { focus: Float32Array; contour: Float32Array }): PhotoFit {
  const { focus, contour } = guidance
  const n = Math.min(focus.length, contour.length)
  if (!n) return base
  let subjectPixels = 0
  let contourPixels = 0
  for (let i = 0; i < n; i++) {
    if (focus[i] > 0.5) subjectPixels++
    if (contour[i] > 0.35) contourPixels++
  }
  const subjectShare = subjectPixels / n
  const contourShare = contourPixels / n
  let delta = 0
  let reasons = [...base.reasons]
  let suggestion = base.suggestion
  // The glass fills about a third of a 9:16 phone frame, so a small subject
  // turns to a speck in the feed. Landscapes without one are left alone.
  if (subjectShare >= 0.18 && subjectShare <= 0.72) {
    delta += 6
    if (!reasons.includes('Clear subject')) reasons.unshift('Clear subject')
  } else if (subjectShare >= 0.015 && subjectShare < 0.18) {
    delta -= subjectShare < 0.06 ? 5 : 2
    reasons = ['Small on a phone', ...reasons.filter((reason) => reason !== 'Clear subject')]
    suggestion = 'Trim closer to the subject'
  }
  if (contourShare >= 0.02 && contourShare <= 0.22) delta += 3
  else if (contourShare > 0.32) delta -= 6

  const score = Math.round(clamp(base.score + delta, 0, 100))
  const tier: FitTier = score >= 74 ? 'strong' : score >= 56 ? 'good' : score >= 38 ? 'fair' : 'tricky'
  const label =
    tier === 'strong'
      ? 'Strong fit'
      : tier === 'good'
        ? 'Good fit'
        : tier === 'fair'
          ? base.tier === 'fair'
            ? base.label
            : 'Fair fit'
          : base.label
  return { ...base, score, tier, label, reasons: reasons.slice(0, 3), suggestion, refined: true }
}

export function isGoodFit(fit?: PhotoFit) {
  return fit?.tier === 'strong' || fit?.tier === 'good'
}

export function assessImage(image: HTMLImageElement): PhotoFit {
  const naturalWidth = image.naturalWidth || image.width || 1
  const naturalHeight = image.naturalHeight || image.height || 1
  const scale = Math.min(1, 160 / naturalWidth, 110 / naturalHeight)
  const w = Math.max(8, Math.round(naturalWidth * scale))
  const h = Math.max(8, Math.round(naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)
  return assessSandFit(data, w, h, naturalWidth, naturalHeight)
}

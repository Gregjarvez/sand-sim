export type FitTier = 'strong' | 'good' | 'fair' | 'tricky'

export type PhotoFit = {
  score: number
  tier: FitTier
  label: string
  reasons: string[]
  suggestion: string
  refined?: boolean
  // Scores saved by an older formula are scored again.
  version?: number
}

export const fitVersion = 2

const trayAspect = 1360 / 924
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
const tierFor = (score: number): FitTier =>
  score >= 74 ? 'strong' : score >= 56 ? 'good' : score >= 38 ? 'fair' : 'tricky'

// Score how well a picture survives the trip to backlit sand. The converter
// keeps brightness, not colour: bright areas stay clear glass, dark areas fill
// with an even pour. A dark subject on a light ground reads best. Detail inside
// deep shadow is lost, and shapes that differ from their surroundings only in
// colour blend into one tone. Pure pixel math, so it runs instantly on library
// import and search thumbnails.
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
      version: fitVersion,
    }
  }

  const luma = new Float32Array(count)
  // Two opponent colour axes, red–green and yellow–blue.
  const hueA = new Float32Array(count)
  const hueB = new Float32Array(count)
  const hist = new Uint32Array(256)
  let sum = 0
  let brightCount = 0
  let darkCount = 0
  let litCount = 0
  for (let i = 0; i < count; i++) {
    const k = i * 4
    const r = pixels[k] / 255
    const g = pixels[k + 1] / 255
    const b = pixels[k + 2] / 255
    const v = 0.2126 * r + 0.7152 * g + 0.0722 * b
    luma[i] = v
    hueA[i] = r - g
    hueB[i] = (r + g) / 2 - b
    sum += v
    hist[Math.min(255, Math.floor(v * 255))]++
    if (v >= 0.72) brightCount++
    if (v <= 0.3) darkCount++
    if (v >= 0.45) litCount++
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
  const p01 = percentile(0.01)
  const p05 = percentile(0.05)
  const p50 = percentile(0.5)
  const p95 = percentile(0.95)
  const brightShare = brightCount / count
  const darkShare = darkCount / count
  const litShare = litCount / count

  // The ground is the tone around the edge of the frame.
  let groundSum = 0
  let groundCount = 0
  const ring = Math.max(1, Math.round(Math.min(w, h) * 0.04))
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (x < ring || y < ring || x >= w - ring || y >= h - ring) {
        groundSum += luma[y * w + x]
        groundCount++
      }
  const ground = groundSum / Math.max(1, groundCount)
  // Line art, cartoons and bright backgrounds: little sand, and every dark
  // line is drawn in it.
  const lightGround = ground >= 0.66 && p50 >= 0.6
  const ink = lightGround ? clamp((ground - p01 - 0.2) / 0.4) : 0
  // A near-black ground: the whole tray is poured and the light lifted out.
  const blackGround = ground <= 0.07 && p50 <= 0.25

  // Separate coherent shapes (blurred gradient) from fine grain/clutter noise.
  const blur = (src: Float32Array) => {
    const out = new Float32Array(count)
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - 1) * w
      const y1 = y * w
      const y2 = Math.min(h - 1, y + 1) * w
      for (let x = 0; x < w; x++) {
        const x0 = Math.max(0, x - 1)
        const x2 = Math.min(w - 1, x + 1)
        out[y1 + x] =
          (src[y0 + x0] +
            src[y0 + x] +
            src[y0 + x2] +
            src[y1 + x0] +
            src[y1 + x] +
            src[y1 + x2] +
            src[y2 + x0] +
            src[y2 + x] +
            src[y2 + x2]) /
          9
      }
    }
    return out
  }
  const smooth = blur(luma)
  const smoothA = blur(hueA)
  const smoothB = blur(hueB)

  let macroEdgeSum = 0
  let colourEdgeSum = 0
  let microNoiseSum = 0
  let strongEdgeCount = 0
  // Strong edges with a lit side. An edge between two shadows vanishes in a
  // deep pour.
  let visibleEdgeCount = 0
  // Thin bright lines: pixels much lighter than their blurred surroundings.
  let ridgeCount = 0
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
      colourEdgeSum += Math.hypot(
        smoothA[i + 1] - smoothA[i - 1],
        smoothA[i + w] - smoothA[i - w],
        smoothB[i + 1] - smoothB[i - 1],
        smoothB[i + w] - smoothB[i - w],
      )
      if (edge > 0.12) {
        strongEdgeCount++
        if (Math.max(smooth[i + 1], smooth[i - 1], smooth[i + w], smooth[i - w]) > 0.45) visibleEdgeCount++
      }
      microNoiseSum += Math.abs(luma[i] - smooth[i])
      if (luma[i] - smooth[i] > 0.08 && luma[i] > 0.2) ridgeCount++
      if (y >= lowerStart) {
        if (luma[i] >= 0.72) lowerBright++
        if (luma[i] <= 0.32) lowerDark++
      }
    }
  }
  const inner = Math.max(1, (w - 2) * (h - 2))
  const strongEdgeShare = strongEdgeCount / inner
  const visibleEdgeShare = visibleEdgeCount / inner
  const microNoise = microNoiseSum / inner
  const cleanRatio = macroEdgeSum / (microNoiseSum + 1e-4)
  const colourRatio = colourEdgeSum / (macroEdgeSum + 1e-4)

  // 1. Contrast & dynamic range (0..32). On a light ground the darkest ink
  // sets the contrast, however little of it there is.
  const spread = Math.max(p95 - p05, lightGround ? ground - p01 : 0)
  const spreadFactor = clamp((spread - 0.18) / 0.62)
  const stdFactor = lightGround ? Math.max(ink, clamp((std - 0.1) / 0.2)) : clamp((std - 0.1) / 0.2)
  const contrastPoints = 32 * (0.65 * spreadFactor + 0.35 * stdFactor)

  // 2. Glowing glass & sand anchor balance (0..28).
  const hasLight = lightGround ? 1 : clamp(litShare / 0.3) * clamp((0.97 - brightShare) / 0.2)
  const hasDark = lightGround ? ink : clamp(darkShare / 0.14) * clamp((0.97 - darkShare) / 0.2)
  const balancePoints = 28 * (0.5 * hasLight + 0.5 * hasDark)

  // 3. Visible structure vs. high-frequency clutter (0..28)
  const edgePresence = clamp(visibleEdgeShare / 0.06) * clamp((0.46 - strongEdgeShare) / 0.24)
  const noisePenalty = clamp((microNoise - 0.055) / 0.085)
  const ratioFactor = clamp((cleanRatio - 1.1) / 2.4)
  const clarityPoints = 28 * (0.6 * edgePresence + 0.4 * ratioFactor) * (1 - 0.65 * noisePenalty)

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

  // Penalties for what the test conversions showed comes out blank or muddy.
  // Mostly dark: the pour covers everything and little light gets through.
  const darkPenalty = 34 * clamp((0.32 - litShare) / 0.26)
  // Light lines on black come out as faint scratches in a full pour.
  const ridgeShare = ridgeCount / inner
  const lightLines = blackGround && litShare < 0.32 && ridgeShare >= 0.015 && ridgeShare >= 0.5 * litShare
  // The subject is set apart by hue, which sand cannot show.
  const colourOnly = !lightGround && colourRatio >= 1.1 && visibleEdgeShare < 0.08
  const penalty = darkPenalty + (lightLines ? 8 : 0) + (colourOnly ? 20 : 0)

  const score = Math.round(clamp(contrastPoints + balancePoints + clarityPoints + framingPoints - penalty, 0, 100))

  const faint = lightGround && ink < 0.35
  const tooFlat = !lightGround && (spread < 0.36 || std < 0.13)
  const tooBusy = microNoise > 0.082 || (strongEdgeShare > 0.34 && cleanRatio < 1.55)
  const tooDark = litShare < 0.2
  const tooBright = !lightGround && mean > 0.84 && darkShare < 0.08
  const tightCrop = ratioError > 0.42 && marginNoise > 0.038

  const tier = tooBusy && score >= 56 ? 'fair' : tierFor(score)
  const problem = lightLines
    ? 'Light lines on black'
    : tooDark
      ? 'Too dark'
      : colourOnly
        ? 'Colour only'
        : tooBusy
          ? 'Busy detail'
          : faint
            ? 'Faint lines'
            : tooFlat
              ? 'Flat light'
              : tooBright
                ? 'Washed out'
                : ''
  const label =
    tier === 'strong'
      ? 'Strong fit'
      : tier === 'good'
        ? 'Good fit'
        : problem || (tier === 'fair' ? 'Fair fit' : 'Flat light')

  const reasons: string[] = []
  if (lightLines) reasons.push('Light lines on black')
  else if (tooDark) reasons.push('Mostly dark')
  if (colourOnly) reasons.push('Subject differs only in colour')
  if (lightGround && !faint) reasons.push('Dark lines on a light ground')
  else if (faint) reasons.push('Faint lines')
  else if (spread >= 0.62 && std >= 0.21) reasons.push('High contrast')
  else if (tooFlat) reasons.push('Low contrast')

  if (!lightGround && !tooDark && brightShare >= 0.14 && brightShare <= 0.68 && darkShare >= 0.14)
    reasons.push('Glowing highlights')
  else if (tooBright) reasons.push('Few dark shadows')

  if (!tooBusy && cleanRatio >= 2.2 && visibleEdgeShare >= 0.03) reasons.push('Clean contours')
  else if (tooBusy) reasons.push('Busy texture')

  if (tightCrop) reasons.push('Busy crop edges')
  else if (ratioError <= 0.22 && reasons.length < 3) reasons.push('3:2 framing')

  const lowerPixels = Math.max(1, (h - 1 - lowerStart) * (w - 2))
  const lowerRich = lowerBright / lowerPixels > 0.08 && lowerDark / lowerPixels > 0.18
  let suggestion = 'Fine quartz · Relief 0'
  if (lightLines) suggestion = 'Invert it: dark lines on white read best'
  else if (colourOnly) suggestion = 'Sand shows light and dark, not colour, so the subject blends in'
  else if (tooDark) suggestion = 'Dark areas fill with an even pour. Pick a dark subject on a light ground'
  else if (faint) suggestion = 'Boost Contrast · Volcanic basalt'
  else if (lightGround) suggestion = 'Fine quartz · Relief 0'
  else if (tooFlat) suggestion = 'Boost Contrast · Volcanic basalt'
  else if (tooBusy) suggestion = 'Lower Detail · 2 passes'
  else if (lowerRich && aspect >= 1.2) suggestion = 'River or Basalt · try Relief'
  else if (brightShare >= 0.22 && darkShare >= 0.22 && cleanRatio >= 2.3)
    suggestion = 'River sand · try Reveal light'

  return { score, tier, label, reasons: reasons.slice(0, 3), suggestion, version: fitVersion }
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
  const tier = tierFor(score)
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

// A saved score from an earlier formula, which the library scores again.
export function isStaleFit(fit?: PhotoFit) {
  return !fit || fit.version !== fitVersion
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
  // The conversion fills transparent areas with white (fitPhoto in editor.ts),
  // so a PNG with a transparent ground is scored on white too.
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, w, h)
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, 0, 0, w, h)
  const { data } = ctx.getImageData(0, 0, w, h)
  return assessSandFit(data, w, h, naturalWidth, naturalHeight)
}

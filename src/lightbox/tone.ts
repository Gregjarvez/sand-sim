// Brightness for the photo planner. Sand shows only how much light passes,
// so a subject set apart from its background by colour alone (a green
// aurora in a blue sky, a red-lit face in the dark) would sink into the
// same brown if the planner read luma alone.
//
// Each pixel keeps its Rec. 709 luma unless its colour differs from the
// picture's dominant background colour more than its luma does. Then its
// tone moves away from the background's tone until the tone step matches
// the whole colour step. A pixel can only move further from the ground, so
// no edge against it is lost, and a picture whose luma already separates
// its colours comes out almost unchanged.
// Neutral pixels on a neutral ground never move.

export type Tones = { luma: Float32Array; ground: { tone: number; a: number; b: number }; shift: number }

// Chroma counts about twice an equal OKLab step in lightness: sand keeps no
// colour, so a hue edge has to read as a tone edge. Tested on aurora, red-lit
// portrait and red panda photos against line art and high-contrast stock.
const weight = 2.2
// Within this tone of the ground, a pixel moves the way it already leans,
// blended with the open side: lighter on a dark ground, darker on a light one.
const lean = 0.08
const bins = 8
const linear = Float32Array.from({ length: 256 }, (_, v) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

export function tones(pixels: Uint8ClampedArray, cols: number, rows: number): Tones {
  const count = cols * rows
  const luma = new Float32Array(count)
  const ca = new Float32Array(count),
    cb = new Float32Array(count)
  for (let i = 0; i < count; i++) {
    const r = pixels[4 * i],
      g = pixels[4 * i + 1],
      b = pixels[4 * i + 2]
    luma[i] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
    if (r === g && g === b) continue
    // OKLab opponent axes, scaled to compete with the 0–1 luma.
    const R = linear[r],
      G = linear[g],
      B = linear[b]
    const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B)
    const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B)
    const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B)
    ca[i] = weight * (1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s)
    cb[i] = weight * (0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s)
  }
  const ground = groundOf(luma, ca, cb, cols, rows)
  const out = new Float32Array(count)
  const open = ground.tone > 0.5 ? -1 : 1
  let shift = 0
  for (let i = 0; i < count; i++) {
    const dy = luma[i] - ground.tone
    const chroma = Math.hypot(ca[i] - ground.a, cb[i] - ground.b)
    const loss = Math.hypot(dy, chroma) - Math.abs(dy)
    if (loss < 1e-4) {
      out[i] = luma[i]
      continue
    }
    const side = Math.max(-1, Math.min(1, dy / lean))
    const direction = side + (1 - Math.abs(side)) * open
    out[i] = Math.max(0, Math.min(1, luma[i] + direction * loss))
    shift += Math.abs(out[i] - luma[i])
  }
  return { luma: out, ground, shift: count ? shift / count : 0 }
}

// The commonest colour, counted more heavily towards the frame, where the
// background usually shows. Returns its mean tone and chroma.
function groundOf(luma: Float32Array, ca: Float32Array, cb: Float32Array, cols: number, rows: number) {
  const votes = new Float32Array(bins ** 3)
  const bin = (i: number) => {
    const y = Math.min(bins - 1, Math.floor(luma[i] * bins))
    const a = Math.min(bins - 1, Math.max(0, Math.floor((ca[i] / weight / 0.5 + 0.5) * bins)))
    const b = Math.min(bins - 1, Math.max(0, Math.floor((cb[i] / weight / 0.5 + 0.5) * bins)))
    return (y * bins + a) * bins + b
  }
  for (let y = 0; y < rows; y += 2)
    for (let x = 0; x < cols; x += 2) {
      const edge = Math.min(x, cols - 1 - x, y, rows - 1 - y) / Math.min(cols, rows)
      votes[bin(y * cols + x)] += edge < 0.12 ? 2 : 1
    }
  let best = 0
  for (let k = 1; k < votes.length; k++) if (votes[k] > votes[best]) best = k
  let tone = 0,
    a = 0,
    b = 0,
    n = 0
  for (let y = 0; y < rows; y += 2)
    for (let x = 0; x < cols; x += 2) {
      const i = y * cols + x
      if (bin(i) !== best) continue
      tone += luma[i]
      a += ca[i]
      b += cb[i]
      n++
    }
  return n ? { tone: tone / n, a: a / n, b: b / n } : { tone: 1, a: 0, b: 0 }
}

import { sampleRate } from './track.ts'

// Integrated loudness after ITU-R BS.1770: K-weighted mean square in 400 ms
// blocks every 100 ms, gated at -70 LUFS and then 10 LU below the mean.
// Coefficients are for 48 kHz.
const shelf = { b: [1.53512485958697, -2.69169618940638, 1.19839281085285], a: [-1.69065929318241, 0.73248077421585] }
const highPass = { b: [1, -2, 1], a: [-1.99004745483398, 0.99007225036621] }
const step = sampleRate / 10

// Mean square of the K-weighted signal in each 100 ms step, summed over channels.
function weightedSteps(pcm: Float32Array[]) {
  const steps = new Float64Array(Math.floor(pcm[0].length / step))
  for (const channel of pcm) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0, z1 = 0, z2 = 0
    for (let s = 0; s < steps.length; s++) {
      let sum = 0
      for (let i = s * step, end = i + step; i < end; i++) {
        const x = channel[i]
        const y = shelf.b[0] * x + shelf.b[1] * x1 + shelf.b[2] * x2 - shelf.a[0] * y1 - shelf.a[1] * y2
        const z = y - 2 * y1 + y2 - highPass.a[0] * z1 - highPass.a[1] * z2
        x2 = x1
        x1 = x
        y2 = y1
        y1 = y
        z2 = z1
        z1 = z
        sum += z * z
      }
      steps[s] += sum / step
    }
  }
  return steps
}

const lufs = (power: number) => -0.691 + 10 * Math.log10(power)

// Loudness in LUFS, or -Infinity when nothing rises above the gate.
export function loudness(pcm: Float32Array[]) {
  const steps = weightedSteps(pcm)
  const blocks: number[] = []
  for (let i = 0; i + 4 <= steps.length; i++) blocks.push((steps[i] + steps[i + 1] + steps[i + 2] + steps[i + 3]) / 4)
  const audible = blocks.filter((p) => lufs(p) > -70)
  if (!audible.length) return -Infinity
  const threshold = lufs(audible.reduce((a, b) => a + b) / audible.length) - 10
  const gated = audible.filter((p) => lufs(p) > threshold)
  return lufs(gated.reduce((a, b) => a + b) / gated.length)
}

// Bring a mix to a target loudness, holding sample peaks under the ceiling
// with a look-ahead limiter. Gain changes over a few milliseconds before a
// peak and recovers over a tenth of a second, so only the sharpest grain
// impacts are touched. Returns the loudness before and the gain applied.
export function normalize(pcm: Float32Array[], target = -16, ceiling = -1, most = 48) {
  const before = loudness(pcm)
  if (!Number.isFinite(before)) return { before, gain: 0 }
  const gain = Math.min(most, target - before)
  const scale = 10 ** (gain / 20)
  const limit = 10 ** (ceiling / 20)
  const block = peakBlock
  const length = pcm[0].length
  const count = Math.ceil(length / block)
  // The largest gain each block can take.
  const room = new Float32Array(count)
  for (let b = 0; b < count; b++) {
    let peak = 0
    for (const channel of pcm)
      for (let i = b * block, end = Math.min(length, i + block); i < end; i++) peak = Math.max(peak, Math.abs(channel[i]))
    room[b] = peak * scale > limit ? limit / (peak * scale) : 1
  }
  applyHeadroom(pcm, room, scale)
  return { before, gain }
}

export const peakBlock = 64

// Share the same attack and recovery across all linked tracks. Each block
// supplies its own gain ceiling, measured before the faders for live mixes.
export function applyHeadroom(pcm: Float32Array[], room: Float32Array, scale = 1) {
  const block = peakBlock
  const count = room.length
  const length = pcm[0].length
  // Fall ahead of a peak, then recover gently.
  const attack = 1 / Math.max(1, Math.round((0.005 * sampleRate) / block))
  const release = 1 / Math.max(1, Math.round((0.12 * sampleRate) / block))
  for (let b = count - 2; b >= 0; b--) room[b] = Math.min(room[b], room[b + 1] + attack)
  for (let b = 1; b < count; b++) room[b] = Math.min(room[b], room[b - 1] + release)
  // Interpolate between block edges, each the lower of its two blocks, so
  // no sample gets more gain than its own block allows.
  for (const channel of pcm)
    for (let b = 0; b < count; b++) {
      const start = b * block
      const from = Math.min(room[b], room[b - 1] ?? 1),
        to = Math.min(room[b], room[b + 1] ?? 1)
      for (let i = start, end = Math.min(length, start + block); i < end; i++)
        channel[i] *= scale * (from + ((to - from) * (i - start)) / block)
    }
}

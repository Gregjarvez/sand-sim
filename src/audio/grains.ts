// Two broad, damped bandpasses in series. The second stage rolls off the
// rumble below the sand and the sharp edges of individual impacts above it.
// Scale by bandwidth so a finer mineral gets brighter without getting louder.
export function resonance(rate: number, hz: number, q: number) {
  const w = (2 * Math.PI * hz) / rate
  const a = Math.sin(w) / (2 * q)
  const b = a / (1 + a)
  const c = (2 * Math.cos(w)) / (1 + a)
  const d = (a - 1) / (1 + a)
  const gain = Math.sqrt(2 * b)
  let u = 0,
    v = 0,
    p = 0,
    r = 0
  return (x: number) => {
    const y = x + u
    u = v + c * y
    v = d * y - x
    const z = b * y + p
    p = r + c * z
    r = d * z - b * y
    return gain * z
  }
}

// The soft bed is made of many small contacts. Sparser grains excite the
// faster modes of the surface. None of the contacts is heard unfiltered.
export function texture(track: Float32Array, rate: number, seed: number, coarse: number, start = 0) {
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const pole = (seconds: number) => 1 - Math.exp(-1 / (seconds * rate))
  const attack = pole(0.009)
  const release = pole(0.006)
  const drift = pole(0.072)
  const slip = pole(0.005)
  const size = 1.16 - 0.39 * coarse
  const body = resonance(rate, 680 * size, 0.91)
  const surface = resonance(rate, 1340 * size, 0.95)
  const grains = resonance(rate, 2430 * size, 1.42)
  const density = (6800 - 3900 * coarse) / rate
  const weight = 1 / Math.sqrt(density)
  let level = 0,
    bright = 0,
    bank = 0,
    clump = 0,
    i = start

  return (end: number, drive: number, edge: number, grit: number) => {
    end = Math.min(track.length, end)
    const follow = drive > level ? attack : release
    if (!level) bright = edge
    for (; i < end; i++) {
      if (!drive && level < 0.00015) {
        i = end
        level = 0
        return
      }
      level += follow * (drive - level)
      bright += attack * (edge - bright)
      // Patches of sand give way together. The slow swell and shorter
      // fluctuations have independent time scales and no repeat interval.
      const jitter = 2 * random() - 1
      bank += drift * (jitter - bank)
      clump += slip * (jitter - clump)
      const motion = Math.max(0.15, 1 + (18 + 8 * grit) * bank + (2.4 + 2 * coarse) * clump)
      const n = 2 * random() - 1
      const hit = random() < density ? weight * (2 * random() - 1) : 0
      const roll = body(n) * (1.12 - 0.69 * bright)
      const brush = surface(0.82 * n + 0.56 * hit) * (0.22 + 0.44 * bright)
      const sift = grains(hit) * (0.085 + 0.55 * bright * bright) * grit
      track[i] += level * motion * 0.048 * (roll + brush + sift)
    }
  }
}

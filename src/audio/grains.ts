function randomSource(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

// A damped contact mode. The recurrence keeps the cost of overlapping
// thousands of short, independently pitched grain collisions low.
export function ring(track: Float32Array, start: number, rate: number, hz: number, decay: number, gain: number) {
  const phase = (2 * Math.PI * hz) / rate
  const fall = Math.exp(-1 / (rate * decay))
  const a = 2 * fall * Math.cos(phase)
  const b = fall * fall
  const attack = 1 / (rate * decay * 0.19)
  const n = Math.min(track.length - start, Math.ceil(rate * decay * 7))
  // Radiate the change in displacement. This keeps even a rapid train
  // of identical contacts centred around zero. Normalise the difference
  // by 2 sin(phase / 2) so it doesn't attenuate the low notes.
  let last = 0,
    next = gain * Math.cos(phase / 2),
    previous = 0
  for (let j = 1; j < n; j++) {
    const rise = Math.min(1, j * attack)
    const displacement = next * rise * rise * (3 - 2 * rise)
    track[start + j] += displacement - previous
    previous = displacement
    const y = a * next - b * last
    last = next
    next = y
  }
}

// Render consecutive spans of sliding or falling sand. Edge controls how
// exposed the bright surface grains are, grit how many distinct hits we hear.
// All state belongs to this pass, including the tails of the noise filters.
export function texture(track: Float32Array, rate: number, seed: number, coarse: number, start = 0) {
  const random = randomSource(seed)
  const pole = (hz: number) => 1 - Math.exp((-2 * Math.PI * hz) / rate)
  const top = pole(7600 - 3200 * coarse)
  const middle = pole(2170 - 1160 * coarse)
  const bottom = pole(405 - 160 * coarse)
  const cut = pole(63)
  const attack = pole(57)
  const release = pole(22)
  const density = (770 - 530 * coarse) / rate
  const catches = (89 - 43 * coarse) / rate
  let air = 0,
    dust = 0,
    body = 0,
    roll = 0,
    rumble = 0
  let level = 0,
    bright = 0,
    swell = 0,
    slip = 0,
    i = start

  function scatter(strength: number) {
    // Large grains ring lower, longer and louder. The surface breaks up
    // into little groups of collisions as the moving bank gives way.
    const size = random()
    const hz = (1800 + 5300 * (1 - size)) * (1.13 - 0.53 * coarse) * (0.69 + 0.48 * bright)
    const decay = (0.00024 + 0.00052 * size) * (0.82 + coarse)
    const hit = (0.025 + 0.21 * random() ** 3) * (0.67 + 0.87 * coarse) * strength
    ring(track, i, rate, hz, decay, random() < 0.5 ? hit : -hit)
  }

  // A patch catches, crumbles and rolls. Excite a different short-lived
  // band of noise each time, with a longer, lower crunch for bigger clumps.
  function crumble(strength: number) {
    const size = random()
    const hz = (590 + 1890 * (1 - size)) * (1.17 - 0.65 * coarse) * (0.65 + 0.6 * bright)
    const step = Math.min(0.6, (2 * Math.PI * hz) / rate)
    const damping = 0.36 + 0.4 * random()
    const decay = rate * (0.0021 + 0.0043 * size)
    const fall = Math.exp(-1 / decay)
    const n = Math.min(track.length - i, Math.ceil(decay * 5))
    let gain = ((0.1 + 0.19 * random()) * strength) / Math.sqrt(step)
    // Cropping a tail for AAC must not advance the main noise by a
    // different number of samples or shift the next grain.
    const crackle = randomSource((random() * 4294967296) ^ 0x61c88647)
    let low = 0,
      band = 0
    for (let j = 0; j < n; j++) {
      band += step * (2 * crackle() - 1 - low - damping * band)
      low += step * band
      track[i + j] += gain * band * Math.min(1, j / (decay * 0.22))
      gain *= fall
    }
  }

  return (end: number, drive: number, edge: number, grit: number) => {
    end = Math.min(track.length, end)
    const follow = drive > level ? attack : release
    if (!level) bright = edge
    for (; i < end; i++) {
      if (!drive && level < 0.0001) {
        i = end
        level = 0
        return
      }
      level += follow * (drive - level)
      bright += attack * (edge - bright)
      const n = 2 * random() - 1
      air += top * (n - air)
      dust += 0.55 * (air - dust)
      body += middle * (n - body)
      roll += bottom * (n - roll)
      rumble += cut * (n - rumble)
      // Slowly changing load, then much faster stick-slip. Use the same
      // fluctuations to bunch up the discrete hits and the friction bed.
      const jitter = 2 * random() - 1
      swell += 0.00045 * (jitter - swell)
      slip += 0.012 * (jitter - slip)
      const motion = Math.max(0.09, 1 + 19 * swell + (2.8 + 2.5 * coarse) * slip)
      const hiss = (dust - body) * (0.036 + 0.146 * bright) * (1 - 0.34 * coarse)
      const rustle = (body - roll) * (0.22 + 0.07 * bright)
      const weight = (roll - rumble) * (0.96 - 0.54 * bright) * (0.81 + 0.68 * coarse)
      track[i] += level * motion * (hiss + rustle + weight)
      if (random() < density * grit * level * motion) scatter(Math.sqrt(level * grit))
      if (random() < catches * level * motion) crumble(Math.sqrt(level * grit))
    }
  }
}

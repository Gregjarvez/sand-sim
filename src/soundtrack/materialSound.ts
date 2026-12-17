import { bladeThickness, rollBlade } from '../engine/blade.ts'
import { resonance } from '../audio/grains.ts'
import { sampleRate } from '../audio/track.ts'
import { flight } from '../tools/quill.ts'
import { fallTime, type Contact } from '../tools/gesture.ts'
import { height, randomSource, width } from '../sand/sand.ts'
import { teeth, tine } from '../sand/tips.ts'
import type { FilmScore } from '../tools/film.ts'

// A sheet impact sits well below the airborne sift. Share this attenuation
// with the opening pour, before the preview and export mixers diverge.
export const landingGain = 0.2

// A brief touch excites two damped modes of the pane. During travel the
// same modes carry smooth friction without a sustained pitched squeak.
export function glassContact(track: Float32Array, start: number, seed: number, hit: number, hardness: number) {
  const random = randomSource(seed)
  const low = 1320, high = 3120
  const body = resonance(sampleRate, low, 4.2)
  const edge = resonance(sampleRate, high, 5.6)
  // The short ring belongs to the landing only, even when the tool
  // stays down for a long stroke. Softer tips damp the upper mode.
  const phase = 2 * Math.PI * random()
  for (let j = 0; hit && j < 0.04 * sampleRate && start + j < track.length; j++) {
    const t = j / sampleRate
    const attack = Math.min(1, t / 0.0004)
    const ring = Math.sin(2 * Math.PI * low * t) + 0.54 * hardness * Math.sin(2 * Math.PI * high * t + phase)
    track[start + j] += 0.06 * hit * hardness * attack * Math.exp(-t / 0.0055) * ring
  }
  let level = 0, i = start
  return (end: number, slide: number) => {
    end = Math.min(track.length, end)
    for (; i < end; i++) {
      if (!slide && level < 0.00001) {
        i = end
        return
      }
      level += (slide - level) / (0.005 * sampleRate)
      const n = (2 * random() - 1) * 0.021 * level
      track[i] += hardness * (body(n) + 0.56 * hardness * edge(n))
    }
  }
}

// A coarse acoustic map tracks how much bare glass is left under each pass.
// Independent of the renderer so offline audio can run before the first frame.
export const coarse = { quartz: 0.02, river: 0.46, basalt: 0.98, ivory: 0.1, marble: 0.68, desert: 0.08, coral: 0.4, garnet: 0.62, gravel: 1, starry: 0.28 }
export function materialSound(score: FilmScore, scale: number) {
  const cell = 8
  const columns = Math.ceil(width / cell)
  const rows = Math.ceil(height / cell)
  const bed = new Float32Array(columns * rows)
  if (!score.bare) bed.fill(1)
  const { samples } = score

  // Hear the patch as the tip arrives, then update it for the next contact.
  function patch(p: { x: number; y: number; r: number }, change: number) {
    const radius = Math.max(cell, p.r)
    let weight = 0, depth = 0
    for (let y = Math.max(0, Math.floor((p.y - radius) / cell)); y < rows && y * cell <= p.y + radius; y++) {
      for (let x = Math.max(0, Math.floor((p.x - radius) / cell)); x < columns && x * cell <= p.x + radius; x++) {
        const w = 1 - (((x + 0.5) * cell - p.x) ** 2 + ((y + 0.5) * cell - p.y) ** 2) / radius ** 2
        if (w <= 0) continue
        const k = y * columns + x
        depth += w * Math.min(1, bed[k])
        weight += w
        bed[k] = Math.min(Math.max(1, bed[k]), Math.max(0, bed[k] + w * change))
      }
    }
    return weight ? depth / weight : Number(!score.bare)
  }

  // For a rolling blade, carry the depth proxy to the leading face.
  // Drag should follow the pile across bare glass and the next contact
  // should hear the ridge. Keep a second list so one step cannot push
  // a patch twice. Only perceived cover saturates at one layer.
  const banks: number[] = []
  function gather(s: Contact, previous?: Contact) {
    let volume = 0, area = 0
    rollBlade(previous ?? s, s, (a, b) => {
      const u = Math.cos(b.angle ?? 0), v = Math.sin(b.angle ?? 0)
      const dx = b.x - a.x, dy = b.y - a.y
      const slide = dx * u + dy * v
      const side = Math.sign(dy * u - dx * v)
      const pad = Math.max(cell, b.r * bladeThickness), half = Math.max(0, b.r - pad)
      const reach = side * (pad + cell * 0.6)
      const left = Math.max(0, Math.floor((b.x - pad - Math.abs(u) * half) / cell))
      const top = Math.max(0, Math.floor((b.y - pad - Math.abs(v) * half) / cell))
      const right = Math.min(columns, Math.ceil((b.x + pad + Math.abs(u) * half) / cell))
      const bottom = Math.min(rows, Math.ceil((b.y + pad + Math.abs(v) * half) / cell))
      for (let y = top; y < bottom; y++) for (let x = left; x < right; x++) {
        const px = (x + 0.5) * cell - b.x, py = (y + 0.5) * cell - b.y
        const along = Math.max(-half, Math.min(half, px * u + py * v))
        const d = ((px - along * u) ** 2 + (py - along * v) ** 2) / pad ** 2
        if (d >= 1) continue
        const k = y * columns + x
        area++
        if (!bed[k]) continue
        volume += bed[k]
        if (!side) continue
        const amount = bed[k] * b.pressure * Math.min(1, 4.6 * (1 - d))
        bed[k] -= amount
        const offset = along + 0.32 * slide
        const tx = Math.max(0, Math.min(columns - 1, Math.floor((b.x + u * offset - v * reach) / cell)))
        const ty = Math.max(0, Math.min(rows - 1, Math.floor((b.y + v * offset + u * reach) / cell)))
        banks.push(ty * columns + tx, amount)
      }
      for (let j = 0; j < banks.length; j += 2) bed[banks[j]] += banks[j + 1]
      banks.length = 0
    })
    return area ? Math.min(1, volume / area) : 0
  }

  // Scale clearing by distance so closely spaced samples don't strip the
  // bed faster. A blending brush redistributes grains within its footprint.
  function sweep(s: Contact, previous?: Contact) {
    if (s.gather) return gather(s, previous)
    const strength = s.tool === 'blend' ? 0 : s.pressure * (s.tool === 'finger' ? 0.8 : 0.45)
    function pass(p: { x: number; y: number; r: number }, from?: { x: number; y: number }) {
      const travel = from ? Math.hypot(p.x - from.x, p.y - from.y) / Math.max(cell, p.r) : 1
      return patch(p, -strength * Math.min(1, travel))
    }
    if (s.tool !== 'finger' || s.tip !== 'rake') return pass(s, previous)
    let cover = 0
    for (const index of teeth) cover += pass(tine(s, index), previous && tine(previous, index))
    return cover / teeth.length
  }

  function transfer(track: Float32Array, first: number, seed: number) {
    const a = samples[first]
    const gritSize = coarse[a.material ?? score.material]
    const vacuum = a.action === 'lift'
    const lumps = a.attachment === 'gravel'
    const random = randomSource(seed)
    const size = (1.22 - 0.54 * gritSize) * (lumps ? 0.56 : 1)
    const glass = resonance(sampleRate, 3200 * size, 1.05)
    const grit = resonance(sampleRate, 1380 * size, 0.88)
    const air = resonance(sampleRate, 620, 0.72)
    const at = (t: number) => Math.round((score.firstContact + t + (vacuum ? 0 : a.guided ? flight : fallTime)) * scale)
    let i = at(a.t)
    let flow = 0, cover = 0, flutter = 0
    let seal: ReturnType<typeof glassContact> | undefined
    const render = (end: number, target: number, depth: number) => {
      for (; i < Math.min(track.length, end); i++) {
        flow += (target - flow) / (sampleRate * (target > flow ? 0.012 : 0.016))
        cover += (depth - cover) / (sampleRate * 0.009)
        flutter += (random() - 0.5 - flutter) / 510
        const flux = flow * Math.max(0.25, 1 + 11 * flutter)
        // Many fine collisions merge into a rustle. Larger grains arrive
        // less often and excite more of the low modes of the surface.
        const density = (lumps ? 0.026 : 0.22 - 0.12 * gritSize) * flux
        const hit = random() < density ? (random() - 0.5) * (lumps ? 2.4 : 1 + gritSize * 0.5) : 0
        const noise = (random() - 0.5) * flux
        const hard = glass(hit)
        const soft = grit(hit + noise * 0.32)
        track[i] += vacuum
          ? (0.016 + 0.018 * cover) * air(noise) + cover * (0.006 * hard + 0.032 * soft)
          : landingGain * (0.044 * (1 - 0.85 * cover) * hard + 0.078 * soft)
      }
    }
    let next = first
    do {
      const s = samples[next]
      const previous = samples[next - 1]
      const radius = Math.max(cell, s.r)
      const travel = next === first ? s.r * 0.92 : Math.hypot(s.x - previous.x, s.y - previous.y)
      const dose = vacuum ? s.touch * s.r * travel : (s.dose ?? 0) - (previous?.dose ?? 0)
      const load = dose / (radius * radius)
      const depth = patch(s, load * (vacuum ? -2 : 1.4))
      // Spread the initial gate opening over a short pulse, including dots.
      const following = samples[next + 1]
      const end = following && !following.start && !following.resume ? following.t : s.t + (next === first ? 0.042 : 0.012)
      // Only the suction rim touches the pane. Pour nozzles stay aloft.
      if (vacuum) {
        seal ??= glassContact(track, i, seed, a.touch * (1 - depth) * 0.36, 0.42)
        const distance = following && !following.start && !following.resume ? Math.hypot(following.x - s.x, following.y - s.y) : 0
        const speed = (distance * sampleRate) / Math.max(1, (end - s.t) * scale)
        seal(at(end), 0.55 * s.touch * (1 - depth) * Math.sqrt(speed / (550 + speed)))
      }
      const dt = next === first ? 0.042 : s.t - (s.resume ?? previous.t)
      const flux = Math.sqrt(dose / (dose + 24000 * Math.max(0.001, dt)))
      render(at(end), flux, depth)
      next++
    } while (next < samples.length && !samples[next].start && !samples[next].resume)
    const release = i + Math.round(0.095 * sampleRate)
    render(release, 0, cover)
    seal?.(release, 0)
    return next
  }
  return { transfer, sweep }
}

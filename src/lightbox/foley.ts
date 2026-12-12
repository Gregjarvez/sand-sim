import { ring, texture } from '../audio/grains.ts'
import { master, sampleBuffer, sampleRate } from '../audio/track.ts'
import type { FilmScore, Material } from './film.ts'
import { width } from './sand.ts'

const coarse: Record<Material, number> = { quartz: 0.02, river: 0.46, basalt: 0.98 }
type Contact = FilmScore['samples'][number]

const tools = {
  finger: { load: 1, edge: 0.73, grit: 1.15, pitch: 154 },
  palm: { load: 1.12, edge: 0.33, grit: 0.84, pitch: 97 },
  blend: { load: 0.72, edge: 0.54, grit: 0.39, pitch: 119 },
}

// The cupped hand digs into the bowl. Sand in free fall makes a fine
// sifting sound, then distinct, much heavier hits when it meets the glass.
function prelude(track: Float32Array, score: FilmScore, scale: number, seed: number) {
  const grain = coarse[score.material]
  const pickup = texture(track, sampleRate, 3721 ^ seed, grain)
  const stream = texture(track, sampleRate, 1579 ^ seed, grain)
  const landing = texture(track, sampleRate, 9311 ^ seed, grain)
  const step = Math.max(1, Math.round(Math.min(sampleRate / 300, scale / 150)))
  const balance = new Float32Array(Math.ceil(track.length / step))
  const { samples } = score
  let current = 0
  for (let i = 0; i < track.length; i += step) {
    const t = i / scale
    const { scoop, flow, impact, position } = score.prelude(t)
    pickup(i + step, 0.95 * scoop, 0.16, 0.75)
    stream(i + step, 0.51 * flow, 1, 0.21)
    landing(i + step, 0.89 * impact, 0.59, 1.6)
    const drawTime = t - score.firstContact
    let x = position ?? 0.5
    if (drawTime >= 0 && samples.length) {
      while (current + 1 < samples.length && samples[current + 1].t <= drawTime) current++
      const a = samples[current],
        b = samples[current + 1]
      const travel = b ? ((b.x - a.x) * (drawTime - a.t)) / (b.t - a.t) : 0
      x = 0.5 + (a.x + travel - width / 2) / 1080
    }
    balance[i / step] = Math.max(-0.26, Math.min(0.26, 0.56 * (x - 0.5)))
  }
  return { balance, step }
}

// Effective contact width and load follow tapered marks. A mic near the
// lower edge hears the far corners a little softer and less bright.
function contact(s: Contact) {
  const tool = tools[s.tool]
  const size = Math.min(1.35, Math.sqrt(s.r / 55))
  const distance = Math.hypot((s.x - 415) / 1050, (s.y - 1450) / 1650)
  const pressure = Math.sqrt(Math.sqrt(s.touch * s.pressure))
  const level = tool.load * (0.32 * Math.min(1, s.r) + 0.68 * size) * pressure * (1.1 - 0.26 * distance)
  const edge = tool.edge - 0.13 * size - 0.14 * distance
  return { level, edge, size }
}

function stroke(track: Float32Array, score: FilmScore, first: number, scale: number) {
  const { samples, firstContact } = score
  const at = (s: Contact) => Math.round((firstContact + s.t) * scale)
  const a = samples[first]
  const start = at(a)
  const tool = tools[a.tool]
  const grain = coarse[score.material]
  // Even two identical taps at the same spot disturb different grains.
  const seed = Math.imul(first + 1, 0x9e3779b1) ^ Math.imul(Math.round(a.x * 16), 5101) ^ Math.round(a.y * 16)
  let pad = contact(a)
  const { level, edge, size } = pad
  const pitch = tool.pitch * (1.18 - 0.21 * size - 0.1 * grain + 0.08 * (seed / 2147483648))
  // Short reaches barely clear the sand. Soften their landings, especially
  // when a dense series of marks is compressed into a short film.
  const gap = first ? (start - at(samples[first - 1])) / sampleRate : Infinity
  const lift = Math.min(1, Math.sqrt(gap / 0.18))
  const hit = level * (0.69 + 0.31 * tool.grit) * (0.34 + 0.66 * lift)
  ring(track, start, sampleRate, pitch, 0.011, 0.15 * hit)
  ring(track, start, sampleRate, pitch * 2.37, 0.004, 0.071 * hit)
  const tap = texture(track, sampleRate, seed, grain, start)
  tap(start + Math.round(sampleRate * (0.008 + 0.009 * size)), hit, edge, 1.55 * tool.grit)
  tap(start + Math.round(sampleRate * 0.068), 0, edge, tool.grit)

  const drag = texture(track, sampleRate, seed ^ 0x3bc762ae, grain, start)
  let next = first + 1
  for (; next < samples.length && !samples[next].start; next++) {
    const from = samples[next - 1]
    const to = samples[next]
    const begin = at(from)
    const span = at(to) - begin
    // Velocity on screen, after mapping the entire film to the chosen length.
    const speed = (Math.hypot(to.x - from.x, to.y - from.y) * sampleRate) / Math.max(1, (to.t - from.t) * scale)
    const slide = Math.sqrt(speed / (550 + speed))
    const target = contact(to)
    // A wide, slow palm can take many milliseconds between samples.
    // Interpolate the changing contact patch through the whole interval.
    const steps = Math.ceil(span / (sampleRate * 0.008))
    for (let j = 1; j <= steps; j++) {
      const f = (j - 0.5) / steps
      const load = pad.level + f * (target.level - pad.level)
      const tone = pad.edge + f * (target.edge - pad.edge)
      drag(begin + Math.round((j * span) / steps), load * 1.29 * slide, tone + 0.34 * slide, tool.grit)
    }
    pad = target
  }
  // Release the bank in place. Never interpolate across an airborne reach.
  drag(at(samples[next - 1]) + Math.round(sampleRate * 0.054), 0, pad.edge, tool.grit)
  return next
}

export function lightboxAudio(score: FilmScore, seconds: number, trim = 0): AudioBuffer {
  const audio = sampleBuffer(seconds, trim, 2)
  const track = audio.getChannelData(0)
  const scale = (sampleRate * seconds) / score.duration
  // The opening for each drawing disturbs different grains, including
  // when the artist makes a series using the same material and timing.
  let seed = 0
  for (const s of score.samples) {
    seed = Math.imul(seed ^ Math.round(s.x * 16), 16777619) ^ Math.round(s.y * 16)
  }
  const { balance, step } = prelude(track, score, scale, seed)
  let first = 0
  while (first < score.samples.length) first = stroke(track, score, first, scale)
  // Keep the close microphone in the middle. A small level difference
  // follows the hands, with two early reflections from the wooden frame.
  // Work backwards so both taps read the original, dry signal. Their side
  // components cancel when the film is played through one speaker.
  const right = audio.getChannelData(1)
  for (let i = track.length - 1; i >= 0; i--) {
    const j = Math.floor(i / step)
    const pan = balance[j] + ((balance[j + 1] ?? balance[j]) - balance[j]) * (i / step - j)
    const side = track[i] * pan + 0.096 * (track[i - 167] ?? 0) - 0.071 * (track[i - 604] ?? 0)
    right[i] = track[i] + side
    track[i] -= side
  }
  master(track)
  master(right)
  return audio
}

import { texture } from '../audio/grains.ts'
import { master, sampleBuffer, sampleRate, sandLevel } from '../audio/track.ts'
import { frameWidth, type FilmScore, type Material } from './film.ts'
import { width } from './sand.ts'

const coarse: Record<Material, number> = { quartz: 0.02, river: 0.46, basalt: 0.98 }
type Contact = FilmScore['samples'][number]

const tools = {
  finger: { load: 1, edge: 0.46, grit: 0.82 },
  palm: { load: 1.12, edge: 0.29, grit: 0.73 },
  blend: { load: 0.65, edge: 0.4, grit: 0.39 },
  ball: { load: 0.86, edge: 0.33, grit: 0.56 },
  rake: { load: 0.91, edge: 0.48, grit: 0.87 },
}

function timbre(s:Contact) {
  return s.tool==='finger' && (s.tip==='ball'||s.tip==='rake') ? tools[s.tip] : tools[s.tool]
}

// Friction in the bowl, the fine sift from the spout, then a denser
// rustle at the glass. Leave room for the stream to swell at a turn.
function prelude(track: Float32Array, score: FilmScore, scale: number, seed: number) {
  const grain = coarse[score.material]
  const pickup = texture(track, sampleRate, 3721 ^ seed, grain)
  const stream = texture(track, sampleRate, 1579 ^ seed, grain)
  const landing = texture(track, sampleRate, 9311 ^ seed, grain)
  const sliding = texture(track, sampleRate, 6137 ^ seed, grain)
  const step = Math.max(1, Math.round(Math.min(sampleRate / 300, scale / 150)))
  const balance = new Float32Array(Math.ceil(track.length / step))
  const { samples } = score
  let current = 0
  for (let i = 0; i < track.length; i += step) {
    const t = i / scale
    const { scoop, flow, impact, roll = 0, position } = score.prelude(t)
    pickup(i + step, 0.72 * scoop, 0.16, 0.57)
    stream(i + step, 0.4 * flow, 0.85, 0.46)
    landing(i + step, 0.79 * impact, 0.83, 1.23)
    sliding(i + step, 0.39 * roll, 0.24, 0.64)
    const drawTime = t - score.firstContact
    let x = position ?? 0.5
    if (drawTime >= 0 && samples.length) {
      while (current + 1 < samples.length && samples[current + 1].t <= drawTime) current++
      const a = samples[current],
        b = samples[current + 1]
      const travel = b ? ((b.x - a.x) * (drawTime - a.t)) / (b.t - a.t) : 0
      x = 0.5 + (a.x + travel - width / 2) / frameWidth
    }
    balance[i / step] = Math.max(-0.26, Math.min(0.26, 0.56 * (x - 0.5)))
  }
  return { balance, step }
}

// Effective contact width and load follow tapered marks. A mic near the
// lower edge hears the far corners a little softer and less bright.
function contact(s: Contact) {
  const tool = timbre(s)
  const size = Math.min(1.35, Math.sqrt(s.r / 55))
  const distance = Math.hypot((s.x - 415) / 1050, (s.y - 1450) / 1650)
  const pressure = Math.sqrt(Math.sqrt(s.touch * s.pressure))
  const level = tool.load * (0.22 * Math.min(1, s.r) + 0.78 * size) * pressure * (1.1 - 0.26 * distance)
  const edge = tool.edge - 0.13 * size - 0.14 * distance
  return { level, edge, size }
}

function stroke(track: Float32Array, score: FilmScore, first: number, scale: number) {
  const { samples, firstContact } = score
  const at = (s: Contact) => Math.round((firstContact + s.t) * scale)
  const a = samples[first]
  const start = at(a)
  const tool = timbre(a)
  const grain = coarse[score.material]
  // Even two identical taps at the same spot disturb different grains.
  const seed = Math.imul(first + 1, 0x9e3779b1) ^ Math.imul(Math.round(a.x * 16), 5101) ^ Math.round(a.y * 16)
  let pad = contact(a)
  const { level, edge, size } = pad
  // Short reaches barely clear the sand. Soften their landings, especially
  // when a dense series of marks is compressed into a short film.
  const gap = first ? (start - at(samples[first - 1])) / sampleRate : Infinity
  const lift = Math.min(1, Math.sqrt(gap / 0.18))
  const hit = level * (0.69 + 0.31 * tool.grit) * (0.34 + 0.66 * lift)
  // A pad compresses a patch of grains over several milliseconds. Each
  // mark starts with a short brush, without a pitched knock on the glass.
  const tap = texture(track, sampleRate, seed, grain, start)
  tap(start + Math.round(sampleRate * (0.014 + 0.013 * size)), 0.74 * hit, edge, tool.grit)
  tap(start + Math.round(sampleRate * 0.11), 0, edge, tool.grit)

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
      drag(begin + Math.round((j * span) / steps), load * 1.22 * slide, tone + 0.18 * slide, tool.grit)
    }
    pad = target
  }
  // Release the bank in place. Never interpolate across an airborne reach.
  drag(at(samples[next - 1]) + Math.round(sampleRate * 0.1), 0, pad.edge, tool.grit)
  return next
}

export function lightboxAudio(score: FilmScore, seconds: number, trim = 0, level = sandLevel): AudioBuffer {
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
  // follows the tool, with two early reflections from the wooden frame.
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
  master(track, 320, level)
  master(right, 320, level)
  return audio
}

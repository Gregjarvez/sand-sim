import { capacity, pickup as inlet } from '../tools/reservoir.ts'
import { teeth, tine } from '../sand/tips.ts'
import { coarse, glassContact, landingGain, materialSound } from './materialSound.ts'
import { latch, servos, servoTimes } from './servo.ts'
import { texture } from '../audio/grains.ts'
import { master, sampleBuffer, sampleLength, sampleRate, sandLevel } from '../audio/track.ts'
import { frameWidth, type FilmScore } from '../tools/film.ts'
import type { StoryTime } from '../story/storyTime.ts'
import { cameraMix } from './cameraMix.ts'
import type { CameraGains } from './soundCamera.ts'
import { width } from '../sand/sand.ts'

type Contact = FilmScore['samples'][number]

const tools = {
  finger: { load: 1, edge: 0.46, grit: 0.82 },
  palm: { load: 1.12, edge: 0.29, grit: 0.73 },
  blend: { load: 0.65, edge: 0.4, grit: 0.39 },
  ball: { load: 0.86, edge: 0.33, grit: 0.56 },
  rake: { load: 0.91, edge: 0.48, grit: 0.87 },
}

function timbre(s: Contact) {
  return s.tool === 'finger' && (s.tip === 'ball' || s.tip === 'rake') ? tools[s.tip] : tools[s.tool]
}

const preludeStep = (scale: number) => Math.max(1, Math.round(Math.min(sampleRate / 300, scale / 150)))

// The film times at which prelude reads the opening, in the same arithmetic.
function preludeTimes(length: number, scale: number) {
  const step = preludeStep(scale)
  const times: number[] = []
  for (let i = 0; i < length; i += step) times.push(i / scale)
  return times
}

// Friction in the bowl, the fine sift from the spout, then a denser
// rustle at the glass. Leave room for the stream to swell at a turn.
function prelude(track: Float32Array, score: FilmScore, scale: number, seed: number) {
  const grain = coarse[score.material]
  const pickup = texture(track, sampleRate, 3721 ^ seed, grain)
  const stream = texture(track, sampleRate, 1579 ^ seed, grain)
  const landing = texture(track, sampleRate, 9311 ^ seed, grain)
  const sliding = texture(track, sampleRate, 6137 ^ seed, grain)
  const step = preludeStep(scale)
  const balance = new Float32Array(Math.ceil(track.length / step))
  const { samples } = score
  let current = 0
  for (let i = 0; i < track.length; i += step) {
    const t = i / scale
    const { scoop, flow, impact, roll = 0, position } = score.prelude(t)
    pickup(i + step, 0.18 * scoop, 0.1, 0.32)
    stream(i + step, 0.21 * flow, 0.64, 0.32)
    landing(i + step, landingGain * 0.48 * impact, 0.58, 0.68)
    sliding(i + step, 0.18 * roll, 0.18, 0.42)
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
  // The inlet moves through packed grains. Returns fall onto the sand
  // already in the bowl, which damps the sharper grain impacts.
  for (const [index, visit] of (score.refills ?? []).entries()) {
    const begin = Math.round((score.firstContact + visit.start) * scale)
    const end = Math.round((score.firstContact + visit.end) * scale)
    const pouring = visit.amount < 0
    const grain = coarse[visit.material]
    const visitSeed = seed ^ Math.imul(index + 1, 673)
    const sound = texture(track, sampleRate, visitSeed, grain, begin)
    // A return starts at the raised outlet. The grains reach the soft bed
    // just after the stream starts, with a lower rustle as they settle.
    const delay = Math.round(0.035 * scale)
    const bed = pouring ? texture(track, sampleRate, visitSeed ^ 9311, grain, begin + delay) : undefined
    const gain = Math.sqrt(Math.abs(visit.amount) / capacity)
    const pan = 0.56 * (inlet.x - width / 2) / frameWidth
    for (let i = begin; i < end && i < track.length; i += step) {
      const stop = Math.min(i + step, end)
      const u = ((i + stop) / 2 - begin) / (end - begin)
      // Normalized rate of change of the bowl level in reservoir.at.
      const flow = gain * 4 * u * (1 - u)
      if (bed) {
        sound(stop, 0.09 * flow, 0.5, 0.46)
        bed(stop + delay, 0.1 * flow, 0.15, 0.32)
      } else {
        sound(stop, 0.14 * flow, 0.1, 0.3)
      }
    }
    balance.fill(pan, Math.floor(begin / step), Math.ceil((end + (bed ? delay : 0)) / step))
    const tail = end + Math.round(0.12 * sampleRate)
    sound(tail, 0, 0, 0)
    bed?.(tail + delay, 0, 0, 0)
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

function stroke(
  track: Float32Array,
  score: FilmScore,
  first: number,
  scale: number,
  seed: number,
  sweep: ReturnType<typeof materialSound>['sweep'],
) {
  const { samples, firstContact } = score
  const at = (s: Contact) => Math.round((firstContact + s.t) * scale)
  const a = samples[first]
  const start = at(a)
  const tool = timbre(a)
  const grain = coarse[score.material]
  let pad = contact(a)
  let cover = sweep(a)
  const { level, edge, size } = pad
  // Short reaches barely clear the sand. Soften their landings, especially
  // when a dense series of marks is compressed into a short film.
  const gap = first ? (start - at(samples[first - 1])) / sampleRate : Infinity
  const lift = Math.min(1, Math.sqrt(gap / 0.18))
  const hit = level * (0.69 + 0.31 * tool.grit) * (0.34 + 0.66 * lift)
  // Sand cushions the landing and masks the tick of the tip on glass.
  const tap = texture(track, sampleRate, seed, grain, start)
  tap(start + Math.round(sampleRate * (0.014 + 0.013 * size)), 0.74 * hit * Math.sqrt(cover), edge, tool.grit)
  tap(start + Math.round(sampleRate * 0.11), 0, edge, tool.grit)

  // Outside teeth travel farther around a bend. Give each tine its
  // own grains and share the load across the uncorrelated contacts.
  const rake = a.tip === 'rake' && a.tool === 'finger'
  const drags = (rake ? teeth : [0]).map((index) => ({
    index,
    drag: texture(track, sampleRate, seed ^ 0x3bc762ae ^ (index * 7919), grain, start),
    glass: glassContact(track, start, seed ^ (index * 7919), index ? 0 : hit * (1 - cover), tool.grit),
  }))
  const weight = 1.22 / Math.sqrt(drags.length)
  let next = first + 1
  for (; next < samples.length && !samples[next].start; next++) {
    const from = samples[next - 1]
    const to = samples[next]
    const begin = at(from)
    const span = at(to) - begin
    const target = contact(to)
    const nextCover = sweep(to, from)
    const steps = Math.ceil(span / (sampleRate * 0.008))
    for (const { index, drag, glass } of drags) {
      const p = index ? tine(from, index) : from
      const q = index ? tine(to, index) : to
      const speed = (Math.hypot(q.x - p.x, q.y - p.y) * sampleRate) / Math.max(1, (to.t - from.t) * scale)
      const slide = Math.sqrt(speed / (550 + speed))
      for (let j = 1; j <= steps; j++) {
        const f = (j - 0.5) / steps
        const load = pad.level + f * (target.level - pad.level)
        const tone = pad.edge + f * (target.edge - pad.edge)
        const depth = cover + f * (nextCover - cover)
        const end = begin + Math.round((j * span) / steps)
        const drive = load * weight * slide
        drag(end, drive * depth ** 0.4, tone + 0.18 * slide, tool.grit)
        glass(end, drive * (1 - depth))
      }
    }
    pad = target
    cover = nextCover
  }
  // Release the bank in place. Never interpolate across an airborne reach.
  const end = at(samples[next - 1]) + Math.round(sampleRate * 0.1)
  for (const { drag, glass } of drags) {
    drag(end, 0, pad.edge, tool.grit)
    glass(end, 0)
  }
  return next
}

export const channels = ['sand', 'joints', 'drawing'] as const
export type Channel = (typeof channels)[number]
export type Mix = Record<Channel, number>
export const defaultMix: Mix = { sand: 1, joints: 0.55, drawing: 0.3 }

export type Recordings = Partial<Record<Channel, Float32Array>>

// Follow the energy of the physical cue so an imported recording stops
// during lifts and pauses. Crossfade the loop seam before spatialization.
function replaceTexture(track: Float32Array, clip?: Float32Array) {
  if (!clip?.length) return
  const fade = Math.min(960, Math.floor(clip.length / 4))
  const span = clip.length - fade
  let energy = 0
  for (const sample of clip) energy += sample * sample
  const rms = Math.max(0.01, Math.sqrt(energy / clip.length))
  let envelope = 0
  let cursor = 0
  for (let i = 0; i < track.length; i++) {
    envelope += (track[i] ** 2 - envelope) / 240
    if (envelope < 1e-10) {
      track[i] = 0
      continue
    }
    let sample = clip[cursor]
    if (cursor < fade) sample += (clip[span + cursor] - sample) * (1 - cursor / fade)
    track[i] = sample * Math.min(0.3, Math.sqrt(envelope) / rms)
    cursor = (cursor + 1) % span
  }
}

// A worker can't receive the opening and arm closures. Sample them at the
// exact times filmTracks reads them, so the worker hears what the page would.
export type PortableScore = Omit<FilmScore, 'prelude' | 'axes'> & {
  prelude: Map<number, ReturnType<FilmScore['prelude']>>
  axes?: Map<number, number[]>
}

export function portableScore(score: FilmScore, seconds: number, trim = 0): PortableScore {
  const length = sampleLength(seconds, trim)
  const scale = (sampleRate * seconds) / score.duration
  const { prelude, axes, ...rest } = score
  const table = <T>(times: number[], read: (t: number) => T) => new Map(times.map((t) => [t, read(t)]))
  return { ...rest, prelude: table(preludeTimes(length, scale), prelude), axes: axes && table(servoTimes(length, scale), axes) }
}

export function liveScore({ prelude, axes, ...rest }: PortableScore): FilmScore {
  const read = <T>(table: Map<number, T>, name: string) => (t: number) => {
    const value = table.get(t)
    if (value === undefined) throw new Error(`The ${name} was not sampled at ${t} s.`)
    return value
  }
  return { ...rest, prelude: read(prelude, 'opening'), axes: axes && read(axes, 'arm') }
}

export function filmTracks(score: FilmScore, seconds: number, trim = 0, clips: Recordings = {}) {
  return synthesize(score, seconds, trim, clips, false)
}

function synthesize(score: FilmScore, seconds: number, trim: number, clips: Recordings, separateVoice: boolean) {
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
  const drawing = sampleBuffer(seconds, trim, 2)
  const marks = drawing.getChannelData(0)
  let first = 0
  const material = materialSound(score, scale)
  while (first < score.samples.length) {
    const a = score.samples[first]
    // Even two identical taps at the same spot disturb different grains.
    const seed = Math.imul(first + 1, 0x9e3779b1) ^ Math.imul(Math.round(a.x * 16), 5101) ^ Math.round(a.y * 16)
    first = a.action
      ? material.transfer(a.action === 'pour' ? track : marks, first, seed)
      : stroke(marks, score, first, scale, seed, material.sweep)
  }
  const joints = score.axes ? sampleBuffer(seconds, trim, separateVoice ? 2 : 1) : undefined
  if (joints && score.axes) {
    const motors = joints.getChannelData(0)
    const voice = separateVoice ? joints.getChannelData(1) : motors
    servos(motors, score.axes, scale)
    replaceTexture(motors, clips.joints)
    if (score.scoutFinish !== undefined) {
      // Place each note on the film timeline but keep its pitch at every export speed.
      const chirp = (time: number, hz: number) => {
        const start = Math.round(time * scale)
        const count = Math.min(motors.length - start, Math.round(0.13 * sampleRate))
        for (let i = 0; i < count; i++) {
          const u = i / count
          const phase = 2 * Math.PI * hz * (i / sampleRate) * (1 + 0.16 * u)
          voice[start + i] += 0.075 * Math.sin(phase) * Math.sin(Math.PI * u) ** 2
        }
      }
      chirp(0.14, 540)
      chirp(0.32, 790)
      for (const { time, kind, side } of score.glances ?? []) {
        const hz = kind === 'supply' ? 480 : kind === 'survey' ? 680 : 555
        chirp(time + 0.31, hz + 35 * side)
        if (kind !== 'check') chirp(time + 0.49, kind === 'supply' ? 735 : 525)
      }
      chirp(score.scoutFinish + 0.08, 620)
      chirp(score.scoutFinish + 0.25, 830)
      chirp(score.scoutFinish + 0.46, 990)
    }
    score.clicks?.forEach((t, index) => latch(motors, Math.round((score.firstContact + t) * scale), index))
    master(motors)
    if (separateVoice) master(voice)
  }
  // Round off sharp grain impacts while preserving the body of the pour.
  // Filter only synthesized sand, leaving recordings and the drives alone.
  if (!clips.sand?.length) {
    const follow = 1 - Math.exp(-2 * Math.PI * 2200 / sampleRate)
    let low = 0
    for (let i = 0; i < track.length; i++) {
      low += follow * (track[i] - low)
      if (Math.abs(low) < 1e-12) low = 0
      track[i] = 0.75 * low + 0.25 * track[i]
    }
  }
  replaceTexture(track, clips.sand)
  replaceTexture(marks, clips.drawing)
  spatialize(audio, balance, step)
  spatialize(drawing, balance, step)
  return { sand: audio, drawing, joints }
}

function spatialize(audio: AudioBuffer, balance: Float32Array, step: number) {
  const track = audio.getChannelData(0)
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
  master(track)
  master(right)
}

// Share the same screen-clock stems between the live faders and camera export.
type Edit = Pick<NonNullable<StoryTime>, 'audio'>
export function playbackTracks(
  score: FilmScore,
  seconds: number,
  trim: number,
  clips: Recordings = {},
  timing?: Edit,
  gains?: CameraGains,
) {
  const tracks = synthesize(score, timing ? score.duration : seconds, timing ? 0 : trim, clips, !!gains)
  if (timing) {
    tracks.sand = timing.audio(tracks.sand, seconds, trim)
    tracks.drawing = timing.audio(tracks.drawing, seconds, trim)
    if (tracks.joints) tracks.joints = timing.audio(tracks.joints, seconds, trim, gains ? [0, 1] : 1)
  }
  if (gains && tracks.joints) cameraMix(tracks.sand, tracks.drawing, tracks.joints, gains)
  return tracks
}

export function lightboxAudio(
  score: FilmScore,
  seconds: number,
  trim = 0,
  level = sandLevel,
  mix = defaultMix,
  clips?: Recordings,
) {
  return sumTracks(filmTracks(score, seconds, trim, clips), level, mix)
}

function sumTracks({ sand, drawing, joints }: ReturnType<typeof filmTracks>, level: number, mix: Mix) {
  // Reuse the sand buffer for export. Web Audio centres the mono motors
  // in both speakers with the same gain during live playback.
  for (let ch = 0; ch < 2; ch++) {
    const out = sand.getChannelData(ch)
    const marks = drawing.getChannelData(ch)
    const motors = joints?.getChannelData(joints.numberOfChannels === 1 ? 0 : ch)
    for (let i = 0; i < out.length; i++)
      out[i] = level * (mix.sand * out[i] + mix.drawing * marks[i] + mix.joints * (motors?.[i] ?? 0))
  }
  return sand
}

// An export's stereo mix at the film's length, less trim samples for AAC
// padding. A story edit is synthesized on the natural clock, then retimed.
export function exportMix(
  score: FilmScore,
  seconds: number,
  trim: number,
  level: number,
  mix: Mix,
  clips: Recordings | undefined,
  timing?: Edit,
  gains?: CameraGains,
) {
  if (gains) return sumTracks(playbackTracks(score, seconds, trim, clips, timing, gains), level, mix)
  return timing
    ? timing.audio(lightboxAudio(score, score.duration, 0, level, mix, clips), seconds, trim, level * mix.joints)
    : lightboxAudio(score, seconds, trim, level, mix, clips)
}

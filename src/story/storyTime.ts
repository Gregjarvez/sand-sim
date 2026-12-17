import { sampleBuffer, sampleRate } from '../audio/track.ts'
import type { Acting, Beat } from '../robot/acting.ts'
import type { Rhythm } from './rhythm.ts'
import { cues, type Marker } from './story.ts'

const notes = {
  none: [],
  soft: [475],
  nervous: [560, 510, 465],
  curious: [520, 780],
  happy: [660, 830, 990],
}

type Segment = { start: number; end: number; offset: number; until: number; speed: number; volume: number }
type Event = { beat: Beat; offset: number; until: number; volume: number }

// A hold advances screen time while source time stays on one contact.
// Split the audio at the same boundaries, leaving only Mica audible during a hold.
export function storyTime(markers: Marker[] | undefined, duration: number, scout = true, pace?: Rhythm['pace']) {
  if (!markers?.length || (!pace && !markers.some(m =>
    m.out || (m.speed ?? 1) !== 1 || (m.volume ?? 1) !== 1 || (scout && m.acting?.length)))) return
  let seconds = 0
  const segments: Segment[] = []
  const events: Event[] = []
  const portraits: { mark: number; pitches: number[]; volume: number }[] = []
  for (const shot of cues(markers)) {
    const { start, end, speed, volume = 1, acting, insert } = shot
    // A passage cut out of the film takes no screen time at all.
    if (shot.out) {
      segments.push({ start, end, offset: seconds, until: seconds, speed: Infinity, volume: 0 })
      continue
    }
    const rates = shot.adaptive && speed === undefined ? pace?.rates : undefined
    let cursor = start
    const append = (to: number, rate: number, pause = 0) => {
      const offset = seconds
      seconds += pause || ((to - cursor) * duration) / rate
      segments.push({ start: cursor, end: to, offset, until: seconds, speed: rate, volume })
      cursor = to
    }
    // Integrate reciprocal speed on the source grid. Split a cell at cuts
    // and beats so manual overrides never stretch the adjacent shot.
    const advance = (to: number) => {
      if (to <= cursor) return
      if (!rates) return append(to, speed ?? 1)
      const n = rates.length - 1
      for (let i = Math.floor(cursor * n); i < n && cursor < to; i++) {
        const edge = Math.min(to, (i + 1) / n)
        if (edge > cursor) append(edge, 2 / (1 / rates[i] + 1 / rates[i + 1]))
      }
    }
    let current: Event | undefined
    for (const beat of scout && acting ? acting : []) {
      advance(start + (end - start) * beat.at / 100)
      if (current) current.until = Math.min(current.until, seconds)
      current = { beat, offset: seconds, until: seconds + Math.max(beat.seconds, beat.pause), volume }
      events.push(current)
      if (beat.pause) append(cursor, 0, beat.pause)
    }
    advance(end)
    if (current) current.until = Math.min(current.until, seconds)
    if (scout && pace && shot.adaptive && !current && (!shot.pip || shot.pip === 'auto') &&
        (insert === 'Mica wakes' || insert === 'Mica looks' || insert === 'Mica smiles')) {
      const mark = insert === 'Mica smiles' ? (pace.approval + 0.35) / duration : start + (end - start) * 0.56
      const pitches = insert === 'Mica smiles' ? [520, 784, 1046] : insert === 'Mica wakes' ? [530, 750] : [750, 560]
      if (mark >= start && mark < end) portraits.push({ mark, pitches, volume })
    }
  }
  const holds = segments.some(s => !s.speed)
  const cut = segments.some(s => s.speed === Infinity)
  // The last moment in the film, short of anything cut from its end.
  const last = segments.findLast(s => s.speed !== Infinity)
  const finish = !last || last.end === 1 ? 1 : last.end - 1e-9
  function locate(before: (s: Segment) => boolean) {
    let lo = 0, hi = segments.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (before(segments[mid])) lo = mid + 1
      else hi = mid
    }
    return segments[lo]
  }
  function screenAt(progress: number) {
    const s = locate(s => s.end < progress)
    return s.speed ? s.offset + ((progress - s.start) * duration) / s.speed : s.offset
  }
  function sourceAt(time: number) {
    if (time >= seconds) return finish
    const s = locate(s => s.until <= time)
    return s.start + ((time - s.offset) * s.speed) / duration
  }
  // A moment that is cut out gives way to the next one in the film.
  function shown(progress: number) {
    const s = locate(s => s.end <= progress)
    return s.speed === Infinity ? sourceAt(s.offset) : progress
  }
  function actingAt(time: number): Acting | undefined {
    const event = events.find(e => time >= e.offset && time < e.until)
    if (event) return { beat: event.beat, elapsed: time - event.offset, seconds: event.until - event.offset }
  }
  function audio(source: AudioBuffer, length = seconds, trim = 0, chirpGain: number | [number, number] = 0) {
    const out = sampleBuffer(length, trim, source.numberOfChannels as 1 | 2)
    for (let ch = 0; ch < source.numberOfChannels; ch++) {
      const input = source.getChannelData(ch)
      const samples = out.getChannelData(ch)
      const scale = samples.length / seconds
      let previous = segments[0].volume
      for (const [index, { start, offset, until, speed, volume }] of segments.entries()) {
        if (!speed || speed === Infinity) {
          previous = 0
          continue
        }
        const first = Math.round(offset * scale)
        const last = Math.round(until * scale)
        const step = speed * input.length / (duration * scale)
        const fade = [0, Infinity].includes(segments[index + 1]?.speed)
        for (let i = first; i < last; i++) {
          const pos = Math.max(0, start * input.length + (i - offset * scale) * step)
          const j = Math.floor(pos)
          const a = input[j] ?? 0, b = input[j + 1] ?? a
          const gain = previous + (volume - previous) * Math.min(1, (i - first) / 240)
          samples[i] = (a + (b - a) * (pos - j)) * gain * (fade ? Math.min(1, (last - i) / 240) : 1)
        }
        previous = volume
      }
      // Portrait notes run on screen time so their pitch survives the speed ramp.
      // Camera mixes carry dry servos and voice separately until both are retimed.
      const voice = typeof chirpGain === 'number' ? chirpGain : chirpGain[ch]
      if (voice) for (const { mark, pitches, volume } of portraits) {
        pitches.forEach((hz, n) => {
          const first = Math.round((screenAt(mark) - 0.12 + n * 0.115) * scale)
          for (let i = Math.max(0, -first); i < 0.132 * sampleRate && first + i < samples.length; i++) {
            const t = i / sampleRate
            samples[first + i] += voice * volume * 0.018 * Math.sin(Math.PI * t / 0.132) ** 2 *
              Math.sin(2 * Math.PI * t * (hz + 95 * t))
          }
        })
      }
      if (voice) for (const { beat, offset, until, volume } of events) {
        if (beat.chirp === 'none' || !volume) continue
        const pitches = notes[beat.chirp]
        const spacing = Math.min(0.14, (until - offset) * 0.85 / pitches.length)
        pitches.forEach((hz, n) => {
          const first = Math.round((offset + spacing * (n + 0.15)) * scale)
          const count = Math.min(samples.length - first, Math.round(spacing * 0.85 * scale))
          for (let i = 0; i < count; i++) {
            const u = i / count
            const phase = 2 * Math.PI * hz * i / sampleRate * (1 + 0.12 * u)
            samples[first + i] += voice * volume * 0.085 * Math.sin(phase) * Math.sin(Math.PI * u) ** 2
          }
        })
      }
    }
    return out
  }
  // Screen time of each acted beat, for reviewing the cut.
  const beats = events.map(({ beat, offset, until }) => ({ beat, from: offset, to: until }))
  // The plain inputs, so a worker can rebuild the same timing.
  const source = { markers, duration, scout, pace }
  return { seconds, sourceAt, screenAt, shown, audio, actingAt, holds, finish, retimed: holds || cut || !!pace, beats, source }
}
export type StoryTime = ReturnType<typeof storyTime>

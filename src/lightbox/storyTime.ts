import { sampleBuffer, sampleRate } from '../audio/track.ts'
import type { Acting, Beat } from './acting.ts'
import type { Pace } from './pace.ts'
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
// A paced film does the same on top of its own screen clock, and is silent.
export function storyTime(track: Marker[] | undefined, natural: number, scout = true, pace?: Pace) {
  const markers = pace ? (track ?? [{ name: 'Artwork' as const, start: 0 }]).map(pace.onScreen) : track
  const duration = pace?.seconds ?? natural
  if (!markers || !pace && !markers.some(m => (m.speed ?? 1) !== 1 || (m.volume ?? 1) !== 1 || (scout && m.acting?.length))) return
  let seconds = 0
  const segments: Segment[] = []
  const events: Event[] = []
  for (const { start, end, speed = 1, volume = 1, acting } of cues(markers)) {
    let cursor = start
    const advance = (to: number, pause = 0) => {
      if (to === cursor && !pause) return
      const offset = seconds
      seconds += pause || ((to - cursor) * duration) / speed
      segments.push({ start: cursor, end: to, offset, until: seconds, speed: pause ? 0 : speed, volume })
      cursor = to
    }
    const beats = scout && acting ? acting : []
    for (const [i, beat] of beats.entries()) {
      advance(start + (end - start) * beat.at / 100)
      const next = start + (end - start) * (beats[i + 1]?.at ?? 100) / 100
      const available = beat.pause + (next - cursor) * duration / speed
      const until = seconds + Math.min(available, Math.max(beat.seconds, beat.pause))
      events.push({ beat, offset: seconds, until, volume })
      if (beat.pause) advance(cursor, beat.pause)
    }
    advance(end)
  }
  const holds = !!pace || segments.some(s => !s.speed)
  function screenAt(at: number) {
    const progress = pace ? pace.toScreen(at) : at
    const s = segments.find(s => progress <= s.end) ?? segments.at(-1)!
    return s.speed ? s.offset + ((progress - s.start) * duration) / s.speed : s.offset
  }
  function sourceAt(time: number) {
    if (time >= seconds) return 1
    const s = segments.find(s => time < s.until)!
    const progress = s.start + ((time - s.offset) * s.speed) / duration
    return pace ? pace.toSource(progress) : progress
  }
  function actingAt(time: number): Acting | undefined {
    const event = events.find(e => time >= e.offset && time < e.until)
    if (event) return { beat: event.beat, elapsed: time - event.offset, seconds: event.until - event.offset }
  }
  function audio(source: AudioBuffer, length = seconds, trim = 0, chirpGain = 0) {
    const out = sampleBuffer(length, trim, source.numberOfChannels as 1 | 2)
    for (let ch = 0; ch < source.numberOfChannels; ch++) {
      const input = source.getChannelData(ch)
      const samples = out.getChannelData(ch)
      const scale = samples.length / seconds
      let previous = segments[0].volume
      for (const [index, { start, offset, until, speed, volume }] of segments.entries()) {
        if (!speed) {
          previous = 0
          continue
        }
        const first = Math.round(offset * scale)
        const last = Math.round(until * scale)
        const step = speed * input.length / (duration * scale)
        const fade = segments[index + 1]?.speed === 0
        for (let i = first; i < last; i++) {
          const pos = start * input.length + (i - first) * step
          const j = Math.floor(pos)
          const a = input[j] ?? 0, b = input[j + 1] ?? a
          const gain = previous + (volume - previous) * Math.min(1, (i - first) / 240)
          samples[i] = (a + (b - a) * (pos - j)) * gain * (fade ? Math.min(1, (last - i) / 240) : 1)
        }
        previous = volume
      }
      if (chirpGain) for (const { beat, offset, until, volume } of events) {
        if (beat.chirp === 'none' || !volume) continue
        const pitches = notes[beat.chirp]
        const spacing = Math.min(0.14, (until - offset) * 0.85 / pitches.length)
        pitches.forEach((hz, n) => {
          const first = Math.round((offset + spacing * (n + 0.15)) * scale)
          const count = Math.min(samples.length - first, Math.round(spacing * 0.85 * scale))
          for (let i = 0; i < count; i++) {
            const u = i / count
            const phase = 2 * Math.PI * hz * i / sampleRate * (1 + 0.12 * u)
            samples[first + i] += chirpGain * volume * 0.085 * Math.sin(phase) * Math.sin(Math.PI * u) ** 2
          }
        })
      }
    }
    return out
  }
  // Screen time of each acted beat, for reviewing the cut.
  const beats = events.map(({ beat, offset, until }) => ({ beat, from: offset, to: until }))
  // The plain inputs, so a worker can rebuild the same timing.
  const source = { markers, duration, scout }
  return { seconds, sourceAt, screenAt, audio, actingAt, holds, beats, source }
}
export type StoryTime = ReturnType<typeof storyTime>

import { sampleBuffer } from '../audio/track.ts'
import { cues, type Marker } from './story.ts'

// Marker positions always refer to the simulation. Retiming changes only
// how long a section takes to play, never the order of physical events.
export function storyTime(markers: Marker[] | undefined, duration: number) {
  if (!markers?.some((m) => (m.speed ?? 1) !== 1 || (m.volume ?? 1) !== 1)) return
  let seconds = 0
  const segments = cues(markers).map(({ start, end, speed = 1, volume = 1 }) => {
    const offset = seconds
    seconds += ((end - start) * duration) / speed
    return { start, end, speed, volume, offset, until: seconds }
  })
  const screenAt = (progress: number) => {
    const s = segments.find((s) => progress < s.end) ?? segments.at(-1)!
    return s.offset + ((progress - s.start) * duration) / s.speed
  }
  const sourceAt = (time: number) => {
    if (time >= seconds) return 1
    const s = segments.find((s) => time < s.until)!
    return s.start + ((time - s.offset) * s.speed) / duration
  }
  function audio(source: AudioBuffer, length = seconds, trim = 0) {
    const out = sampleBuffer(length, trim, source.numberOfChannels as 1 | 2)
    for (let ch = 0; ch < source.numberOfChannels; ch++) {
      const input = source.getChannelData(ch)
      const samples = out.getChannelData(ch)
      let previous = segments[0].volume
      for (const { start, offset, until, speed, volume } of segments) {
        const first = Math.round((offset / seconds) * samples.length)
        const last = Math.round((until / seconds) * samples.length)
        const step = (((speed * seconds) / duration) * input.length) / samples.length
        for (let i = first; i < last; i++) {
          const pos = start * input.length + (i - first) * step
          const j = Math.floor(pos)
          const a = input[j] ?? 0,
            b = input[j + 1] ?? a
          const gain = previous + (volume - previous) * Math.min(1, (i - first) / 240)
          samples[i] = gain * (a + (b - a) * (pos - j))
        }
        previous = volume
      }
    }
    return out
  }
  return { seconds, sourceAt, screenAt, audio }
}
export type StoryTime = ReturnType<typeof storyTime>

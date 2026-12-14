import type { StoryTime } from './storyTime.ts'
import { AudioPreview } from '../audio/preview.ts'
import { sandLevel } from '../audio/track.ts'
import type { FilmScore } from './film.ts'
import { channels, defaultMix, filmTracks, type Channel, type Recordings } from './foley.ts'

// A change of drawing, material, opening or duration changes the sound.
// Visual edits and seeks can reuse the same PCM.
export class FilmMonitor extends AudioPreview {
  private take?: { timing?: StoryTime; score: FilmScore; seconds: number; tracks: ReturnType<typeof filmTracks> }
  private clips: Recordings = {}

  useRecordings(clips: Recordings) {
    this.clips = clips
    this.take = undefined
  }
  private mix = { ...defaultMix }
  private gains = new Map<Channel, AudioParam>()

  setChannel(channel: Channel, level: number) {
    this.mix[channel] = level
    const gain = this.gains.get(channel)
    if (gain) this.ramp(gain, level)
  }

  constructor() {
    super()
    this.setLevel(sandLevel)
  }

  start(score: FilmScore, seconds: number, offset: number, failed: () => void, rate = 1, timing?: StoryTime) {
    let { take } = this
    if (
      !take ||
      take.seconds !== seconds ||
      take.timing !== timing ||
      take.score.axes !== score.axes ||
      take.score.scoutFinish !== score.scoutFinish ||
      take.score.bare !== score.bare ||
      take.score.metered !== score.metered ||
      take.score.samples !== score.samples ||
      take.score.material !== score.material ||
      take.score.duration !== score.duration ||
      take.score.firstContact !== score.firstContact
    ) {
      // Keep full-level PCM cached. Moving the level slider ramps the
      // monitor gain without rebuilding the take or resetting the clock.
      const tracks = filmTracks(score, seconds, 0, this.clips)
      if (timing) {
        for (const key of channels) {
          const track = tracks[key]
          if (track) tracks[key] = timing.audio(track, timing.seconds, 0, key === 'joints' ? 1 : 0)
        }
      }
      take = { score, seconds, tracks, timing }
      this.take = take
    }
    const { tracks } = take
    const active = channels.filter((key) => tracks[key])
    const layers = active.map((key) => ({ buffer: tracks[key]!, level: this.mix[key] }))
    const gains = this.playTracks(layers, offset, false, failed, rate)
    this.gains.clear()
    active.forEach((key, i) => {
      this.gains.set(key, gains[i])
    })
  }
}

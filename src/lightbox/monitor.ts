import { AudioPreview } from '../audio/preview.ts'
import { sandLevel } from '../audio/track.ts'
import type { FilmScore } from './film.ts'
import { lightboxAudio } from './foley.ts'

// A change of drawing, material, opening or duration changes the sound.
// Visual edits and seeks can reuse the same PCM.
export class FilmMonitor extends AudioPreview {
  private take?: { score: FilmScore; seconds: number; buffer: AudioBuffer }

  constructor() {
    super()
    this.setLevel(sandLevel)
  }

  start(score: FilmScore, seconds: number, offset: number, failed: () => void) {
    let { take } = this
    if (
      !take ||
      take.seconds !== seconds ||
      take.score.samples !== score.samples ||
      take.score.material !== score.material ||
      take.score.duration !== score.duration ||
      take.score.firstContact !== score.firstContact
    ) {
      // Keep full-level PCM cached. Moving the level slider ramps the
      // monitor gain without rebuilding the take or resetting the clock.
      take = { score, seconds, buffer: lightboxAudio(score, seconds, 0, 1) }
      this.take = take
    }
    this.play(take.buffer, offset, false, failed)
  }
}

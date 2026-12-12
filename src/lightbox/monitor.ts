import { AudioPreview } from '../audio/preview.ts'
import type { FilmScore } from './film.ts'
import { lightboxAudio } from './foley.ts'

// A change of drawing, material, opening or duration changes the sound.
// Visual edits and seeks can reuse the same PCM.
export class FilmMonitor extends AudioPreview {
  private take?: { score: FilmScore; seconds: number; buffer: AudioBuffer }

  start(score: FilmScore, seconds: number, offset: number, failed: () => void) {
    let { take } = this
    if (
      !take ||
      take.seconds !== seconds ||
      take.score.samples !== score.samples ||
      take.score.material !== score.material ||
      take.score.firstContact !== score.firstContact
    ) {
      take = { score, seconds, buffer: lightboxAudio(score, seconds) }
      this.take = take
    }
    this.play(take.buffer, offset, false, failed)
  }
}

import { cameraGains, type SoundCamera } from './soundCamera.ts'
import type { StoryTime } from '../story/storyTime.ts'
import { AudioPreview } from '../audio/preview.ts'
import { sampleRate, sandLevel } from '../audio/track.ts'
import type { FilmScore } from '../tools/film.ts'
import { channels, defaultMix, portableScore, type Channel, type Recordings } from './foley.ts'
import type { FoleyReply, FoleyRequest } from './foley.worker.ts'

type Tracks = Partial<Record<Channel, AudioBuffer>>
type Take = { camera?: SoundCamera; timing?: StoryTime; score: FilmScore; seconds: number; tracks?: Tracks; worker?: Worker }
type Cue = { offset: number; rate: number; failed: () => void; at: number }

// A change of drawing, material, opening or duration changes the sound.
// Seeks within a Story camera take can reuse the same PCM. A new take is synthesized
// in a worker so the picture keeps playing, and the sound joins it in step.
export class FilmMonitor extends AudioPreview {
  private take?: Take
  private cue?: Cue
  private clips: Recordings = {}
  private mix = { ...defaultMix }
  private gains = new Map<Channel, AudioParam>()
  // Called when a take starts or finishes synthesizing.
  onbusy?: (busy: boolean) => void

  constructor() {
    super()
    this.setLevel(sandLevel)
  }

  get busy() {
    return !!this.take && !this.take.tracks
  }

  useRecordings(clips: Recordings) {
    this.clips = clips
    this.discard()
  }

  setChannel(channel: Channel, level: number) {
    this.mix[channel] = level
    const gain = this.gains.get(channel)
    if (gain) this.ramp(gain, level)
  }

  // Synthesize a take ahead of playback.
  prepare(score: FilmScore, seconds: number, timing?: StoryTime, camera?: SoundCamera) {
    this.warm()
    this.load(score, seconds, timing, camera)
  }

  start(score: FilmScore, seconds: number, offset: number, failed: () => void, rate = 1, timing?: StoryTime, camera?: SoundCamera) {
    const { tracks } = this.load(score, seconds, timing, camera)
    if (tracks) {
      this.cue = undefined
      this.playTake(tracks, offset, failed, rate)
      return
    }
    super.stop()
    this.warm()
    this.cue = { offset, rate, failed, at: performance.now() }
  }

  stop() {
    this.cue = undefined
    super.stop()
  }

  private load(score: FilmScore, seconds: number, timing?: StoryTime, camera?: SoundCamera) {
    const { take } = this
    if (
      take &&
      take.seconds === seconds &&
      take.timing === timing &&
      take.camera?.take === camera?.take &&
      take.score.axes === score.axes &&
      take.score.scoutFinish === score.scoutFinish &&
      take.score.bare === score.bare &&
      take.score.metered === score.metered &&
      take.score.samples === score.samples &&
      take.score.material === score.material &&
      take.score.duration === score.duration &&
      take.score.firstContact === score.firstContact
    )
      return take
    this.discard()
    const next: Take = { score, seconds, timing, camera }
    this.take = next
    const worker = new Worker(new URL('./foley.worker.ts', import.meta.url), { type: 'module' })
    next.worker = worker
    const done = (reply: FoleyReply) => {
      worker.terminate()
      next.worker = undefined
      if (this.take !== next) return
      const cue = this.cue
      if ('error' in reply) {
        this.take = undefined
        this.cue = undefined
        this.onbusy?.(false)
        cue?.failed()
        return
      }
      // Keep full-level PCM cached. Moving the level slider ramps the
      // monitor gain without rebuilding the take or resetting the clock.
      const tracks: Tracks = {}
      for (const key of channels) {
        const pcm = reply.tracks[key]
        if (!pcm) continue
        const buffer = new AudioBuffer({ numberOfChannels: pcm.length, length: pcm[0].length, sampleRate })
        pcm.forEach((data, i) => buffer.copyToChannel(data, i))
        tracks[key] = buffer
      }
      next.tracks = tracks
      this.onbusy?.(false)
      if (!cue) return
      // The picture kept its own clock while the sound was prepared.
      const offset = cue.offset + ((performance.now() - cue.at) / 1000) * cue.rate
      this.playTake(tracks, offset, cue.failed, cue.rate)
    }
    worker.onmessage = ({ data }: MessageEvent<FoleyReply>) => done(data)
    worker.onerror = (event) => {
      event.preventDefault()
      done({ error: event.message || 'Sound synthesis failed' })
    }
    try {
      const request: FoleyRequest = {
        score: portableScore(score, seconds),
        seconds,
        clips: this.clips,
        story: timing?.source,
        gains: camera && cameraGains(camera, score.duration, timing),
      }
      worker.postMessage(request)
    } catch (error) {
      worker.terminate()
      this.take = undefined
      throw error
    }
    this.onbusy?.(true)
    return next
  }

  // Forget the cached take and stop any synthesis still running for it.
  private discard() {
    const { take } = this
    this.take = undefined
    take?.worker?.terminate()
    if (take && !take.tracks) this.onbusy?.(false)
  }

  private playTake(tracks: Tracks, offset: number, failed: () => void, rate: number) {
    const active = channels.filter((key) => tracks[key])
    const layers = active.map((key) => ({ buffer: tracks[key]!, level: this.mix[key] }))
    const gains = this.playTracks(layers, offset, false, failed, rate)
    this.gains.clear()
    active.forEach((key, i) => {
      this.gains.set(key, gains[i])
    })
  }
}

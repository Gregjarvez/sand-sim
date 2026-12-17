import type { FilmScore } from '../tools/film.ts'
import { portableScore, type Mix, type Recordings } from './foley.ts'
import type { MixReply, MixRequest } from './foley.worker.ts'
import { cameraGains, type SoundCamera } from './soundCamera.ts'
import type { StoryTime } from '../story/storyTime.ts'

// Render an export's stereo mix in a worker: 48 kHz planar PCM, seconds
// long less trim samples. A 20-minute film synthesizes about a gigabyte of
// separate tracks, which stay in the worker and are freed when it ends.
export function renderSoundtrack(
  score: FilmScore,
  seconds: number,
  trim: number,
  level: number,
  mix: Mix,
  clips: Recordings,
  timing: StoryTime | undefined,
  signal: AbortSignal,
  loudness?: number,
  camera?: SoundCamera,
): Promise<{ pcm: Float32Array[]; before?: number; gain?: number }> {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker(new URL('./foley.worker.ts', import.meta.url), { type: 'module' })
    const finish = () => {
      worker.terminate()
      signal.removeEventListener('abort', abort)
    }
    const abort = () => {
      finish()
      reject(signal.reason)
    }
    signal.addEventListener('abort', abort)
    worker.onmessage = ({ data }: MessageEvent<MixReply>) => {
      finish()
      if ('error' in data) reject(Error('Could not mix the soundtrack. ' + data.error))
      else resolve(data)
    }
    worker.onerror = (event) => {
      event.preventDefault()
      finish()
      reject(Error('Could not mix the soundtrack. Try turning off audio.'))
    }
    // A story edit is synthesized on the natural clock, then retimed.
    const natural = timing ? [score.duration, 0] : [seconds, trim]
    const request: MixRequest = {
      kind: 'mix',
      score: portableScore(score, natural[0], natural[1]),
      seconds,
      trim,
      clips,
      story: timing?.source,
      gains: camera && cameraGains(camera, score.duration, timing, seconds, trim),
      level,
      mix,
      loudness,
    }
    worker.postMessage(request)
  })
}

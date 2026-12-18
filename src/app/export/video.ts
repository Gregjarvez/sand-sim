import { crop, frameSize, fullFormat, orientations, pictureSize, qualities, type Quality } from '../../camera/delivery.ts'
import type { CreateEngine, Movie } from '../../export/index.ts'
import { canSaveRenders, startRender } from '../../export/renders.ts'
import { replay } from '../../replay/replay.ts'
import { renderSoundtrack } from '../../soundtrack/soundtrack.ts'
import { input, select } from '../dom.ts'
import type { Editor } from '../editor.ts'

// Exports with even loudness sit here, a little under YouTube's -14 LUFS
// reference, so a calm film is neither turned down nor left near silent.
export const loudnessTarget = -16

// Take the film as it stands now, so later edits never reach the render.
export function videoRender(
  { art, drawing, choices, settings, playback, frame, sound }: Pick<Editor, 'art' | 'drawing' | 'choices' | 'settings' | 'playback' | 'frame' | 'sound'>,
) {
  const { strokes, bare } = drawing
  const { orientation } = choices
  const { timing } = playback
  const format = frame.format()
  const quality = select('quality').value as Quality
  const pace = Number(select('export-speed').value)
  const { fps } = qualities[quality]
  const size = frameSize(format, quality)
  const picture = pictureSize(orientation, quality)
  const scaleUp = picture.width / orientations[orientation].width
  const cut = crop(format, orientation)
  const area = { x: cut.x * scaleUp, y: cut.y * scaleUp, width: cut.width * scaleUp, height: cut.height * scaleUp }
  const seconds = Math.ceil((playback.runtime() / pace) * fps) / fps
  const audio = pace === 1 && input('sound').checked
  const target = audio && input('loudness').checked ? loudnessTarget : undefined
  const { rhythm, score, backend, soundCamera } = art
  const level = sound.volume / 100
  const mix = { ...sound.mix }
  const { recordings } = sound
  const setup = settings.read()
  let leveled = ''

  const create: CreateEngine = async (target) => {
    // Render the film's whole picture at the chosen resolution, then crop
    // it for the feed and square formats.
    const direct = format === fullFormat[orientation]
    const full = direct ? target : document.createElement('canvas')
    if (!direct) {
      full.width = picture.width
      full.height = picture.height
    }
    const out = direct ? undefined : target.getContext('2d', { alpha: false })!
    if (out) out.imageSmoothingQuality = 'high'
    const player = await replay(full, seconds * fps, backend, undefined, setup.view ? (setup.setting ?? 'morning') : false)
    player.configure(setup)
    player.reset(strokes, 'replace', bare)
    return {
      async render(t) {
        const progress = t / seconds
        const time = progress * (timing?.seconds ?? seconds)
        player.draw(timing ? timing.sourceAt(time) : progress, undefined, 0, undefined, { rhythm, acting: timing?.actingAt(time) })
        out?.drawImage(full, area.x, area.y, area.width, area.height, 0, 0, target.width, target.height)
      },
      dispose() {
        player.dispose()
        if (!direct) full.width = full.height = 0
      },
    }
  }

  return {
    size,
    frames: Math.round(seconds * fps),
    // What evening out the loudness did, once the sound is mixed.
    get leveled() { return leveled },
    async encode(name: string, signal: AbortSignal, progress: (fraction: number) => void, mixing: () => void): Promise<Blob> {
      const { encode } = await import('../../export/index.ts')
      const movie: Movie = {
        duration: seconds,
        width: size.width,
        height: size.height,
        fps,
        audio: audio
          ? async (length, trim) => {
              mixing()
              const sound = await renderSoundtrack(score, length, trim, level, mix, recordings, timing, signal, target, soundCamera)
              if (sound.before !== undefined && Number.isFinite(sound.before))
                leveled = `${Math.round(sound.before)} → ${target} LUFS`
              return sound.pcm
            }
          : undefined,
      }
      // Stream the MP4 to browser storage where possible. Assembling a long
      // 1080p film in memory can take gigabytes and crash the tab.
      let saved: Awaited<ReturnType<typeof startRender>> | undefined
      try {
        let file: Blob
        if (canSaveRenders()) {
          saved = await startRender(name)
          await encode(movie, create, progress, signal, saved.writable)
          signal.throwIfAborted()
          file = await saved.finish()
        } else file = await encode(movie, create, progress, signal)
        signal.throwIfAborted()
        if (!file.size) throw new Error('MP4 export produced an empty file.')
        return file
      } catch (error) {
        await saved?.discard()
        throw error
      }
    },
  }
}

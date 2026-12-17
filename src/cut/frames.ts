import { replay, type FilmSettings } from '../replay/replay.ts'
import type { Rhythm } from '../story/rhythm.ts'
import type { Stroke } from '../sand/sand.ts'
import { labelOf } from '../story/cut.ts'
import type { Cue, Marker } from '../story/story.ts'

export type FrameSource = {
  strokes: Stroke[]
  bare: boolean
  settings: FilmSettings
  rhythm?: Rhythm
  duration: number
}
const plain = (shot: Cue): Marker => {
  const marker: Marker & { end?: number } = { ...shot, out: undefined }
  delete marker.end
  return marker
}
type Job = { tile: boolean; key: string; at: number; shots: Cue[]; index: number; name?: Marker['name'] }

// Small pictures of the film for the timelines, filmed by a camera of their
// own while the film is paused. The main view never moves.
export function filmFrames(source: () => FrameSource | undefined, busy: () => boolean, ready: () => void) {
  const canvas = document.createElement('canvas')
  const pictures = new Map<string, string>()
  const jobs = new Map<string, Job>()
  let player: Awaited<ReturnType<typeof replay>> | undefined
  let starting = false, failed = false
  let film: FrameSource | undefined
  let loaded: { strokes?: Stroke[]; look?: string } = {}
  let framed: Cue[] | undefined
  let variant = ''
  let last = 0
  let timer = 0

  // A new drawing, machine or light makes every picture out of date.
  const lookOf = ({ settings, bare }: FrameSource) =>
    JSON.stringify([bare, { ...settings, artifact: typeof settings.artifact === 'string' ? settings.artifact : 'model', story: undefined }])
  function refresh() {
    const next = source()
    if (!next) return
    const look = lookOf(next)
    if (next.strokes !== loaded.strokes || look !== loaded.look) {
      pictures.clear()
      jobs.clear()
      loaded = { strokes: next.strokes, look }
      const tall = next.settings.orientation !== 'landscape'
      canvas.width = tall ? 180 : 320
      canvas.height = tall ? 320 : 180
      framed = undefined
      if (player) {
        player.configure(next.settings)
        player.reset(next.strokes, 'replace', next.bare)
      }
    }
    film = next
    return next
  }

  // One picture for every four seconds of a long shot, or the middle of a
  // short one, so zooming in and out reuses the same frames.
  function moment(shot: Cue, at: number, duration: number) {
    const from = shot.start * duration, to = shot.end * duration
    if (to - from < 6) return (shot.start + shot.end) / 2
    return Math.min(to - 0.3, Math.max(from + 0.3, 2 + 4 * Math.floor(at * duration / 4))) / duration
  }
  const looks = (shot: Cue, name = shot.name) =>
    [name, name === shot.name ? labelOf(shot) : '', shot.zoom, shot.orbit, shot.move, shot.hue, shot.brightness, shot.stop].join()

  function picture(shots: Cue[], index: number, at?: number, name?: Marker['name']) {
    const now = film ?? refresh()
    const shot = shots[index]
    if (!now || !shot || failed) return
    const when = moment(shot, at ?? (shot.start + shot.end) / 2, now.duration)
    const key = Math.round(when * now.duration * 10) + ':' + looks(shot, name)
    const done = pictures.get(key)
    if (!done) jobs.set(key, { key, at: when, shots, index, tile: !!name, name: name === shot.name ? undefined : name })
    // The first picture needs a second player. Let the page open first.
    if (!done && !timer) timer = window.setTimeout(step, player ? 60 : 1500)
    return done
  }

  async function start() {
    starting = true
    try {
      player = await replay(canvas, 0, '2d')
      if (film) {
        player.configure(film.settings)
        player.reset(film.strokes, 'replace', film.bare)
      }
    } catch {
      failed = true
    }
    starting = false
  }
  async function step() {
    timer = 0
    if (!jobs.size || failed) return
    if (busy()) {
      timer = window.setTimeout(step, 500)
      return
    }
    if (!player) {
      if (starting) return
      await start()
      // Planning the film and filming the first picture each take a while.
      if (!timer) timer = window.setTimeout(step)
      return
    }
    const started = performance.now()
    while (player && film && jobs.size && performance.now() - started < 24) {
      // Sand is cheapest to draw forwards, so work through the film in order.
      const list = [...jobs.values()].sort((a, b) => Number(b.tile) - Number(a.tile) || a.at - b.at)
      const job = (list[0].tile ? undefined : list.find(j => j.at >= last)) ?? list[0]
      // Cross a long gap in short steps to keep the page responsive.
      const stride = 20 / film.duration
      const wanted = job.name ? job.index + job.name : ''
      if (framed !== job.shots || variant !== wanted) {
        const { start, end } = job.shots[job.index]
        // Another angle needs only its own camera, between fixed ones.
        const markers = job.name ? [
          ...(start > 0 ? [{ start: 0, name: 'Above' as const }] : []),
          { ...plain(job.shots[job.index]), name: job.name, insert: undefined, continuous: undefined },
          ...(end < 1 ? [{ start: end, name: 'Above' as const }] : []),
        ] : job.shots.map(plain)
        player.configure({ ...film.settings, story: { ...film.settings.story, markers } })
        framed = job.shots
        variant = wanted
      }
      // Going back starts the sand again from the beginning.
      if (job.at < last - 1e-9) last = -stride
      const at = Math.max(0, job.at - last > stride ? last + stride : job.at)
      try {
        player.draw(at, undefined, 0, undefined, { rhythm: film.rhythm })
      } catch {
        failed = true
        return
      }
      last = at
      if (at !== job.at) continue
      jobs.delete(job.key)
      pictures.set(job.key, canvas.toDataURL('image/jpeg', 0.72))
    }
    ready()
    if (jobs.size && !timer) timer = window.setTimeout(step, 12)
  }
  return {
    picture,
    refresh,
    // Only the pictures on screen are worth making.
    forget(angles = false) {
      for (const [key, job] of jobs) if (job.tile === angles) jobs.delete(key)
    },
    get tall() { return canvas.height > canvas.width },
    get pending() { return jobs.size },
  }
}
export type FilmFrames = ReturnType<typeof filmFrames>

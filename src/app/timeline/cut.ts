import { cutDesk, type CutDesk } from '../../cut/desk.ts'
import { filmFrames } from '../../cut/frames.ts'
import type { Marker } from '../../story/story.ts'
import { mainArea, say } from '../dom.ts'
import type { Editor } from '../editor.ts'

// The cut of the open film, as both timelines edit it. Every edit is one
// step of undo.
export function filmCut(
  editor: Pick<Editor, 'art' | 'drawing' | 'settings' | 'history' | 'store' | 'playback' | 'pen' | 'photo' | 'scenes'>,
): CutDesk {
  const { art, drawing, settings } = editor
  const frames = filmFrames(
    () => drawing.strokes.length || art.lead
      ? { strokes: drawing.strokes, bare: drawing.bare, settings: settings.read(), rhythm: art.rhythm, duration: art.duration }
      : undefined,
    () => editor.playback.playing || editor.pen.pointer !== undefined || editor.photo.job.running || mainArea().inert || art.measuring,
    () => desk.tell('pictures'),
  )
  function commit(markers: Marker[] | undefined, at: number, variation = drawing.story.variation) {
    const { playback } = editor
    playback.stop()
    editor.history.remember()
    drawing.story = { ...drawing.story, markers, variation }
    art.configure(settings.read())
    playback.draw(at)
    playback.stop()
    editor.store.save()
    settings.save()
  }
  const desk = cutDesk({
    frames,
    generated: () => art.generated,
    edited: () => !!drawing.story.markers,
    scenes: () => art.scenes,
    timing: () => editor.playback.timing,
    duration: () => art.duration,
    position: () => editor.playback.position,
    playhead: () => editor.playback.playhead,
    score: () => art.score,
    commit: (markers, at) => commit(markers, at),
    vary: () => commit(undefined, editor.playback.position, (drawing.story.variation ?? 0) + 1),
    seek: seconds => editor.playback.seekScreen(seconds),
    hold: (scene, seconds) => editor.scenes.edit({ ...scene, hold: seconds }),
    say,
  })
  return desk
}

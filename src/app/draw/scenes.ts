import { directShots, filmShots } from '../../ai/direction.ts'
import { compositionId, finishScene, holdsOf, withHolds, type Scene } from '../../story/composition.ts'
import { contactMap, moveCuts } from '../../story/cut.ts'
import { button, get, select } from '../dom.ts'
import type { Editor, Scenes } from '../editor.ts'
import { sceneEditor } from './sceneEditor.ts'

// A film of several pictures on one tray, each reshaped into the next.
export function filmScenes(
  editor: Pick<Editor, 'art' | 'drawing' | 'settings' | 'history' | 'store' | 'playback' | 'pen' | 'guide'>,
): Scenes {
  const { art, drawing } = editor
  // A hold moves all that follows. Edited cuts stay on the same marks.
  function followMarks(before: typeof art.score) {
    const { markers } = drawing.story
    if (!markers || art.duration === before.duration) return
    drawing.story = { ...drawing.story, markers: moveCuts(markers, contactMap(before, art.score, { pause: 'ends' })) }
    art.configure(editor.settings.read())
    editor.store.save()
  }
  function edit({ title, end, hold }: Scene) {
    const before = art.score
    editor.history.replace({ strokes: finishScene(drawing.strokes, title, hold, end), bare: drawing.bare, story: drawing.story })
    followMarks(before)
    const cue = art.scenes.find(scene => scene.end === end)
    if (cue) editor.playback.seek(cue.reveal)
  }
  const showList = sceneEditor(get('scene-list'), at => editor.playback.seek(at), edit)
  button('finish-scene').onclick = () => {
    const { bare, strokes, story } = drawing
    if (!bare || !strokes.length || editor.pen.pointer !== undefined) return
    editor.history.replace({ strokes: finishScene(strokes, 'Scene ' + (art.scenes.length + 1)), bare, story })
  }
  return {
    edit,
    film(strokes, plans, story, timed) {
      const { playback, settings } = editor
      const cameraLost = select('camera').disabled
      if (editor.pen.pointer !== undefined) return
      if (editor.guide.image) editor.guide.show()
      // Open the film as it was cut, then give it any newer holds.
      const cutFor = timed && story?.markers && timed.join() !== holdsOf(strokes).join() ? withHolds(strokes, timed) : strokes
      editor.history.replace({
        strokes: cutFor, bare: true, story,
        controls: {
          orientation: 'landscape', format: 'landscape', 'drawing-axis': 'across',
          machine: 'true', mechanism: 'pivot', material: 'river',
          camera: cameraLost ? 'flat' : 'story',
        },
      }, 'demo')
      if (cutFor !== strokes) {
        const before = art.score
        playback.stop()
        drawing.strokes = strokes
        art.reset(strokes, 'replace', true)
        followMarks(before)
        playback.draw(0)
      }
      if (!plans?.some(plan => plan.length) || select('camera').disabled) return
      const markers = directShots(art.score, art.shots ?? [], filmShots(art.score, art.scenes, plans))
      if (!markers) return
      drawing.story = { ...drawing.story, markers }
      art.configure(settings.read())
      playback.draw(playback.position)
      editor.store.save()
    },
    show() {
      const { playback } = editor
      showList(art.scenes, playback.position, playback.screenTime, playback.timing)
    },
    refresh() {
      const { scenes } = art
      const layered = drawing.bare && !!drawing.strokes.length
      get('scenes').hidden = !scenes.length
      button('scenes-board').hidden = !compositionId(drawing.strokes)
      get('next-scene').hidden = !layered
      button('finish-scene').hidden = !layered || scenes.at(-1)?.end === drawing.strokes.length - 1
      button('finish-scene').textContent = 'Finish scene ' + (scenes.length + 1)
    },
  }
}

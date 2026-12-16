import { directShots, filmShots } from '../../ai/direction.ts'
import { compositionId, finishScene } from '../../story/composition.ts'
import { button, get, select } from '../dom.ts'
import type { Editor, Scenes } from '../editor.ts'
import { sceneEditor } from './sceneEditor.ts'

// A film of several pictures on one tray, each reshaped into the next.
export function filmScenes(
  editor: Pick<Editor, 'art' | 'drawing' | 'settings' | 'history' | 'store' | 'playback' | 'pen' | 'guide'>,
): Scenes {
  const { art, drawing } = editor
  const showList = sceneEditor(get('scene-list'), at => editor.playback.seek(at), ({ title, end, hold }) => {
    editor.history.replace({ strokes: finishScene(drawing.strokes, title, hold, end), bare: drawing.bare, story: drawing.story })
    const cue = art.scenes.find(scene => scene.end === end)
    if (cue) editor.playback.seek(cue.reveal)
  })
  button('finish-scene').onclick = () => {
    const { bare, strokes, story } = drawing
    if (!bare || !strokes.length || editor.pen.pointer !== undefined) return
    editor.history.replace({ strokes: finishScene(strokes, 'Scene ' + (art.scenes.length + 1)), bare, story })
  }
  return {
    film(strokes, plans, story) {
      const { playback, settings } = editor
      const cameraLost = select('camera').disabled
      if (editor.pen.pointer !== undefined) return
      if (editor.guide.image) editor.guide.show()
      editor.history.replace({
        strokes, bare: true, story,
        controls: {
          orientation: 'landscape', format: 'landscape', 'drawing-axis': 'across',
          machine: 'true', mechanism: 'pivot', material: 'river',
          camera: cameraLost ? 'flat' : 'story',
        },
      }, 'demo')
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
      get('scene-note').textContent = scenes.length
        ? 'Draw a path or transform this tray with a photo to add a scene.'
        : 'Keep this drawing as the first scene. Continue with Draw a path or transform it with a photo.'
    },
  }
}

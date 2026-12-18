import { firstDrawing, pattern } from '../drawing/patterns.ts'
import { replay } from '../replay/replay.ts'
import { loadScenery } from '../stage/scenery.ts'
import { loadWood } from '../stage/wood.ts'
import type { Setting } from '../tools/film.ts'
import './styles.css'
import { shotList } from './camera/shots.ts'
import { filmCamera } from './camera/view.ts'
import { aiDirector } from './director/director.ts'
import { drawingHistory } from './document/history.ts'
import { lastFilm } from './document/shelf.ts'
import { drawingStore, restoreDrawing, shelved } from './document/store.ts'
import { showTitle } from './document/title.ts'
import { button, filmCanvas, get, mainArea, reducedMotion, say, select } from './dom.ts'
import { compositions } from './draw/compositions.ts'
import { exampleDrawings } from './draw/examples.ts'
import { handTool } from './draw/handTool.ts'
import { drawingPen } from './draw/pen.ts'
import { filmScenes } from './draw/scenes.ts'
import type { Drawing, Editor } from './editor.ts'
import { filmExporter } from './export/exporter.ts'
import { mountPage } from './page.ts'
import { tracingGuide } from './photo/guide.ts'
import { photoToSand } from './photo/photoToSand.ts'
import { photoBrowser } from './photo/photos.ts'
import { filmFrame } from './preview/frame.ts'
import { showMode } from './preview/mode.ts'
import { filmPlayback } from './preview/playback.ts'
import { showSolver } from './preview/solver.ts'
import { filmControls } from './settings/controls.ts'
import { filmSettings, restoreSettings } from './settings/settings.ts'
import { dialogs } from './shell/dialogs.ts'
import { keyboardShortcuts } from './shell/shortcuts.ts'
import { watchStatus } from './shell/status.ts'
import { inspectorTabs } from './shell/tabs.ts'
import { workspace } from './shell/workspace.ts'
import { soundMixer } from './sound/mixer.ts'
import { drawingArm } from './stage/arm.ts'
import { showLamp, tableLight } from './stage/light.ts'
import { tableObjects } from './stage/table.ts'
import { filmCut } from './timeline/cut.ts'
import { filmTimeline } from './timeline/timeline.ts'

// 1. The page, and the settings this browser last used.
mountPage()
watchStatus()
const drawing: Drawing = { strokes: pattern(firstDrawing), recipe: firstDrawing, bare: false, story: {} }
const editor = { drawing } as Editor
editor.tabs = inspectorTabs(editor)
editor.choices = restoreSettings(editor.tabs)
showLamp(editor.choices)
select('artifact').value = editor.choices.artifact
editor.settings = filmSettings(editor)

// Show the page before the player prepares its sand, which takes a moment.
// Load only the active room, timber and any saved drawing alongside startup.
// A long film from the last visit is set aside unread, behind its button.
// A hidden tab paints no frames, so go on without one there.
const initialSetting: Setting | false = editor.choices.view ? (select('setting').value as Setting) : false
void loadWood()
if (initialSetting !== false) void loadScenery(initialSetting)
const restoredJob = restoreDrawing(drawing, (strokes) => editor.history.replace({ strokes }))
await new Promise<void>(resolve => {
  requestAnimationFrame(() => setTimeout(resolve))
  setTimeout(resolve, 60)
})

// 2. The player, which falls back to the 2D simulation without WebGPU.
let ready = false
const flat = new URLSearchParams(location.search).get('physics') === '2d'
const art = editor.art = await replay(filmCanvas(), 0, flat ? '2d' : 'auto', (error) => {
  say(ready
    ? 'WebGPU stopped. Your drawing is back in 2D.'
    : 'No WebGPU here, so the sand is 2D.')
  get('solver').dataset.reason = error.message
  if (ready) {
    showSolver(art)
    editor.playback.draw(editor.playback.position, !!editor.guide.image && !editor.playback.playing)
  }
}, initialSetting)
showSolver(art)
art.configure(editor.settings.read())
const { restored, rehearsals } = await restoredJob

// 3. The features. Each one owns its controls and its part of the editor.
editor.store = drawingStore(editor)
editor.history = drawingHistory(editor)
editor.controls = filmControls(editor)
editor.playback = filmPlayback(editor)
editor.sound = soundMixer(editor)
editor.workspace = workspace(editor)
editor.cut = filmCut(editor)
editor.timeline = filmTimeline(editor)
editor.shots = shotList(editor)
editor.scenes = filmScenes(editor)
editor.arm = drawingArm(editor)
editor.pen = drawingPen(editor)
editor.tool = handTool(editor)
editor.table = tableObjects(editor)
editor.light = tableLight(editor)
editor.camera = filmCamera(editor)
editor.frame = filmFrame(editor)
editor.guide = tracingGuide(editor)
editor.photo = photoToSand(editor)
editor.photos = photoBrowser(editor)
editor.director = aiDirector(editor)
editor.exporter = filmExporter(editor)
const examples = exampleDrawings(editor)
editor.library = compositions(editor)
keyboardShortcuts(editor)
dialogs(editor)
lastFilm(editor, showMeasured)

editor.refresh = () => {
  editor.history.refresh()
  editor.playback.refresh()
  editor.director.refresh()
  examples.refresh()
  editor.photo.refresh()
  editor.scenes.refresh()
  editor.arm.refresh()
  editor.tool.refresh()
  editor.pen.refresh()
  showMode(editor)
  showTitle(editor)
}

// The sand of a reopened film has been measured, which paces its Story cut.
function showMeasured() {
  const { playback, sound, store } = editor
  playback.draw(playback.position, !!editor.guide.image && !playback.playing)
  if (playback.playing) sound.sync(playback.playhead)
  else playback.stop()
  delete get('solver').dataset.busy
  editor.refresh()
  store.keepMeasurements(0)
}

// 4. The first picture. A first visit plays the example drawing. With a
// film on the shelf, the example waits for the user.
editor.tool.show(drawing.recipe)
editor.refresh()
// The storyboard can open as soon as the editor is wired up, before the
// initial 3D frame finishes compiling shaders and painting.
button('storyboard-open').disabled = false
const autoplay = !restored && !shelved() && !reducedMotion.matches
art.configure(editor.settings.read())
let painted = false
async function paintFirst() {
  if (painted) return
  painted = true
  if (restored) art.reopen(drawing.strokes, drawing.bare, rehearsals, showMeasured)
  else art.reset(drawing.strokes, 'replace', drawing.bare)
  // A reopened film shows its finished picture, so all of its sand is laid
  // first. Do that in slices and say how far it has come.
  const first = autoplay ? 0 : editor.camera.preview()
  const text = get('preview-loading-text')
  text.textContent = 'Settling sand…'
  await art.settle(first, (done) => { text.textContent = `Settling sand… ${Math.floor(done * 100)}%` })
  editor.playback.draw(first)
  editor.playback.stop()
  get('preview-loading').hidden = true
  if (!art.measuring) delete get('solver').dataset.busy
  editor.refresh()
  ready = true
  mainArea().inert = false
  setTimeout(examples.paint)
  if (autoplay && !location.hash.startsWith('#storyboard')) editor.playback.play()
  else if (art.measuring) say('Timing the film. Export is ready in a moment.')
}
requestAnimationFrame(() => setTimeout(() => void paintFirst()))
setTimeout(() => void paintFirst(), 60)

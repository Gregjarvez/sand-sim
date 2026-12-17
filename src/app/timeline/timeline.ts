import { afterPress } from '../../cut/elements.ts'
import type { Cue } from '../../story/story.ts'
import { button, get, mainArea, pressed, toggle } from '../dom.ts'
import type { Editor, Timeline } from '../editor.ts'
import { unfold } from '../shell/folds.ts'
import { cutSummary } from './summary.ts'
import { tracks } from './tracks.ts'

// The tracks below a Story film. Any other film keeps the plain bar.
export function filmTimeline(
  editor: Pick<Editor, 'cut' | 'tabs' | 'settings' | 'shots' | 'playback' | 'arm'>,
): Timeline {
  const { cut } = editor
  const dock = document.querySelector<HTMLElement>('.dock')!
  const scrubber = dock.querySelector<HTMLElement>('.track')!
  const lanes = tracks(dock, cut, {
    playing: () => editor.playback.playing,
    // Choosing a shot or a scene brings its controls forward.
    beat(_index, beat) {
      editor.tabs.show('camera')
      unfold(get('story-editor'))
      editor.shots.open(beat)
    },
    scene() {
      editor.tabs.show('draw')
      unfold(get('scene-list'))
    },
  })
  const redraw = afterPress(dock, lanes.later)
  const summary = cutSummary(get('cut-summary'), cut)

  const isFull = () => dock.classList.contains('desk')
  function lay(full: boolean) {
    if (isFull() === full) return
    dock.classList.toggle('desk', full)
    mainArea().classList.toggle('editing', full)
    if (full) dock.querySelector('.lane.over')!.append(scrubber)
    else dock.querySelector('.film-strip')!.insertBefore(scrubber, dock.querySelector('.cuttools'))
  }
  function fold(open: boolean) {
    dock.classList.toggle('folded', !open)
    toggle('tracks', open)
    const label = (open ? 'Hide' : 'Show') + ' the tracks'
    button('tracks').title = label + ' (T)'
    button('tracks').setAttribute('aria-label', label)
    lanes.later()
  }
  fold(pressed('tracks'))
  button('tracks').onclick = () => {
    fold(!pressed('tracks'))
    editor.settings.save()
  }
  button('track-scene').onclick = () => lanes.showScene()
  button('track-film').onclick = () => lanes.showFilm()
  button('track-in').onclick = () => lanes.zoomBy(1.6)
  button('track-out').onclick = () => lanes.zoomBy(1 / 1.6)

  cut.watch(event => {
    if (cut.lent || !isFull()) return
    if (event === 'pictures') return redraw()
    if (event === 'cut' || event === 'shot' && !editor.playback.playing) {
      cut.frames.refresh()
      lanes.draw()
      summary()
    } else if (event === 'shot') redraw()
    lanes.follow()
  })

  return {
    show(shots?: Cue[]) {
      // The tracks stay in place, at rest, while the arm is inspected.
      lay(!!shots || editor.arm.inspecting && isFull())
      dock.classList.toggle('still', !shots)
      cut.update(shots)
    },
    refresh: lanes.later,
    open: lanes.open,
    press(key) {
      if (!isFull() || editor.arm.inspecting) return false
      if (key === 'c') button('marker-add').click()
      else if (key === 'x') button('marker-out').click()
      else if (key === 'delete' || key === 'backspace') button('marker-delete').click()
      else if (key === 't') button('tracks').click()
      else if (key === '0') lanes.showFilm()
      else if (key === '+' || key === '=') lanes.zoomBy(1.6)
      else if (key === '-') lanes.zoomBy(1 / 1.6)
      else if (key === 'arrowup') cut.step(-1)
      else if (key === 'arrowdown') cut.step(1)
      else return false
      return true
    },
  }
}

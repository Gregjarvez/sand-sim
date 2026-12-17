import { get, updateRange } from '../dom.ts'
import type { Art, Editor, Shots } from '../editor.ts'
import { unfold } from '../shell/folds.ts'
import { storyEditor } from './storyEditor.ts'

// The cut of the film: a chip for each kind of shot, and the timeline.
export function shotList(
  editor: Pick<Editor, 'art' | 'drawing' | 'choices' | 'settings' | 'history' | 'store' | 'tabs' | 'playback' | 'pen' | 'arm' | 'sound'>,
): Shots {
  const { art, drawing, choices, settings } = editor
  const bar = get('camera-shots')
  const marks = get('shot-marks')
  let shown: Art['shots']
  let active = -1
  const showStory = storyEditor({
    position: () => editor.playback.position,
    duration: () => art.duration,
    story: () => drawing.story,
    generated: () => art.generated,
    toTrack: p => editor.playback.timing?.retimed ? editor.playback.timing.screenAt(p) / editor.playback.timing.seconds : p,
    fromTrack: p => editor.playback.timing?.retimed ? editor.playback.timing.sourceAt(p * editor.playback.timing.seconds) : p,
    range: updateRange,
    // Choosing a shot on the timeline brings its controls forward.
    jump(start) {
      editor.tabs.show('camera')
      unfold(get('story-editor'))
      editor.playback.seek(start)
    },
    commit(markers, at, variation = drawing.story.variation) {
      editor.playback.stop()
      editor.history.remember()
      drawing.story = { ...drawing.story, markers, variation }
      art.configure(settings.read())
      editor.playback.draw(at)
      editor.playback.stop()
      editor.tabs.show('camera')
      editor.store.save()
      settings.save()
    },
  })

  function list(shots: NonNullable<Art['shots']>) {
    for (const name of new Set(shots.map((s) => s.name))) {
      const item = document.createElement('button')
      item.textContent = name
      item.title = 'Jump to ' + name.toLowerCase() + ' shot'
      item.onclick = () => {
        const { start, end } = shots.find((s) => s.name === name && s.start > editor.playback.position) ??
          shots.find((s) => s.name === name)!
        if (!editor.playback.playing) return editor.playback.seek(end === 1 ? 1 : (start + end) / 2)
        // Start at the cut and rebase both clocks without cancelling editor.playback.
        editor.playback.draw(start)
        editor.sound.sync(editor.playback.screenTime(start))
      }
      bar.append(item)
    }
    for (const { name, start, end } of choices.tracking === 'story' ? [] : shots) {
      // The same cuts on the timeline, labelled where there is room.
      const mark = document.createElement('span')
      mark.style.left = 100 * start + '%'
      mark.style.width = 100 * (end - start) + '%'
      mark.textContent = name
      marks.append(mark)
    }
  }

  return {
    show() {
      const shots = editor.pen.inking || editor.arm.inspecting || !choices.view ? undefined : art.shots
      const index = shots?.findIndex((s) => editor.playback.position < s.end || s.end === 1) ?? -1
      if (shown !== shots) {
        shown = shots
        active = -1
        bar.hidden = marks.hidden = !shots
        bar.replaceChildren()
        marks.replaceChildren()
        if (!shots) return showStory(undefined, -1)
        list(shots)
      }
      if (!shots) return
      showStory(choices.tracking === 'story' ? shots : undefined, index)
      if (index === active) return
      if (active >= 0) marks.children[active].classList.remove('current')
      active = index
      marks.children[index].classList.add('current')
      for (const item of bar.children)
        item.setAttribute('aria-current', String(item.textContent === shots[index].name))
    },
  }
}

import { get, updateRange } from '../dom.ts'
import type { Art, Editor, Shots } from '../editor.ts'
import { storyEditor } from './storyEditor.ts'

// The cut of the film: a chip for each kind of shot, and the timeline.
export function shotList(
  editor: Pick<Editor, 'art' | 'drawing' | 'choices' | 'cut' | 'timeline' | 'tabs' | 'playback' | 'pen' | 'arm' | 'sound'>,
): Shots {
  const { art, drawing, choices } = editor
  const bar = get('camera-shots')
  const marks = get('shot-marks')
  let shown: Art['shots']
  let active = -1
  const controls = storyEditor({ desk: editor.cut, story: () => drawing.story, range: updateRange })
  editor.cut.watch(event => {
    const { cut } = editor
    if (cut.lent) return
    if (event !== 'pictures') controls.show(cut.shots.length ? cut.shots : undefined, cut.active())
    if (event === 'cut' || event === 'pictures' || !editor.playback.playing && event === 'shot') controls.showAngles()
  })
  // Take the pictures of the angles once they are on screen.
  new IntersectionObserver(([{ isIntersecting }]) => {
    if (isIntersecting) controls.showAngles()
  }).observe(get('marker-angles'))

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

  function show() {
    const shots = editor.pen.inking || editor.arm.inspecting || !choices.view ? undefined : art.shots
    const index = shots?.findIndex((s) => editor.playback.position < s.end || s.end === 1) ?? -1
    const story = choices.tracking === 'story' ? shots : undefined
    if (shown !== shots) {
      shown = shots
      active = -1
      bar.hidden = marks.hidden = !shots
      bar.replaceChildren()
      marks.replaceChildren()
      if (shots) list(shots)
    }
    editor.timeline.show(story)
    if (!shots || index === active) return
    marks.children[active]?.classList.remove('current')
    active = index
    marks.children[index]?.classList.add('current')
    for (const item of bar.children)
      item.setAttribute('aria-current', String(item.textContent === shots[index].name))
  }
  return {
    show,
    open(beat) {
      if (beat !== undefined) controls.beat(beat)
      controls.showAngles()
    },
  }
}

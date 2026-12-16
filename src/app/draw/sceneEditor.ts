import type { StoryTime } from '../../story/storyTime.ts'
import { formatTime } from '../../camera/delivery.ts'
import type { sceneTimes, Scene } from '../../story/composition.ts'

type Cues = ReturnType<typeof sceneTimes>

export function sceneEditor(list: HTMLElement, seek: (at: number) => void, edit: (scene: Scene) => void) {
  let displayed: Cues | undefined
  let current = -1
  let clock: StoryTime
  return (cues: Cues, position: number, screenTime: (progress: number) => number, timing: StoryTime) => {
    if (displayed !== cues || clock !== timing) {
      clock = timing
      displayed = cues
      current = -1
      list.replaceChildren(...cues.map((scene, index) => {
        const row = document.createElement('div')
        const jump = document.createElement('button')
        jump.textContent = formatTime(screenTime(scene.reveal))
        jump.title = 'Show ' + scene.title
        jump.onclick = () => seek(scene.reveal)
        const title = document.createElement('input')
        title.value = scene.title
        title.maxLength = 48
        title.setAttribute('aria-label', 'Scene ' + (index + 1) + ' name')
        title.onchange = () => {
          if (title.value.trim() && title.value.trim() !== scene.title) edit({ ...scene, title: title.value })
          else title.value = scene.title
        }
        const hold = document.createElement('select')
        hold.setAttribute('aria-label', 'Scene ' + (index + 1) + ' hold')
        hold.title = 'Pause before continuing'
        for (let i = 1; i <= 12; i++) hold.add(new Option(i + ' s', String(i)))
        hold.value = String(scene.hold)
        hold.onchange = () => edit({ ...scene, hold: Number(hold.value) })
        row.append(jump, title, hold)
        return row
      }))
    }
    const index = cues.findIndex(scene => position <= scene.until)
    if (index === current) return
    list.children[current]?.removeAttribute('aria-current')
    list.children[index]?.setAttribute('aria-current', 'true')
    current = index
  }
}

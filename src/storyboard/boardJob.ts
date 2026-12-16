import type { BoardEditor, BoardJob } from './boardEditor.ts'
import { get } from './elements.ts'

// Making pictures and drawing the film take a while, so one runs at a time,
// with its progress over the canvas.
export function boardJob(editor: Pick<BoardEditor, 'open' | 'film' | 'render' | 'say'>): BoardJob {
  let job: AbortController | undefined
  get('board-cancel').onclick = () => job?.abort()
  return {
    get running() { return !!job },
    async run(work) {
      if (job) return
      const controller = job = new AbortController()
      editor.say('Working…')
      get('board-cancel').hidden = false
      editor.film.showNext()
      try {
        await work(controller.signal)
      } catch (error) {
        if (job === controller) editor.say(controller.signal.aborted ? 'Cancelled. Your board is unchanged.' : (error as Error).message)
      } finally {
        if (job === controller) {
          job = undefined
          editor.open.working.clear()
          get('board-cancel').hidden = true
          editor.render()
        }
      }
    },
    cancel() {
      job?.abort()
      job = undefined
      get('board-cancel').hidden = true
    },
  }
}

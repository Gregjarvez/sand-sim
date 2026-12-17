import type { Stroke } from '../sand/sand.ts'
import { compositionId, filmPrint, holdsOf } from '../story/composition.ts'
import type { Story } from '../story/story.ts'
import { saveCut, type Cut } from './compositions.ts'

type OpenFilm = { strokes: Stroke[]; story: Story }

// Edits to the cut of a library film are saved beside its sand, from the
// Lightbox and the storyboard alike.
export function cutKeeper(
  film: () => OpenFilm,
  saved: (id: string, cut: Cut) => void,
  failed: (message: string) => void,
) {
  // What the library holds for each film opened here.
  const known = new Map<string, string>()
  let timer = 0
  let saving: Promise<unknown> = Promise.resolve()
  function read() {
    const { strokes, story } = film(), id = compositionId(strokes)
    return id ? { id, cut: { print: filmPrint(strokes), story, holds: holdsOf(strokes) } } : undefined
  }
  function save() {
    clearTimeout(timer)
    timer = 0
    const now = read()
    if (!now) return
    const { id, cut } = now, text = JSON.stringify(cut), before = known.get(id)
    if (text === before) return
    known.set(id, text)
    saving = saving.then(() => saveCut(id, cut)).then(() => saved(id, cut)).catch((error: Error) => {
      if (known.get(id) === text) known.set(id, before ?? '')
      failed(error.message)
    })
  }
  window.addEventListener('pagehide', () => { if (timer) save() })
  return {
    // The film just came from the library, so there is nothing to save yet.
    opened() {
      clearTimeout(timer)
      timer = 0
      const now = read()
      if (now) known.set(now.id, JSON.stringify(now.cut))
    },
    changed() {
      const now = read()
      // A film that was never opened here is first known as it stands.
      if (!now || !known.has(now.id)) return
      clearTimeout(timer)
      timer = window.setTimeout(save, 500)
    },
    flush() {
      if (timer) save()
      return saving
    },
  }
}

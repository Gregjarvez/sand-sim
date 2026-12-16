import { breaker, breakerTitle } from '../../drawing/examples/breaker.ts'
import { crescent } from '../../drawing/examples/crescent.ts'
import { lotus, lotusTitle } from '../../drawing/examples/lotus.ts'
import { nightWatch, nightWatchTitle } from '../../drawing/examples/nightWatch.ts'
import { performanceScenes, performanceTitle } from '../../drawing/examples/performance.ts'
import { valley } from '../../drawing/examples/valley.ts'
import { firstDrawing, pattern, type Pattern } from '../../drawing/patterns.ts'
import { paintThumb } from '../../drawing/thumbs.ts'
import { compose, compositionTitle } from '../../story/composition.ts'
import { button, input, reducedMotion, select, toggle } from '../dom.ts'
import type { Editor } from '../editor.ts'

const patterns: Pattern[] = ['bloom', 'river', 'paris']
const studies = { valley, crescent }
// Examples told in scenes, with a title that marks the open drawing as one.
const films = {
  breaker: { title: breakerTitle, scenes: () => [{ title: 'White water', strokes: breaker() }] },
  lotus: { title: lotusTitle, scenes: () => [{ title: 'Reflections', strokes: lotus() }] },
  'night-watch': { title: nightWatchTitle, scenes: nightWatch },
  performance: { title: performanceTitle, scenes: performanceScenes },
}

// The Start section: example drawings and a blank tray.
export function exampleDrawings(
  editor: Pick<Editor, 'art' | 'drawing' | 'choices' | 'settings' | 'history' | 'playback' | 'camera' | 'tool' | 'pen' | 'scenes' | 'guide'>,
) {
  const { art, drawing, choices, settings } = editor
  // Clear the guide and keep the current settings before an example plays.
  function prepare() {
    if (editor.pen.pointer !== undefined) return false
    if (editor.guide.image) editor.guide.show()
    return true
  }
  function keepSettings() {
    art.configure(settings.read())
    settings.save()
  }

  button('new').onclick = () =>
    editor.history.replace({ strokes: [] }, art.lead && !editor.guide.image && !reducedMotion.matches ? 'demo' : 'edit')
  button('bare').onclick = () => {
    if (editor.pen.pointer !== undefined) return
    editor.history.replace({ strokes: [], bare: true })
    editor.pen.toggle()
  }
  for (const name of patterns)
    button(name).onclick = () => {
      if (!prepare()) return
      keepSettings()
      const recipe = drawing.bare ? { ...firstDrawing, pattern: name } : editor.tool.recipe(name)
      editor.history.replace({ strokes: pattern(recipe), recipe }, 'demo')
    }
  button('valley').onclick = () => {
    if (!prepare()) return
    keepSettings()
    editor.history.replace({ strokes: valley(), bare: true, study: 'valley' }, 'demo')
  }
  // Crescent is drawn to be seen through the arm's camera.
  button('crescent').onclick = () => {
    if (!prepare()) return
    input('machine').checked = true
    select('mechanism').value = 'pivot'
    if (!select('camera').disabled && !choices.view) {
      choices.view = editor.camera.presets().crane
      choices.tracking = 'story'
    }
    editor.camera.show()
    keepSettings()
    editor.history.replace({ strokes: crescent(), bare: true, study: 'crescent' }, 'demo')
  }
  for (const [id, { title, scenes }] of Object.entries(films))
    button(id).onclick = () => editor.scenes.film(compose(title, scenes()))

  return {
    // Paint each example as a small plan of its strokes.
    paint() {
      const thumb = (name: string) => document.querySelector<HTMLCanvasElement>(`[data-thumb=${name}]`)!
      for (const name of patterns) paintThumb(thumb(name), pattern({ ...firstDrawing, pattern: name }), false)
      for (const [name, strokes] of Object.entries(studies)) paintThumb(thumb(name), strokes(), true)
      for (const [name, { scenes }] of Object.entries(films)) paintThumb(thumb(name), scenes()[0].strokes, true)
    },
    refresh() {
      const { study, recipe, bare, strokes } = drawing
      const { inking } = editor.pen
      const title = compositionTitle(strokes)
      for (const name of Object.keys(studies)) toggle(name, study === name && !inking)
      for (const [name, film] of Object.entries(films)) toggle(name, title === film.title && !inking)
      for (const name of patterns) toggle(name, !inking && recipe?.pattern === name)
      toggle('bare', bare && !study && !title)
      toggle('new', !bare && !recipe && !study && !strokes.length && !inking)
    },
  }
}

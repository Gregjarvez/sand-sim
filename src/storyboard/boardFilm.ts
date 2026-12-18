import { Brush, Play, Sparkles } from 'lucide'
import { automaticJev } from '../ai/autoReview.ts'
import { onProvider, providerName } from '../ui/modelMenus.ts'
import { pictureModel, pictureModels } from '../ai/pictureModels.ts'
import { sceneLimit } from '../ai/storyboard.ts'
import { labelFilm } from '../story/composition.ts'
import { relabel } from '../ui/icons.ts'
import { copyBoard, filmKey, lengthOptions, sandEngines, savedDrawing } from './board.ts'
import type { BoardEditor, BoardFilm } from './boardEditor.ts'
import { saveFilm, type Film } from './compositions.ts'
import { get, select } from './elements.ts'
import { planFilm, type Rehearsal } from './imageFilm.ts'
import { poster } from './pictures.ts'

export const filmPanel = `
      <section id="board-film" role="tabpanel" aria-labelledby="board-tab-film" hidden>
        <label class="stacked" for="board-idea">Film brief</label>
        <textarea id="board-idea" rows="6" maxlength="2000" placeholder="Story, characters and style for every scene…"></textarea>
        <p class="note" id="board-saved-drawing" hidden></p>
        <div class="field"><label for="board-method">Sand engine</label><select id="board-method">${Object.entries(sandEngines).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select></div>
        <p class="note" id="board-method-note"></p>
        <p class="note" id="board-jev" hidden></p>
        <button class="bordered" id="board-recheck" title="Draws every scene again. Edits to the cut start over" hidden>Redraw and check</button>
        <div class="field"><label for="board-pace">Scene length</label><select id="board-pace">${lengthOptions}</select></div>
        <p class="note" id="board-pace-note"></p>
      </section>`

// Drawing the board in sand. One button holds the next step, so the way to
// a film is always clear.
export function boardFilm(
  editor: Pick<BoardEditor, 'open' | 'record' | 'job' | 'pictures' | 'conversation' | 'render' | 'say'>,
  // Close the board and put the film on the table.
  show: (film: Film) => void,
): BoardFilm {
  const { open, say } = editor
  const method = select('board-method'), pace = select('board-pace'), artist = select('board-images')
  // The director's plans for unchanged scenes, kept while the board is open.
  let directions: Rehearsal['directions'] = new Map()
  let jev = false
  const findJev = () => void automaticJev().then(on => {
    jev = on
    get('board-jev').hidden = !on
    if (open.id) showNext()
  })
  findJev()
  // A busy start can miss the answer, so ask again where it is shown.
  get('board-tab-film').addEventListener('click', findJev)
  onProvider(() => { if (open.id) showNext() })
  const isCurrent = () => !!open.film && open.film.key === filmKey(open.board, method.value, Number(pace.value))

  function showNext() {
    const button = get('board-next')
    const { scenes } = open.board
    const busy = editor.job.running
    const blanks = scenes.filter(s => !s.image).length
    const ready = scenes.length >= 2 && !blanks
    const step = blanks ? 'create' : ready && isCurrent() ? 'open' : 'draw'
    button.dataset.step = step
    const { name, cents } = pictureModels[pictureModel(artist.value)]
    relabel(button, step === 'create' ? Sparkles : step === 'open' ? Play : Brush,
      step === 'create' ? 'Create ' + (blanks === 1 ? '1 image' : blanks + ' images')
        : step === 'open' ? 'Open film' : open.film ? 'Draw again' : 'Draw in sand')
    button.title = step === 'create' ? name + ' on your paid fal.ai account'
      : step === 'open' ? 'Open in Lightbox'
        : ready ? (open.film?.timed ? 'Draw it again. Your edits to the cut start over' : 'Draw and save the film') + (jev ? '. Jev sends each sand preview to TypeSafe, which may use credits.' : '') : 'Needs two scenes with images'
    // What leaves this computer, beside the button that sends it.
    const cost = get('board-cost')
    cost.hidden = step !== 'create'
    cost.textContent = 'Sends text and images to fal.ai · about ' + blanks * cents + '¢'
    button.disabled = busy || step === 'draw' && !ready
    artist.disabled = busy
    const recheck = get('board-recheck')
    recheck.hidden = !jev || step !== 'open'
    recheck.disabled = busy
    const older = get('board-open-film')
    older.hidden = !open.film || step === 'open'
    older.disabled = busy
    const source = get('board-saved-drawing')
    source.textContent = savedDrawing(open.film?.key)
    source.hidden = !source.textContent
    older.title = source.textContent || 'The board has changed since this film'
    get('board-add').disabled = get('board-import').disabled = scenes.length >= sceneLimit
    const fidelity = method.value === 'fidelity'
    const orbit = method.value === 'orbit'
    get('board-method-note').textContent = method.value === 'director'
      ? 'Sends the brief, images and sand previews to ' + providerName() + '.'
      : fidelity ? 'Mica tests diffuser, blade and rake moves against each picture. Auto keeps the sand. Use Clear for a very different scene.'
      : orbit ? 'Mica draws in expanding curves. Auto keeps the sand in place and reworks the areas that change.'
        : jev ? 'Drawn on this computer.' : 'Stays on this computer.'
    get('board-jev').textContent = 'Jev sends each sand preview and description to TypeSafe, and flagged ones to ' + providerName() + ', which may redraw a scene once. May use credits.'
    const count = Math.max(1, scenes.length)
    const minutes = Math.max(1, Math.round(((count + 0.5) * Number(pace.value) + 12 * count + 10) / 60))
    get('board-pace-note').textContent = fidelity
      ? 'Longer scenes allow more moves. Clearing and holds take extra time.'
      : orbit
      ? 'Longer scenes add finer curves. Allow extra time for lifts and tool changes, or export as a time-lapse.'
      : 'About ' + minutes + ' min in all'
  }

  // The pictures go to the sand engine only when you ask. It draws a copy
  // of the board, so you can keep working while it plans.
  async function draw(signal: AbortSignal, recheck = false) {
    const key = open.id!
    const snapshot = copyBoard(open.board)
    const version = editor.record.revision
    const seconds = Number(pace.value)
    const label = filmKey(snapshot, method.value, seconds)
    const { scenes } = snapshot
    const { working } = open
    const drawn: NonNullable<Film['sand']> = {}
    let still: HTMLCanvasElement | undefined
    for (const scene of scenes) working.set(scene.id, 'Waiting…')
    const plan = await planFilm(snapshot.title, scenes, {
      method: method.value as Rehearsal['method'], brief: snapshot.idea, directions, length: seconds, recheck,
      progress(i, stage = 'Planning') {
        working.set(scenes[i].id, stage + '…')
        say(stage + ' · ' + (i + 1) + ' / ' + scenes.length + '…')
        editor.render()
      },
      reveal(i, canvas, note) {
        still = canvas
        working.delete(scenes[i].id)
        open.sand[scenes[i].id] = drawn[scenes[i].id] = { image: poster(canvas), note }
        editor.render()
      },
    }, signal).catch(error => {
      open.sand = { ...open.film?.sand }
      throw error
    })
    const result: Film = { ...plan, key: label, sand: drawn }
    if (key === open.id) {
      open.film = result
      open.sand = { ...drawn }
    }
    await editor.record.flush()
    await saveFilm(key, result, { title: snapshot.title, scenes: scenes.length, poster: poster(still!) })
      .catch(() => { throw Error('The film is drawn but not saved. Open it now, or check that npm run dev is running and draw again.') })
    if (key !== open.id) return
    say('')
    // Keep the board open when you have carried on working on it.
    if (version === editor.record.revision && !editor.conversation.busy) openFilm()
    else say('Film drawn and saved.')
  }
  function named() {
    const { film, id, board } = open
    if (!film || !id) return
    const { holds } = film
    const parts = isCurrent() ? board.scenes.map((s, i) => ({ prompt: s.prompt, title: s.title || 'Scene ' + (i + 1), hold: s.hold ?? holds?.[i] ?? 3 })) : []
    return { ...film, strokes: labelFilm(film.strokes, id, board.title, parts) }
  }
  function openFilm() {
    const film = named()
    if (film) show(film)
  }
  get('board-next').onclick = () => {
    const step = get('board-next').dataset.step
    if (step === 'open') return openFilm()
    void editor.job.run(step === 'create' ? editor.pictures.createAll : draw)
  }
  get('board-open-film').onclick = openFilm
  get('board-recheck').onclick = () => void editor.job.run(signal => draw(signal, true))
  method.onchange = artist.onchange = pace.onchange = () => editor.record.changed()

  return { isCurrent, named, showNext, reset() { directions = new Map() } }
}

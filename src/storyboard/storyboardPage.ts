import { sceneLimit } from '../ai/storyboard.ts'
import { pictureModel } from '../ai/pictureModels.ts'
import { paintThumb } from '../drawing/thumbs.ts'
import type { Stroke } from '../sand/sand.ts'
import { labelFilm, scenes as filmScenes, withHolds } from '../story/composition.ts'
import { blank, defaultSceneLength, insertScene, newId, newScene, placeNote, sceneLengths, tidy } from './board.ts'
import { boardCanvas } from './boardCanvas.ts'
import type { BoardEditor, FilmStage, OpenBoard } from './boardEditor.ts'
import { boardFilm } from './boardFilm.ts'
import { boardJob } from './boardJob.ts'
import { boardRecord } from './boardRecord.ts'
import { adoptDraft, readBoard, readFilm, saveBoard, saveFilm, type Card, type Cut, type Film } from './compositions.ts'
import { boardConversation } from './conversation.ts'
import { get, input, select, textarea } from './elements.ts'
import { compositionLibrary, homeStatus } from './library.ts'
import { poster } from './pictures.ts'
import { sceneInspector } from './sceneInspector.ts'
import { scenePictures } from './scenePictures.ts'
import { sceneSheet } from './sceneSheet.ts'
import './board.css'
import './sheet.css'

type Lightbox = {
  // Put a film on the table, as one undoable edit.
  draw: (film: Film) => void
  opening: () => void
  // Wait for edits to a cut that are being saved.
  settled: () => Promise<unknown>
  stage: FilmStage
}
const route = '#storyboard'

// The storyboard page: the library, and the board open on the canvas.
export function storyboard(lightbox: Lightbox) {
  const dialog = get<HTMLDialogElement>('storyboard')
  const title = input('board-title'), idea = textarea('board-idea')
  const method = select('board-method'), pace = select('board-pace'), artist = select('board-images')
  pace.value = String(defaultSceneLength)
  const open: OpenBoard = { board: blank(), chat: [], sand: {}, working: new Map() }
  // Only the newest of several boards being opened is shown.
  let loading = 0

  const editor = { open, render, say } as BoardEditor
  editor.film = boardFilm(editor, (film) => {
    leave()
    lightbox.draw(film)
  })
  editor.job = boardJob(editor)
  editor.record = boardRecord(editor)
  editor.conversation = boardConversation(editor)
  editor.canvas = boardCanvas(canvasHost())
  editor.pictures = scenePictures(editor)
  editor.inspector = sceneInspector(editor)
  editor.sheet = sceneSheet(lightbox.stage)
  const { canvas, record, conversation, pictures } = editor

  function say(text: string) {
    get('board-status').textContent = text
    get('board-progress').hidden = !text
  }
  function render() {
    const { board } = open
    if (!board.scenes.some(s => s.id === open.selected)) open.selected = undefined
    if (title.value !== board.title) title.value = board.title
    if (idea.value !== board.idea) idea.value = board.idea
    canvas.render()
    record.show()
    editor.film.showNext()
    editor.inspector.show()
    conversation.showAbout()
    if (!editor.sheet.shown) get('board-mode').hidden = !open.film
  }

  // What the canvas asks of the rest of the page.
  function canvasHost(): Parameters<typeof boardCanvas>[0] {
    return {
      board: () => open.board,
      edit: change => editor.record.edit(change),
      track: field => editor.record.track(field),
      typed: () => editor.record.changed(),
      select(next) {
        if (open.selected === next) return
        open.selected = next
        for (const card of document.querySelectorAll<HTMLElement>('#board-scenes .scene'))
          card.classList.toggle('selected', card.dataset.id === next)
        editor.inspector.show()
        editor.conversation.showAbout()
      },
      selected: () => open.selected,
      settings(scene, entrance) {
        open.selected = scene
        render()
        editor.inspector.open('scene')
        if (entrance) get('scene-entrance').focus()
      },
      create: scene => void editor.job.run(signal => editor.pictures.create(scene, signal)),
      upload(scene) {
        const picker = input('board-file')
        picker.onchange = () => {
          const file = picker.files?.[0]
          picker.value = ''
          if (file) void editor.pictures.replace(scene, file)
        }
        picker.click()
      },
      insert: index => addScene(index),
      note: at => addNote(at),
      working: scene => open.working.get(scene),
      sand: scene => open.sand[scene],
    }
  }

  function addScene(index = open.board.scenes.length) {
    if (open.board.scenes.length >= sceneLimit) return say('A film holds up to ' + sceneLimit + ' scenes.')
    const scene = newScene('Scene ' + (index + 1))
    open.selected = scene.id
    record.edit(() => insertScene(open.board, scene, index))
    canvas.reveal(scene.id)
    canvas.focusScene(scene.id)
  }
  function addNote(at = canvas.middle()) {
    const note = { id: newId(), text: '', by: 'you' as const, ...at }
    record.edit(() => open.board.notes.push(note))
    canvas.focusNote(note.id)
  }
  get('board-add').onclick = () => addScene()
  get('board-note').onclick = () => {
    const at = canvas.middle()
    const taken = open.board.scenes.some(s => Math.abs(s.left + 50 - at.left) < 250 && Math.abs(s.top + 134 - at.top) < 270)
    addNote(taken ? placeNote(open.board) : at)
    if (taken) canvas.fit()
  }
  get('board-tidy').onclick = () => {
    record.edit(() => tidy(open.board))
    canvas.fit()
  }
  record.track(title)
  title.oninput = () => { open.board.title = title.value; record.changed() }
  record.track(idea)
  idea.oninput = () => { open.board.idea = idea.value; record.changed() }

  // Keep dropped files on the board instead of opening them in Photo.
  for (const event of ['dragenter', 'dragover', 'dragleave', 'drop'] as const)
    dialog.addEventListener(event, e => {
      e.stopPropagation()
      e.preventDefault()
      if (event !== 'drop') return
      const dropped = Array.from(e.dataTransfer?.files ?? [])
      const target = canvas.sceneAt(e)
      if (open.id && target && dropped.length === 1) void pictures.replace(target, dropped[0])
      else if (open.id) void pictures.add(dropped)
      else if (dropped.length) begin(() => pictures.add(dropped))
    })

  // Opening and closing.
  function close() {
    editor.sheet.close()
    record.close()
    editor.job.cancel()
    conversation.cancel()
    editor.film.reset()
    open.id = open.film = open.selected = undefined
    open.sand = {}
    open.working.clear()
    canvas.clear()
    say('')
  }
  function page(view: 'home' | 'board' | 'cut') {
    const home = view === 'home', cut = view === 'cut'
    get('board-home').hidden = !home
    get('board-view').hidden = view !== 'board'
    for (const name of ['title', 'saved'] as const) get('board-' + name).hidden = home
    for (const name of ['history', 'images', 'next'] as const) get('board-' + name).hidden = view !== 'board'
    get('board-mode').hidden = home || !open.film
    get('mode-board').setAttribute('aria-pressed', String(!cut))
    get('mode-cut').setAttribute('aria-pressed', String(cut))
    get('cut-history').hidden = get('cut-open').hidden = !cut
    dialog.querySelector<HTMLElement>('.crumb')!.hidden = home
    get('board-home-link').toggleAttribute('aria-current', home)
    if (view !== 'board') get('board-open-film').hidden = get('board-cost').hidden = true
  }
  // The close event can arrive after the board is open again.
  let left = true
  function enter() {
    if (dialog.open) return
    left = false
    lightbox.opening()
    dialog.showModal()
  }
  async function openHome() {
    close()
    loading++
    page('home')
    enter()
    await record.flush()
    await library.show()
  }
  async function openBoard(key: string, cut = false) {
    close()
    const turn = ++loading
    enter()
    // Before loading, or it would undo a tab chosen meanwhile.
    editor.inspector.open('chat')
    await record.flush()
    await lightbox.settled()
    const [saved, drawn] = await Promise.all([readBoard(key), readFilm(key)]).catch(() => [])
    if (turn !== loading) return
    if (!saved) return go()
    open.id = key
    open.board = { title: saved.title, idea: saved.idea, scenes: saved.scenes, notes: saved.notes }
    open.chat = saved.chat
    method.value = saved.method === 'fidelity' ? 'orbit' : saved.method
    artist.value = pictureModel(saved.imageProvider)
    pace.value = String(sceneLengths.includes(saved.pace ?? 0) ? saved.pace : defaultSceneLength)
    open.film = drawn
    open.sand = { ...drawn?.sand }
    get('board-saved').textContent = 'Saved'
    page('board')
    render()
    conversation.show()
    canvas.fit()
    if (cut) await showCut()
  }
  // The drawn film can be cut here, on the same edits as in the Lightbox.
  async function showCut() {
    if (!open.film || editor.sheet.shown) return
    const turn = loading
    // A long film takes a few seconds to set up on the table.
    say('Opening the film…')
    await new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve)))
    const film = editor.film.named()
    if (turn !== loading || !film || editor.sheet.shown) return
    say('')
    page('cut')
    if (!editor.sheet.open(film)) {
      page('board')
      render()
      return say('Cutting a film needs WebGL 2.')
    }
    history.replaceState(null, '', route + '/' + open.id + '/cut')
  }
  function showBoard() {
    if (!open.id || !editor.sheet.shown) return
    editor.sheet.close()
    page('board')
    render()
    canvas.fit()
    history.replaceState(null, '', route + '/' + open.id)
  }
  get('mode-cut').onclick = () => void showCut()
  get('mode-board').onclick = showBoard
  get('cut-open').onclick = leave
  // A new board is saved from the start, so it is already in the library.
  async function start(name = 'Untitled film') {
    const key = crypto.randomUUID()
    await saveBoard(key, { ...blank(), title: name, method: method.value || 'classic', imageProvider: pictureModel(artist.value), chat: [] }, '')
    history.pushState(null, '', route + '/' + key)
    await openBoard(key)
  }
  const begin = (then?: () => unknown) => void start().then(then)
    .catch((error: Error) => homeStatus(error.message))
  const go = (key?: string) => { location.hash = route + (key ? '/' + key : '') }
  function leave() {
    close()
    loading++
    left = true
    dialog.close()
    if (location.hash.startsWith(route)) history.pushState(null, '', location.pathname + location.search)
    void library.showShelf()
  }
  // The address follows the page, so Back, Reload and bookmarks work.
  function follow() {
    if (!location.hash.startsWith(route)) {
      if (dialog.open) leave()
      return
    }
    const [key, view] = location.hash.slice(route.length + 1).split('/')
    if (key && key === open.id) return view === 'cut' ? void showCut() : showBoard()
    void (key ? openBoard(key, view === 'cut') : openHome())
  }
  window.addEventListener('hashchange', follow)
  window.addEventListener('popstate', follow)
  get('board-back').onclick = leave
  get('board-home-link').onclick = () => { if (open.id) go() }
  dialog.addEventListener('cancel', event => {
    // The file picker also sends cancel events through the dialog.
    if (event.target !== dialog) return
    event.preventDefault()
    if (open.selected) {
      open.selected = undefined
      render()
    } else leave()
  })
  dialog.addEventListener('keydown', event => {
    if (!open.id) return
    const field = event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement ||
      event.target instanceof HTMLInputElement && event.target.type !== 'checkbox'
    if (field) return
    if (editor.sheet.shown) {
      // Escape closes what is open in the sheet first, then the sheet.
      if (event.key === 'Escape') {
        if (!editor.sheet.back()) showBoard()
      } else if (!editor.sheet.press(event)) return
      event.preventDefault()
      return
    }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      get(event.shiftKey ? 'board-redo' : 'board-undo').click()
    } else if (!event.metaKey && !event.ctrlKey && !event.altKey) {
      if (event.key === '0') canvas.fit()
      if (event.key === '+' || event.key === '=') get('board-zoom-in').click()
      if (event.key === '-') get('board-zoom-out').click()
    }
  })
  // Chrome closes a dialog by itself when Escape comes twice in a row.
  dialog.addEventListener('close', () => { if (!left && !dialog.open) leave() })
  new ResizeObserver(() => canvas.zoom(canvas.scale())).observe(get('board-canvas'))

  async function draw(card: Card) {
    const saved = await readFilm(card.id).catch(() => undefined)
    if (!saved) {
      homeStatus('This film could not be opened. Draw it again from its board.')
      return
    }
    if (dialog.open) leave()
    lightbox.draw({ ...saved, strokes: labelFilm(saved.strokes, card.id, card.title) })
  }
  const library = compositionLibrary({
    openBoard: go, draw, begin, ask: conversation.ask,
    choosePictures: () => input('board-files').click(),
  })
  const strokes = get<HTMLDialogElement>('strokes-dialog')
  get('home-strokes').onclick = () => strokes.showModal()
  get('strokes-close').onclick = () => strokes.close()

  // Save a film made outside the board: stylised strokes, or scenes built
  // by hand on the lightbox.
  async function keep(marks: Stroke[], name: string, story?: Film['story'], image?: HTMLCanvasElement) {
    const key = crypto.randomUUID()
    let still = image
    if (!still) {
      still = document.createElement('canvas')
      still.width = 400
      still.height = 272
      paintThumb(still, marks, true)
    }
    const film = { strokes: labelFilm(marks, key, name), story }
    await saveFilm(key, film, { kind: 'film', title: name, scenes: filmScenes(marks).length || 1, poster: poster(still) })
    await library.showShelf()
    return film
  }
  void adoptDraft().catch(() => {}).then(() => {
    void library.showShelf()
    follow()
  })
  return {
    open: (key?: string) => go(key),
    // An edit to the cut is in the library. The open board follows its holds.
    cutSaved(id: string, { story, holds }: Cut) {
      const { film, board } = open
      if (id !== open.id || !film) return
      const before = film.holds
      open.film = { ...film, strokes: withHolds(film.strokes, holds), story, holds, timed: holds }
      if (!editor.film.isCurrent() || holds.length !== board.scenes.length) return
      const moved = board.scenes.filter((scene, i) => (scene.hold ?? before?.[i] ?? 3) !== holds[i])
      for (const scene of moved) scene.hold = holds[board.scenes.indexOf(scene)]
      if (moved.length) record.changed()
    },
    keep,
    async drawStrokes(marks: Stroke[], name: string, image?: HTMLCanvasElement) {
      const film = await keep(marks, name, undefined, image).catch(() => ({ strokes: marks }))
      strokes.close()
      if (dialog.open) leave()
      lightbox.draw(film)
    },
  }
}

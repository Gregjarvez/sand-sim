import { Copy, Pencil, Play, Trash2 } from 'lucide'
import { requestStudio, thumbnail } from './client.ts'
import { pictureModel, pictureModels } from './pictureModels.ts'
import { boardReply, sceneLimit } from './storyboard.ts'
import { chosenModel } from './models.ts'
import { fitFrame, planFilm, type Rehearsal } from './imageFilm.ts'
import { boardSheet, decode, importPicture, pictureName, poster } from './pictures.ts'
import {
  applyEdits, blank, copyBoard, defaultSceneLength, sceneLengths, describeBoard, filmKey, insertScene, moveScene, newId, newScene, placeNote, removeScene, savedDrawing, tidy,
  type Board, type Message, type Scene,
} from './board.ts'
import {
  adoptDraft, duplicateComposition, listCompositions, readBoard, readFilm, removeComposition, saveBoard, saveFilm,
  type Card, type Film,
} from './compositions.ts'
import { boardCanvas, iconButton } from './boardCanvas.ts'
import { labelFilm, scenes as filmScenes } from '../lightbox/composition.ts'
import { paintThumb } from '../lightbox/thumbs.ts'
import type { Stroke } from '../lightbox/sand.ts'
import './board.css'

type Lightbox = {
  // Put a film on the table, as one undoable edit.
  draw: (film: Film) => void
  opening: () => void
}
const ideas = {
  empty: [
    'A robin learns to fly. Quiet and warm, five scenes.',
    'A paper boat sails from a puddle to the open sea.',
    'A lighthouse keeper’s night, ending at sunrise.',
  ],
  scenes: ['Which scene is hardest to read without words?', 'Make the ending land harder.', 'Make the pictures flow into each other better.'],
  selected: ['Make this scene simpler and bolder.', 'Give me another idea for this scene.', 'Bridge this scene to the next one.'],
}
const route = '#storyboard'

export function storyboard(lightbox: Lightbox) {
  const get = <T extends HTMLElement = HTMLButtonElement>(id: string) => document.getElementById(id) as T
  const dialog = get<HTMLDialogElement>('storyboard')
  const title = get<HTMLInputElement>('board-title')
  const idea = get<HTMLTextAreaElement>('board-idea')
  const method = get<HTMLSelectElement>('board-method')
  const pace = get<HTMLSelectElement>('board-pace')
  pace.value = String(defaultSceneLength)
  const artist = get<HTMLSelectElement>('board-images')
  const message = get<HTMLTextAreaElement>('board-message')
  const status = get('board-status')

  let id: string | undefined
  let board: Board = blank()
  let chat: Message[] = []
  let film: Film | undefined
  let selected: string | undefined
  let undo: Board[] = [], redo: Board[] = []
  // The undo step that takes back the last AI reply.
  let reply: Board | undefined
  let revision = 0
  let loading = 0
  let timer = 0
  let saving: Promise<unknown> = Promise.resolve()
  // Pictures and drawing share one job. The chat runs beside it.
  let job: AbortController | undefined
  let asking: AbortController | undefined
  const working = new Map<string, string>()
  let sand: NonNullable<Film['sand']> = {}
  let directions: Rehearsal['directions'] = new Map()

  const canvas = boardCanvas({
    board: () => board,
    edit, track,
    typed: changed,
    select(next) {
      if (selected === next) return
      selected = next
      for (const card of document.querySelectorAll<HTMLElement>('#board-scenes .scene'))
        card.classList.toggle('selected', card.dataset.id === selected)
      showScene()
      showAbout()
    },
    selected: () => selected,
    settings(scene, entrance) {
      selected = scene
      render()
      showSide('scene')
      if (entrance) get('scene-entrance').focus()
    },
    create: scene => void run(signal => create(scene, signal)),
    upload(scene) {
      const input = get<HTMLInputElement>('board-file')
      input.onchange = () => {
        const file = input.files?.[0]
        input.value = ''
        if (file) void replacePicture(scene, file)
      }
      input.click()
    },
    insert: index => addScene(index),
    note: at => addNote(at),
    working: scene => working.get(scene),
    sand: scene => sand[scene],
  })

  // Saving. Each composition has its own record, written as you work.
  const doc = () => ({ ...board, method: method.value, imageProvider: artist.value, pace: Number(pace.value), chat })
  function cover() {
    if (film) return
    const first = board.scenes.find(s => s.image)
    return first ? poster(fitFrame(first)) : ''
  }
  function save() {
    clearTimeout(timer)
    timer = 0
    if (!id) return
    const [key, content, version] = [id, doc(), revision]
    saving = saving.catch(() => {}).then(() => saveBoard(key, content, cover())).then(() => {
      if (key === id && version === revision) get('board-saved').textContent = 'Saved'
    }).catch(() => {
      if (key !== id) return
      get('board-saved').textContent = 'Not saved · check that Sand Studio is running'
      // Try again by itself, unless a newer change already will.
      if (!timer) timer = window.setTimeout(save, 3000)
    })
  }
  function changed() {
    revision++
    get('board-saved').textContent = 'Saving…'
    clearTimeout(timer)
    timer = window.setTimeout(save, 400)
    next()
  }
  window.addEventListener('pagehide', () => { if (timer) save() })

  // Undo covers the board, not the conversation.
  function remember() {
    const before = copyBoard(board)
    undo.push(before)
    if (undo.length > 60) undo.shift()
    redo = []
    if (reply) {
      reply = undefined
      showChat()
    }
    return before
  }
  function edit(change: () => void) {
    remember()
    change()
    changed()
    render()
  }
  function track(field: HTMLInputElement | HTMLTextAreaElement) {
    const step = () => { remember(); history() }
    field.addEventListener('focus', () => field.addEventListener('beforeinput', step, { once: true }))
    field.addEventListener('blur', () => field.removeEventListener('beforeinput', step))
  }
  function travel(from: Board[], to: Board[]) {
    const step = from.pop()
    if (!step) return
    to.push(copyBoard(board))
    board = step
    reply = undefined
    changed()
    render()
    showChat()
  }
  function history() {
    get('board-undo').disabled = !undo.length
    get('board-redo').disabled = !redo.length
  }
  get('board-undo').onclick = () => travel(undo, redo)
  get('board-redo').onclick = () => travel(redo, undo)

  // One button holds the next step, so the way to a film is always clear.
  const missing = () => board.scenes.filter(s => !s.image)
  const current = () => !!film && film.key === filmKey(board, method.value, Number(pace.value))
  function next() {
    const button = get('board-next')
    const blanks = missing().length
    const ready = board.scenes.length >= 2 && !blanks
    const step = blanks ? 'create' : ready && current() ? 'open' : 'draw'
    button.dataset.step = step
    button.textContent = step === 'create' ? 'Create ' + (blanks === 1 ? '1 picture' : blanks + ' pictures')
      : step === 'open' ? 'Open film' : film ? 'Draw again in sand' : 'Draw in sand'
    button.title = step === 'create' ? 'Uses ' + pictureModels[pictureModel(artist.value)].name + ' on your paid fal.ai account'
      : step === 'open' ? 'Put this film on the table on the lightbox'
        : ready ? 'Draw and save the film. When configured, Jev checks rendered scenes and sends flags to the Director.' : 'Add at least two scenes with pictures'
    button.disabled = !!job || step === 'draw' && !ready
    artist.disabled = !!job
    const older = get('board-open-film')
    older.hidden = !film || step === 'open'
    older.disabled = !!job
    const source = get('board-saved-drawing')
    source.textContent = savedDrawing(film?.key)
    source.hidden = !source.textContent
    older.title = source.textContent || 'Open the previously saved film'
    get('board-add').disabled = get('board-import').disabled = board.scenes.length >= sceneLimit
    get('board-method-note').textContent = {
      classic: 'Draws each picture by its light and shade, on this computer.',
      local: 'Finds the subject and contours first, on this computer.',
      director: 'Your AI model plans every scene. It sees the brief, neighbouring pictures and the simulated tray.',
    }[method.value] ?? ''
    const count = Math.max(1, board.scenes.length)
    const minutes = Math.max(1, Math.round(((count + 0.5) * Number(pace.value) + 12 * count + 10) / 60))
    get('board-pace-note').textContent = 'About ' + minutes + ' min in all, drawn at the arm’s own speed. A longer scene gets more marks. The first scene takes a little more.'
  }
  get('board-next').onclick = () => {
    const step = get('board-next').dataset.step
    if (step === 'open') return openFilm()
    void run(step === 'create' ? createAll : drawFilm)
  }
  get('board-open-film').onclick = () => openFilm()

  function say(text: string) {
    status.textContent = text
    get('board-progress').hidden = !text
  }
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (job) return
    const controller = job = new AbortController()
    say('Working…')
    get('board-cancel').hidden = false
    next()
    try {
      await work(controller.signal)
    } catch (error) {
      if (job === controller) say(controller.signal.aborted ? 'Cancelled. Your board is unchanged.' : (error as Error).message)
    } finally {
      if (job === controller) {
        job = undefined
        working.clear()
        get('board-cancel').hidden = true
        render()
      }
    }
  }
  get('board-cancel').onclick = () => job?.abort()

  // Pictures. Each one continues from the picture before it.
  function setPicture(sceneId: string, image: HTMLImageElement, made?: string) {
    const scene = board.scenes.find(s => s.id === sceneId)
    if (!scene) return
    edit(() => {
      const target = board.scenes.find(s => s.id === sceneId)!
      Object.assign(target, { image, picture: pictureName(image), made, x: 50, y: 50, zoom: 100 })
    })
  }
  async function create(sceneId: string, signal: AbortSignal) {
    const index = board.scenes.findIndex(s => s.id === sceneId)
    const scene = board.scenes[index]
    if (!scene) return
    if (!scene.prompt.trim()) throw Error('Describe the picture for scene ' + (index + 1) + ' first.')
    const before = board.scenes[index - 1]
    if (before && !before.image) throw Error('Create the picture for scene ' + index + ' first. Each one continues from the last.')
    say('Making the picture for scene ' + (index + 1) + ' of ' + board.scenes.length + '…')
    working.set(sceneId, 'Making the picture…')
    render()
    try {
      const prompt = scene.prompt
      const result = await requestStudio({
        pictureModel: pictureModel(artist.value),
        intent: 'illustrate', question: prompt, provider: chosenModel().provider, history: [], scene: '{}',
        attachment: before ? 'photo' : 'none', image: before && thumbnail(fitFrame(before)),
      }, signal)
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(result.image)) throw Error('Invalid image response.')
      const image = await decode(result.image)
      signal.throwIfAborted()
      working.delete(sceneId)
      setPicture(sceneId, image, prompt)
      say('')
    } finally {
      working.delete(sceneId)
    }
  }
  async function createAll(signal: AbortSignal) {
    for (let scene = missing()[0]; scene; scene = missing()[0]) await create(scene.id, signal)
  }
  async function replacePicture(scene: string, file: File) {
    try {
      const image = await importPicture(file)
      setPicture(scene, image)
    } catch (error) {
      say((error as Error).message)
    }
  }
  async function importFiles(files: File[]) {
    const pictures = files.filter(f => f.type.startsWith('image/'))
    if (!pictures.length) return
    if (board.scenes.length + pictures.length > sceneLimit) return say('A film holds up to ' + sceneLimit + ' scenes.')
    const key = id
    try {
      const images = await Promise.all(pictures.map(importPicture))
      if (key !== id) return
      edit(() => images.forEach((image, i) => {
        const name = pictures[i].name.replace(/\.[^.]+$/, '').slice(0, 48)
        const scene = newScene(name || 'Scene ' + (board.scenes.length + 1))
        insertScene(board, { ...scene, image, picture: pictureName(image) })
      }))
      say('')
      canvas.fit()
    } catch (error) {
      say((error as Error).message)
    }
  }
  get('board-import').onclick = () => get('board-files').click()
  const files = get<HTMLInputElement>('board-files')
  files.onchange = () => {
    const chosen = Array.from(files.files ?? [])
    files.value = ''
    void importFiles(chosen)
  }
  // Keep dropped files on the board instead of opening them in Photo.
  for (const event of ['dragenter', 'dragover', 'dragleave', 'drop'] as const)
    dialog.addEventListener(event, e => {
      e.stopPropagation()
      e.preventDefault()
      if (event !== 'drop') return
      const dropped = Array.from(e.dataTransfer?.files ?? [])
      const target = canvas.sceneAt(e)
      if (id && target && dropped.length === 1) void replacePicture(target, dropped[0])
      else if (id) void importFiles(dropped)
      else if (dropped.length) begin(() => importFiles(dropped))
    })

  function addScene(index = board.scenes.length) {
    if (board.scenes.length >= sceneLimit) return say('A film holds up to ' + sceneLimit + ' scenes.')
    const scene = newScene('Scene ' + (index + 1))
    selected = scene.id
    edit(() => insertScene(board, scene, index))
    canvas.reveal(scene.id)
    canvas.focusScene(scene.id)
  }
  function addNote(at = canvas.middle()) {
    const note = { id: newId(), text: '', by: 'you' as const, ...at }
    edit(() => board.notes.push(note))
    canvas.focusNote(note.id)
  }
  get('board-add').onclick = () => addScene()
  get('board-note').onclick = () => {
    const at = canvas.middle()
    const taken = board.scenes.some(s => Math.abs(s.left + 50 - at.left) < 250 && Math.abs(s.top + 134 - at.top) < 270)
    addNote(taken ? placeNote(board) : at)
    if (taken) canvas.fit()
  }
  get('board-tidy').onclick = () => {
    edit(() => tidy(board))
    canvas.fit()
  }

  // The pictures go to the sand engine only when you ask. It draws a copy
  // of the board, so you can keep working while it plans.
  async function drawFilm(signal: AbortSignal) {
    const key = id!
    const snapshot = copyBoard(board)
    const version = revision
    const seconds = Number(pace.value)
    const label = filmKey(snapshot, method.value, seconds)
    const { scenes } = snapshot
    const drawn: NonNullable<Film['sand']> = {}
    let still: HTMLCanvasElement | undefined
    for (const scene of scenes) working.set(scene.id, 'Waiting…')
    const plan = await planFilm(snapshot.title, scenes, {
      method: method.value as Rehearsal['method'], brief: snapshot.idea, directions, length: seconds,
      progress(i, stage = 'Planning the sand') {
        working.set(scenes[i].id, stage + '…')
        say(stage + ' · Scene ' + (i + 1) + ' of ' + scenes.length + '…')
        render()
      },
      reveal(i, canvas, note) {
        still = canvas
        working.delete(scenes[i].id)
        sand[scenes[i].id] = drawn[scenes[i].id] = { image: poster(canvas), note }
        render()
      },
    }, signal).catch(error => {
      sand = { ...film?.sand }
      throw error
    })
    const result: Film = { ...plan, key: label, sand: drawn }
    if (key === id) {
      film = result
      sand = { ...drawn }
    }
    if (timer) save()
    await saving
    await saveFilm(key, result, { title: snapshot.title, scenes: scenes.length, poster: poster(still!) })
      .catch(() => { throw Error('The film is ready but could not be saved. Open it now, or check that Sand Studio is running and draw again.') })
    if (key !== id) return
    say('')
    // Keep the board open when you have carried on working on it.
    if (version === revision && !asking) openFilm()
    else say('Your film is drawn and saved. Open it when you are ready.')
  }
  function openFilm() {
    if (!film || !id) return
    const { holds } = film
    const parts = current() ? board.scenes.map((s, i) => ({ prompt: s.prompt, title: s.title || 'Scene ' + (i + 1), hold: s.hold ?? holds?.[i] ?? 3 })) : []
    const strokes = labelFilm(film.strokes, id, board.title, parts)
    leave()
    lightbox.draw({ ...film, strokes })
  }

  // The conversation.
  function showChat() {
    get('board-log').replaceChildren(...chat.flatMap((entry, i) => {
      const item = document.createElement('div')
      item.className = entry.role
      const text = document.createElement('p')
      text.textContent = entry.text
      item.append(text)
      if (entry.edits?.length) {
        const list = document.createElement('ul')
        list.append(...entry.edits.map(line => {
          const row = document.createElement('li')
          row.textContent = line
          return row
        }))
        item.append(list)
        if (reply && i === chat.length - 1) {
          const back = document.createElement('button')
          back.type = 'button'
          back.className = 'link'
          back.textContent = 'Undo these changes'
          back.onclick = () => travel(undo, redo)
          item.append(back)
        }
      }
      return [item]
    }))
    showIdeas()
    get('board-log').scrollTop = get('board-log').scrollHeight
  }
  function showIdeas() {
    const list = !board.scenes.length ? ideas.empty : selected ? ideas.selected : ideas.scenes
    // Prompts to get going. They step aside once the conversation is under way.
    get('board-ideas').hidden = !!asking || chat.filter(entry => entry.role === 'user').length > 1
    get('board-ideas').replaceChildren(...list.map(text => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'idea'
      button.textContent = text
      button.onclick = () => { message.value = text; message.focus() }
      return button
    }))
  }
  function showAbout() {
    const index = board.scenes.findIndex(s => s.id === selected)
    get('board-about').hidden = index < 0
    get('board-about').querySelector('span')!.textContent = 'About scene ' + (index + 1)
    showIdeas()
  }
  get('board-about').querySelector('button')!.onclick = () => {
    selected = undefined
    render()
    message.focus()
  }
  async function ask(text: string) {
    if (asking || !text) return
    const key = id
    const controller = asking = new AbortController()
    const state = get('board-chat-state')
    const history = chat.slice(-10).map(({ role, text, edits }) => ({
      role, text: (text + (edits?.length ? '\nEdits made: ' + edits.join('; ') : '')).slice(0, 3000),
    }))
    chat.push({ role: 'user', text })
    showChat()
    message.value = ''
    get('board-send').textContent = 'Cancel'
    state.textContent = 'Studio AI is thinking…'
    next()
    try {
      const look = get<HTMLInputElement>('board-look').checked && board.scenes.some(s => s.image)
      const answer = boardReply.safeParse(await requestStudio({
        intent: 'board', question: text, history, ...chosenModel(),
        scene: describeBoard(board, selected, !film ? 'none' : current() ? 'drawn' : 'drawn from an earlier board'),
        attachment: look ? 'photo' : 'none', image: look ? thumbnail(boardSheet(board.scenes)) : undefined,
      }, controller.signal))
      controller.signal.throwIfAborted()
      if (key !== id) return
      if (!answer.success) throw Error('Studio AI sent an unreadable reply. Try again.')
      const empty = !board.scenes.length
      const { board: edited, touched, lines } = applyEdits(board, answer.data.edits)
      chat.push({ role: 'assistant', text: answer.data.message.trim() || 'Done.', edits: lines })
      if (answer.data.edits.length) {
        const before = remember()
        board = edited
        if (!edited.scenes.some(s => s.id === selected)) selected = undefined
        reply = before
        render()
        // Show new work, but leave the view alone for small edits.
        if (empty || edited.scenes.length > before.scenes.length || edited.notes.length > before.notes.length) canvas.fit()
        else if (touched.size === 1) canvas.reveal([...touched][0])
        canvas.flash(touched)
      }
      changed()
      state.textContent = ''
    } catch (error) {
      if (key !== id) return
      // Give the words back so nothing has to be typed again.
      chat = chat.filter((entry, i) => !(i === chat.length - 1 && entry.role === 'user'))
      if (!message.value) message.value = text
      state.textContent = controller.signal.aborted ? 'Cancelled.' : (error as Error).message
    } finally {
      if (asking === controller) {
        asking = undefined
        get('board-send').textContent = 'Send'
        showChat()
        next()
      }
    }
  }
  get<HTMLFormElement>('board-form').onsubmit = event => {
    event.preventDefault()
    if (asking) asking.abort()
    else void ask(message.value.trim())
  }
  message.onkeydown = event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
    event.preventDefault()
    if (!asking) void ask(message.value.trim())
  }

  // The side panel.
  type Side = 'chat' | 'scene' | 'film'
  function showSide(side: Side) {
    for (const name of ['chat', 'scene', 'film'] as const) {
      get('board-' + name).hidden = name !== side
      const tab = get('board-tab-' + name)
      tab.setAttribute('aria-selected', String(name === side))
      tab.tabIndex = name === side ? 0 : -1
    }
    if (side === 'scene') showScene()
  }
  for (const name of ['chat', 'scene', 'film'] as const) {
    const tab = get('board-tab-' + name)
    tab.onclick = () => showSide(name)
    tab.onkeydown = event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      const order: Side[] = ['chat', 'scene', 'film']
      const to = order[(order.indexOf(name) + (event.key === 'ArrowRight' ? 1 : 2)) % 3]
      showSide(to)
      get('board-tab-' + to).focus()
    }
  }
  const active = () => board.scenes.find(s => s.id === selected)
  const slider = (name: string) => get<HTMLInputElement>('scene-' + name)
  const fill = (range: HTMLInputElement) => {
    range.style.setProperty('--v', 100 * (range.valueAsNumber - +range.min) / (+range.max - +range.min) + '%')
    range.parentElement!.querySelector('output')!.textContent = range.value + '%'
  }
  function showScene() {
    if (get('board-scene').hidden) return
    const scene = active()
    get('scene-none').hidden = !!scene
    get('scene-fields').hidden = !scene
    if (!scene) return
    const i = board.scenes.indexOf(scene)
    const before = board.scenes[i - 1]
    const review = get('scene-rehearsal')
    review.textContent = sand[scene.id]?.note ?? ''
    review.hidden = !review.textContent || working.has(scene.id)
    get('scene-heading').textContent = 'Scene ' + (i + 1) + ' of ' + board.scenes.length
    get('scene-earlier').disabled = !i
    get('scene-later').disabled = i === board.scenes.length - 1
    get('scene-entrance-field').hidden = !i
    const way = scene.entrance ?? 'auto'
    get<HTMLSelectElement>('scene-entrance').value = way
    get('scene-entrance-note').textContent = !i ? 'The film opens on bare glass.' : {
      auto: 'Auto rehearses how to move the sand, keeping shared shapes in place as the next picture appears.',
      carry: 'The last picture is reshaped into this one.',
      isolate: 'Everything is cleared except one part of the last picture.',
      clear: 'The tray is swept empty first, like a new chapter.',
    }[way]
    get<HTMLSelectElement>('scene-hold').value = scene.hold?.toString() ?? ''
    get('scene-subject').hidden = !i || way !== 'isolate' || !before?.image
    if (!get('scene-subject').hidden) {
      const { x, y, radius } = scene.subject ?? { x: 50, y: 50, radius: 15 }
      const ctx = get('scene-subject').querySelector('canvas')!.getContext('2d')!
      ctx.drawImage(fitFrame(before, 600, 408), 0, 0)
      ctx.beginPath()
      ctx.rect(0, 0, 600, 408)
      ctx.arc(6 * x, 4.08 * y, 6 * radius, 0, 2 * Math.PI)
      ctx.fillStyle = '#0009'
      ctx.fill('evenodd')
      slider('radius').valueAsNumber = radius
      fill(slider('radius'))
    }
    get('scene-crop').hidden = get('scene-save').hidden = !scene.image
    if (scene.image) {
      const ctx = get('scene-crop').querySelector('canvas')!.getContext('2d')!
      ctx.globalAlpha = 1
      ctx.drawImage(fitFrame(scene, 600, 408), 0, 0)
      get('scene-ghost-field').hidden = !before?.image
      if (before?.image && slider('ghost').checked) {
        ctx.globalAlpha = 0.45
        ctx.drawImage(fitFrame(before, 600, 408), 0, 0)
      }
      for (const key of ['zoom', 'x', 'y'] as const) {
        slider(key).valueAsNumber = scene[key]
        fill(slider(key))
      }
      slider('x').disabled = slider('y').disabled = scene.zoom === 100
    }
    const note = get<HTMLTextAreaElement>('scene-direction')
    if (note.value !== (scene.direction ?? '')) note.value = scene.direction ?? ''
  }
  const change = (apply: (scene: Scene) => void) => edit(() => { const scene = active(); if (scene) apply(scene) })
  get<HTMLSelectElement>('scene-entrance').onchange = event =>
    change(s => { const way = (event.target as HTMLSelectElement).value as NonNullable<Scene['entrance']>; s.entrance = way === 'auto' ? undefined : way })
  get<HTMLSelectElement>('scene-hold').onchange = event =>
    change(s => { s.hold = Number((event.target as HTMLSelectElement).value) || undefined })
  get('scene-subject').querySelector('canvas')!.onclick = event => change(s => {
    s.subject = {
      x: Math.round(100 * event.offsetX / (event.target as HTMLElement).clientWidth),
      y: Math.round(100 * event.offsetY / (event.target as HTMLElement).clientHeight),
      radius: s.subject?.radius ?? 15,
    }
  })
  slider('ghost').onchange = showScene
  get('scene-crop').ontoggle = showScene
  // One undo step per drag of a slider, saved as it moves.
  for (const key of ['zoom', 'x', 'y', 'radius'] as const) {
    let held = false
    slider(key).oninput = () => {
      const scene = active()
      if (!scene) return
      if (!held) remember()
      held = true
      const value = slider(key).valueAsNumber
      if (key === 'radius') scene.subject = { x: 50, y: 50, ...scene.subject, radius: value }
      else scene[key] = value
      changed()
      render()
    }
    slider(key).onchange = () => { held = false }
  }
  track(get<HTMLTextAreaElement>('scene-direction'))
  get<HTMLTextAreaElement>('scene-direction').oninput = event => {
    const scene = active()
    if (!scene) return
    scene.direction = (event.target as HTMLTextAreaElement).value || undefined
    changed()
  }
  for (const [name, step] of [['earlier', -1], ['later', 1]] as const)
    get('scene-' + name).onclick = () => {
      const i = board.scenes.findIndex(s => s.id === selected)
      edit(() => moveScene(board, selected!, i + step))
      canvas.reveal(selected!)
    }
  get('scene-copy').onclick = () => {
    const scene = active()
    if (!scene || board.scenes.length >= sceneLimit) return
    const copy = { ...scene, id: newId() }
    edit(() => insertScene(board, copy, board.scenes.indexOf(scene) + 1))
    selected = copy.id
    render()
    canvas.reveal(copy.id)
  }
  get('scene-remove').onclick = () => edit(() => removeScene(board, selected!))
  get('scene-save').onclick = () => {
    const scene = active()
    if (!scene?.image) return
    const link = document.createElement('a')
    link.download = (board.scenes.indexOf(scene) + 1) + '-' + (scene.title || 'scene') + '.' + scene.picture!.split('.')[1]
    link.href = scene.image.src
    link.click()
  }
  track(title)
  title.oninput = () => { board.title = title.value; changed() }
  track(idea)
  idea.oninput = () => { board.idea = idea.value; changed() }
  method.onchange = artist.onchange = pace.onchange = changed

  function render() {
    if (!board.scenes.some(s => s.id === selected)) selected = undefined
    if (title.value !== board.title) title.value = board.title
    if (idea.value !== board.idea) idea.value = board.idea
    canvas.render()
    history()
    next()
    showScene()
    showAbout()
  }

  // Opening, closing and the library.
  function reset() {
    // A board nobody used leaves no empty tile behind.
    if (id && !film && !board.scenes.length && !board.notes.length && !chat.length && !board.idea.trim() && !undo.length) {
      const unused = id
      clearTimeout(timer)
      timer = 0
      saving = saving.catch(() => {}).then(() => removeComposition(unused))
    } else if (timer) save()
    job?.abort()
    asking?.abort()
    job = asking = undefined
    id = film = selected = reply = undefined
    undo = []
    redo = []
    sand = {}
    directions = new Map()
    working.clear()
    canvas.clear()
    say('')
    get('board-cancel').hidden = true
    get('board-send').textContent = 'Send'
    get('board-chat-state').textContent = ''
    message.value = ''
  }
  function page(view: 'home' | 'board') {
    const home = view === 'home'
    get('board-home').hidden = !home
    get('board-view').hidden = home
    for (const name of ['title', 'saved', 'history', 'images', 'next'] as const) get('board-' + name).hidden = home
    dialog.querySelector<HTMLElement>('.crumb')!.hidden = home
    get('board-home-link').toggleAttribute('aria-current', home)
    if (home) get('board-open-film').hidden = true
  }
  function enter() {
    if (dialog.open) return
    lightbox.opening()
    dialog.showModal()
  }
  async function openHome() {
    reset()
    loading++
    page('home')
    enter()
    await saving
    await showLibrary()
  }
  async function openBoard(key: string) {
    reset()
    const turn = ++loading
    enter()
    await saving
    const [saved, drawn] = await Promise.all([readBoard(key), readFilm(key)]).catch(() => [])
    if (turn !== loading) return
    if (!saved) return go()
    id = key
    board = { title: saved.title, idea: saved.idea, scenes: saved.scenes, notes: saved.notes }
    chat = saved.chat
    method.value = saved.method
    artist.value = pictureModel(saved.imageProvider)
    pace.value = String(sceneLengths.includes(saved.pace ?? 0) ? saved.pace : defaultSceneLength)
    film = drawn
    sand = { ...drawn?.sand }
    get('board-saved').textContent = 'Saved'
    page('board')
    showSide('chat')
    render()
    showChat()
    canvas.fit()
  }
  // A new board is saved from the start, so it is already in the library.
  async function start(name = 'Untitled film') {
    const key = crypto.randomUUID()
    await saveBoard(key, { ...blank(), title: name, method: method.value || 'classic', imageProvider: pictureModel(artist.value), chat: [] }, '')
    window.history.pushState(null, '', route + '/' + key)
    await openBoard(key)
  }
  const begin = (then?: () => unknown) => void start().then(then)
    .catch((error: Error) => { get('home-status').textContent = error.message })
  const go = (key?: string) => { location.hash = route + (key ? '/' + key : '') }
  function leave() {
    reset()
    loading++
    dialog.close()
    if (location.hash.startsWith(route)) window.history.pushState(null, '', location.pathname + location.search)
    void shelf()
  }
  // The address follows the page, so Back, Reload and bookmarks work.
  function follow() {
    if (!location.hash.startsWith(route)) {
      if (dialog.open) leave()
      return
    }
    const key = location.hash.slice(route.length + 1)
    if (key && key === id) return
    void (key ? openBoard(key) : openHome())
  }
  window.addEventListener('hashchange', follow)
  window.addEventListener('popstate', follow)
  get('board-back').onclick = leave
  get('board-home-link').onclick = () => { if (id) go() }
  dialog.addEventListener('cancel', event => {
    // The file picker also sends cancel events through the dialog.
    if (event.target !== dialog) return
    event.preventDefault()
    if (selected) {
      selected = undefined
      render()
    } else leave()
  })
  dialog.addEventListener('keydown', event => {
    if (!id) return
    const field = event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement ||
      event.target instanceof HTMLInputElement && event.target.type !== 'checkbox'
    if (field) return
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      get(event.shiftKey ? 'board-redo' : 'board-undo').click()
    } else if (!event.metaKey && !event.ctrlKey && !event.altKey) {
      if (event.key === '0') canvas.fit()
      if (event.key === '+' || event.key === '=') get('board-zoom-in').click()
      if (event.key === '-') get('board-zoom-out').click()
    }
  })
  new ResizeObserver(() => canvas.zoom(canvas.scale())).observe(get('board-canvas'))

  const age = (time: number) => {
    const minutes = Math.round((Date.now() - time) / 60000)
    return minutes < 1 ? 'just now' : minutes < 60 ? minutes + ' min ago' : minutes < 1440 ? Math.round(minutes / 60) + ' h ago'
      : new Date(time).toLocaleDateString('en', { month: 'short', day: 'numeric' })
  }
  function tile(card: Card, inLibrary: boolean) {
    const item = document.createElement('article')
    item.className = 'composition'
    item.dataset.id = card.id
    const open = document.createElement('button')
    open.className = 'open'
    const picture = document.createElement('span')
    picture.className = 'poster'
    if (card.poster) {
      const image = new Image()
      image.src = card.poster
      image.alt = ''
      picture.append(image)
    } else picture.textContent = card.scenes ? 'No pictures yet' : 'Empty board'
    if (card.drawn && inLibrary) {
      const badge = document.createElement('em')
      badge.textContent = 'Drawn'
      picture.append(badge)
    }
    const name = document.createElement('strong')
    name.textContent = card.title || 'Untitled film'
    const detail = document.createElement('small')
    detail.textContent = card.scenes + (card.scenes === 1 ? ' scene · ' : ' scenes · ') + age(card.updated)
    open.append(picture, name, detail)
    // On the lightbox a tile puts its film on the table. In the library it
    // opens the board to work on.
    const onBoard = inLibrary && card.kind === 'board'
    open.onclick = () => onBoard ? go(card.id) : void draw(card)
    open.title = onBoard ? 'Open the board' : 'Draw this film on the table'
    item.append(open)
    if (!inLibrary) return item
    const tools = document.createElement('div')
    tools.className = 'tools'
    if (card.drawn) {
      const button = iconButton(Play, 'Draw “' + card.title + '” on the lightbox', 'bordered', 'Draw')
      button.onclick = () => void draw(card)
      tools.append(button)
    } else if (card.kind === 'board') {
      const button = iconButton(Pencil, 'Open the board', 'bordered', 'Edit')
      button.onclick = () => go(card.id)
      tools.append(button)
    }
    const copy = iconButton(Copy, 'Duplicate “' + card.title + '”')
    copy.onclick = () => void act(() => duplicateComposition(card))
    const remove = iconButton(Trash2, 'Delete “' + card.title + '”')
    remove.onclick = () => {
      if (confirm('Delete “' + card.title + '” with its pictures and film? The drawing on your table stays.'))
        void act(() => removeComposition(card.id))
    }
    tools.append(copy, remove)
    item.append(tools)
    return item
  }
  async function act(work: () => Promise<unknown>) {
    try {
      await work()
    } catch (error) {
      get('home-status').textContent = (error as Error).message
      return
    }
    await showLibrary()
  }
  async function draw(card: Card) {
    const saved = await readFilm(card.id).catch(() => undefined)
    if (!saved) {
      get('home-status').textContent = 'This film could not be read.'
      return
    }
    if (dialog.open) leave()
    lightbox.draw({ ...saved, strokes: labelFilm(saved.strokes, card.id, card.title) })
  }
  async function showLibrary() {
    try {
      const list = await listCompositions()
      get('home-list').replaceChildren(...list.map(card => tile(card, true)))
      get('home-empty').hidden = !!list.length
      get('home-status').textContent = list.length ? String(list.length) : ''
    } catch (error) {
      get('home-status').textContent = (error as Error).message
    }
  }
  // Finished films, ready to draw from the Draw tab.
  async function shelf() {
    const list = (await listCompositions().catch(() => [])).filter(card => card.drawn)
    get('film-shelf').replaceChildren(...list.slice(0, 6).map(card => tile(card, false)))
    get('film-shelf').hidden = !list.length
    get('shelf-empty').hidden = !!list.length
    get('shelf-all').textContent = list.length > 6 ? 'All ' + list.length : 'Open'
  }
  get<HTMLFormElement>('home-form').onsubmit = event => {
    event.preventDefault()
    const text = get<HTMLTextAreaElement>('home-idea').value.trim()
    if (!text) return get('home-idea').focus()
    begin(() => {
      get<HTMLTextAreaElement>('home-idea').value = ''
      return ask(text)
    })
  }
  get('home-idea').onkeydown = event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
    event.preventDefault()
    get<HTMLFormElement>('home-form').requestSubmit()
  }
  get('home-blank').onclick = () => begin()
  get('home-pictures').onclick = () => begin(() => files.click())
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
    await shelf()
    return film
  }
  void adoptDraft().catch(() => {}).then(() => {
    void shelf()
    follow()
  })
  return {
    open: (key?: string) => go(key),
    keep,
    async drawStrokes(marks: Stroke[], name: string, image?: HTMLCanvasElement) {
      const film = await keep(marks, name, undefined, image).catch(() => ({ strokes: marks }))
      strokes.close()
      if (dialog.open) leave()
      lightbox.draw(film)
    },
  }
}

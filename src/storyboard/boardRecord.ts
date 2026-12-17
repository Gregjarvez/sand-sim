import { copyBoard, type Board } from './board.ts'
import type { BoardEditor, BoardRecord } from './boardEditor.ts'
import { removeComposition, saveBoard } from './compositions.ts'
import { get, select } from './elements.ts'
import { fitFrame } from './imageFilm.ts'
import { poster } from './pictures.ts'

// Each composition has its own record, written as you work. Undo covers the
// board, not the conversation.
export function boardRecord(editor: Pick<BoardEditor, 'open' | 'film' | 'conversation' | 'render'>): BoardRecord {
  const { open } = editor
  let undo: Board[] = [], redo: Board[] = []
  // The undo step that takes back the last AI reply.
  let reply: Board | undefined
  let revision = 0
  let timer = 0
  let saving: Promise<unknown> = Promise.resolve()

  function cover() {
    if (open.film) return
    const first = open.board.scenes.find(s => s.image)
    return first ? poster(fitFrame(first)) : ''
  }
  function save() {
    clearTimeout(timer)
    timer = 0
    const { id } = open
    if (!id) return
    const content = {
      ...open.board, method: select('board-method').value, imageProvider: select('board-images').value,
      pace: Number(select('board-pace').value), chat: open.chat,
    }
    const version = revision
    saving = saving.catch(() => {}).then(() => saveBoard(id, content, cover())).then(() => {
      if (id === open.id && version === revision) get('board-saved').textContent = 'Saved'
    }).catch(() => {
      if (id !== open.id) return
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
    editor.film.showNext()
  }
  function remember() {
    const before = copyBoard(open.board)
    undo.push(before)
    if (undo.length > 60) undo.shift()
    redo = []
    if (reply) {
      reply = undefined
      editor.conversation.show()
    }
    return before
  }
  function travel(from: Board[], to: Board[]) {
    const step = from.pop()
    if (!step) return
    to.push(copyBoard(open.board))
    open.board = step
    reply = undefined
    changed()
    editor.render()
    editor.conversation.show()
  }
  function show() {
    get('board-undo').disabled = !undo.length
    get('board-redo').disabled = !redo.length
  }
  get('board-undo').onclick = () => travel(undo, redo)
  get('board-redo').onclick = () => travel(redo, undo)
  window.addEventListener('pagehide', () => { if (timer) save() })

  return {
    get revision() { return revision },
    get replied() { return !!reply },
    remember,
    edit(change) {
      remember()
      change()
      changed()
      editor.render()
    },
    track(field) {
      const step = () => { remember(); show() }
      field.addEventListener('focus', () => field.addEventListener('beforeinput', step, { once: true }))
      field.addEventListener('blur', () => field.removeEventListener('beforeinput', step))
    },
    changed,
    undo: () => travel(undo, redo),
    keepReply(before) { reply = before },
    flush() {
      if (timer) save()
      return saving
    },
    close() {
      const { id, board, film, chat } = open
      // A board nobody used leaves no empty tile behind.
      if (id && !film && !board.scenes.length && !board.notes.length && !chat.length && !board.idea.trim() && !undo.length) {
        clearTimeout(timer)
        timer = 0
        saving = saving.catch(() => {}).then(() => removeComposition(id))
      } else if (timer) save()
      undo = []
      redo = []
      reply = undefined
    },
    show,
  }
}

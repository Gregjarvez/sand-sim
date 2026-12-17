import { SendHorizontal, Square, Undo2 } from 'lucide'
import { requestStudio, thumbnail } from '../ai/client.ts'
import { chosenModel, modelPair, onProvider } from '../ui/modelMenus.ts'
import { boardReply } from '../ai/storyboard.ts'
import { relabel } from '../ui/icons.ts'
import { applyEdits, describeBoard } from './board.ts'
import type { BoardEditor, Conversation } from './boardEditor.ts'
import { get, input, textarea } from './elements.ts'
import { boardSheet } from './pictures.ts'

export const chatPanel = `
      <section id="board-chat" role="tabpanel" aria-labelledby="board-tab-chat">
        <div id="board-log" role="log" aria-label="Conversation about this board"></div>
        <div id="board-ideas"></div>
        <p id="board-chat-state" role="status"></p>
        <form id="board-form">
          <div id="board-about" hidden><span></span><button type="button" aria-label="Talk about the whole board" title="Talk about the whole board"><i data-lucide="x"></i></button></div>
          <textarea id="board-message" rows="3" maxlength="2000" aria-label="Message Studio AI" placeholder="What should change?"></textarea>
          <div class="row"><label class="check switch" title="Attach one small sheet of the board’s images to each message"><input type="checkbox" id="board-look" checked><span>Include images</span></label>
          <div class="spacer"></div><button class="primary" id="board-send"></button></div>
        </form>
        ${modelPair}
        <p class="note fine" id="board-sends"></p>
      </section>`

const ideas = {
  empty: [
    'A robin learns to fly. Quiet and warm, five scenes.',
    'A paper boat sails from a puddle to the open sea.',
    'A lighthouse keeper’s night, ending at sunrise.',
  ],
  scenes: ['Which scene is hardest to read without words?', 'Make the ending land harder.', 'Make the scenes flow into each other better.'],
  selected: ['Make this scene simpler and bolder.', 'Give me another idea for this scene.', 'Bridge this scene to the next one.'],
}

// Talking to Studio AI, which edits the board in one undoable step.
export function boardConversation(
  editor: Pick<BoardEditor, 'open' | 'record' | 'canvas' | 'film' | 'render'>,
): Conversation {
  const { open } = editor
  const message = textarea('board-message')
  const log = get('board-log')
  let asking: AbortController | undefined
  relabel(get('board-send'), SendHorizontal, 'Send')
  onProvider(name => {
    get('board-sends').textContent = 'Sends the board’s text, notes and recent messages to ' + name + ', and its images when included.'
  })

  function show() {
    log.replaceChildren(...open.chat.map((entry, i) => {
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
        if (editor.record.replied && i === open.chat.length - 1) {
          const back = document.createElement('button')
          back.type = 'button'
          back.className = 'link'
          relabel(back, Undo2, 'Undo these changes')
          back.onclick = () => editor.record.undo()
          item.append(back)
        }
      }
      return item
    }))
    showIdeas()
    log.scrollTop = log.scrollHeight
  }
  function showIdeas() {
    const list = !open.board.scenes.length ? ideas.empty : open.selected ? ideas.selected : ideas.scenes
    // Prompts to get going. They step aside once the conversation is under way.
    get('board-ideas').hidden = !!asking || open.chat.filter(entry => entry.role === 'user').length > 1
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
    const index = open.board.scenes.findIndex(s => s.id === open.selected)
    get('board-about').hidden = index < 0
    get('board-about').querySelector('span')!.textContent = 'Scene ' + (index + 1)
    showIdeas()
  }

  async function ask(text: string) {
    if (asking || !text) return
    const { canvas, record, film } = editor
    const key = open.id
    const controller = asking = new AbortController()
    const state = get('board-chat-state')
    const history = open.chat.slice(-10).map(({ role, text, edits }) => ({
      role, text: (text + (edits?.length ? '\nEdits made: ' + edits.join('; ') : '')).slice(0, 3000),
    }))
    open.chat.push({ role: 'user', text })
    show()
    message.value = ''
    relabel(get('board-send'), Square, 'Stop')
    state.textContent = 'Thinking…'
    film.showNext()
    try {
      const { board, selected } = open
      const look = input('board-look').checked && board.scenes.some(s => s.image)
      const answer = boardReply.safeParse(await requestStudio({
        intent: 'board', question: text, history, ...chosenModel(),
        scene: describeBoard(board, selected, !open.film ? 'none' : film.isCurrent() ? 'drawn' : 'drawn from an earlier board'),
        attachment: look ? 'photo' : 'none', image: look ? thumbnail(boardSheet(board.scenes)) : undefined,
      }, controller.signal))
      controller.signal.throwIfAborted()
      if (key !== open.id) return
      if (!answer.success) throw Error('That reply could not be read. Try again.')
      const empty = !open.board.scenes.length
      const { board: edited, touched, lines } = applyEdits(open.board, answer.data.edits)
      open.chat.push({ role: 'assistant', text: answer.data.message.trim() || 'Done.', edits: lines })
      if (answer.data.edits.length) {
        const before = record.remember()
        open.board = edited
        if (!edited.scenes.some(s => s.id === open.selected)) open.selected = undefined
        record.keepReply(before)
        editor.render()
        // Show new work, but leave the view alone for small edits.
        if (empty || edited.scenes.length > before.scenes.length || edited.notes.length > before.notes.length) canvas.fit()
        else if (touched.size === 1) canvas.reveal([...touched][0])
        canvas.flash(touched)
      }
      record.changed()
      state.textContent = ''
    } catch (error) {
      if (key !== open.id) return
      // Give the words back so nothing has to be typed again.
      open.chat = open.chat.filter((entry, i) => !(i === open.chat.length - 1 && entry.role === 'user'))
      if (!message.value) message.value = text
      state.textContent = controller.signal.aborted ? 'Cancelled' : (error as Error).message
    } finally {
      if (asking === controller) {
        asking = undefined
        relabel(get('board-send'), SendHorizontal, 'Send')
        show()
        film.showNext()
      }
    }
  }

  get('board-about').querySelector('button')!.onclick = () => {
    open.selected = undefined
    editor.render()
    message.focus()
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

  return {
    get busy() { return !!asking },
    ask,
    show,
    showAbout,
    cancel() {
      asking?.abort()
      asking = undefined
      relabel(get('board-send'), SendHorizontal, 'Send')
      get('board-chat-state').textContent = ''
      message.value = ''
    },
  }
}

import { Copy, Pencil, Play, Trash2 } from 'lucide'
import { iconButton } from './boardCanvas.ts'
import { duplicateComposition, listCompositions, removeComposition, type Card } from './compositions.ts'
import { get, textarea } from './elements.ts'

export const libraryPanel = `
  <section id="board-home" aria-label="Compositions">
    <form id="home-form">
      <h2>What film shall we make?</h2>
      <p>Tell us the story. Studio AI plans the scenes and how each picture transforms into the next.</p>
      <textarea id="home-idea" rows="3" maxlength="2000" aria-label="Film idea" placeholder="A child grows up waiting for the same robin to return each spring."></textarea>
      <div class="home-ways">
        <button type="button" id="home-blank" class="bordered">Blank board</button>
        <button type="button" id="home-pictures" class="bordered">Start from pictures</button>
        <button type="button" id="home-strokes" class="bordered" title="The AI plans hand-drawn strokes around one changing shape, without pictures">Stylised strokes</button>
        <div class="spacer"></div>
        <button class="primary" id="home-start">Plan with AI</button>
      </div>
    </form>
    <div class="home-head"><h3>Your compositions</h3><span id="home-status" role="status"></span></div>
    <div id="home-list"></div>
    <p id="home-empty" class="note">Nothing here yet. Every board and finished film is saved here as you work.</p>
  </section>`

type Actions = {
  openBoard(id: string): void
  // Draw a finished film on the table.
  draw(card: Card): Promise<void>
  // Start a board, then carry on with it.
  begin(then?: () => unknown): void
  ask(idea: string): Promise<void>
  choosePictures(): void
}

export const homeStatus = (text: string) => { get('home-status').textContent = text }

function age(time: number) {
  const minutes = Math.round((Date.now() - time) / 60000)
  return minutes < 1 ? 'just now' : minutes < 60 ? minutes + ' min ago' : minutes < 1440 ? Math.round(minutes / 60) + ' h ago'
    : new Date(time).toLocaleDateString('en', { month: 'short', day: 'numeric' })
}

// Every composition, on the storyboard's first page and as a shelf of
// finished films in the Draw tab.
export function compositionLibrary(actions: Actions) {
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
    open.onclick = () => onBoard ? actions.openBoard(card.id) : void actions.draw(card)
    open.title = onBoard ? 'Open the board' : 'Draw this film on the table'
    item.append(open)
    if (inLibrary) item.append(tools(card))
    return item
  }
  function tools(card: Card) {
    const row = document.createElement('div')
    row.className = 'tools'
    if (card.drawn) {
      const button = iconButton(Play, 'Draw “' + card.title + '” on the lightbox', 'bordered', 'Draw')
      button.onclick = () => void actions.draw(card)
      row.append(button)
    } else if (card.kind === 'board') {
      const button = iconButton(Pencil, 'Open the board', 'bordered', 'Edit')
      button.onclick = () => actions.openBoard(card.id)
      row.append(button)
    }
    const copy = iconButton(Copy, 'Duplicate “' + card.title + '”')
    copy.onclick = () => void act(() => duplicateComposition(card))
    const remove = iconButton(Trash2, 'Delete “' + card.title + '”')
    remove.onclick = () => {
      if (confirm('Delete “' + card.title + '” with its pictures and film? The drawing on your table stays.'))
        void act(() => removeComposition(card.id))
    }
    row.append(copy, remove)
    return row
  }
  async function act(work: () => Promise<unknown>) {
    try {
      await work()
    } catch (error) {
      homeStatus((error as Error).message)
      return
    }
    await showLibrary()
  }
  async function showLibrary() {
    try {
      const list = await listCompositions()
      get('home-list').replaceChildren(...list.map(card => tile(card, true)))
      get('home-empty').hidden = !!list.length
      homeStatus(list.length ? String(list.length) : '')
    } catch (error) {
      homeStatus((error as Error).message)
    }
  }

  const form = get<HTMLFormElement>('home-form'), idea = textarea('home-idea')
  form.onsubmit = event => {
    event.preventDefault()
    const text = idea.value.trim()
    if (!text) return idea.focus()
    actions.begin(() => {
      idea.value = ''
      return actions.ask(text)
    })
  }
  idea.onkeydown = event => {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return
    event.preventDefault()
    form.requestSubmit()
  }
  get('home-blank').onclick = () => actions.begin()
  get('home-pictures').onclick = () => actions.begin(() => actions.choosePictures())

  return {
    show: showLibrary,
    // Finished films, ready to draw from the Draw tab.
    async showShelf() {
      const list = (await listCompositions().catch(() => [])).filter(card => card.drawn)
      get('film-shelf').replaceChildren(...list.slice(0, 6).map(card => tile(card, false)))
      get('film-shelf').hidden = !list.length
      get('shelf-empty').hidden = !!list.length
      get('shelf-all').textContent = list.length > 6 ? 'All ' + list.length : 'Open'
    },
  }
}

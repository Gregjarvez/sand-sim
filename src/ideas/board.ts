import './board.css'
import { createElement, Heart, Shuffle, Pencil, Play, Pause } from 'lucide'
import { films, type Engine, type Film } from '../contract.ts'
import { features, parseTake, type Take } from '../shots.ts'
import { rendererFor } from '../renderer.ts'
import { button, el, input, pressed, select, toast } from '../view.ts'
import { ideas, type Recipe } from './generate.ts'

const storage = 'sand-shortlist.1'
const key = (take: Take) => JSON.stringify(take.shot)
type Round = { takes: Take[]; recipe: Recipe }
type Tile = { take: Take; pin: HTMLButtonElement; canvas: HTMLCanvasElement }
const slug = (take: Take) => take.shot.scene ?? 'rake'

// Each motion shares a small renderer across its cards. Copy frames immediately
// while the WebGL drawing buffer is valid. Never keep renderers on a closed board.
function previewPool() {
  const pool = new Map<string, Promise<{ engine: Engine; surface: HTMLCanvasElement }>>()
  let disposed = false
  function get(take: Take) {
    const id = slug(take)
    const current = pool.get(id)
    if (current) return current
    const surface = document.createElement('canvas')
    surface.width = 252
    surface.height = 448
    const ready = rendererFor(take.shot, !take.shot.scene)(surface).then((engine) => ({ engine, surface }))
    pool.set(id, ready)
    return ready
  }
  return {
    async draw({ take, canvas }: Tile, time: number) {
      const { engine, surface } = await get(take)
      if (disposed || !canvas.isConnected) return
      const t = take.shot.scene ? time % take.shot.duration : take.shot.duration * 0.74
      await engine.render(take.shot, t)
      if (!disposed) canvas.getContext('2d')!.drawImage(surface, 0, 0)
    },
    dispose() {
      disposed = true
      for (const ready of pool.values())
        void ready.then(
          ({ engine }) => engine.dispose(),
          () => {},
        )
      pool.clear()
    },
  }
}

export function ideaBoard(
  current: () => Take,
  edit: (take: Take) => void,
  play: (on: boolean) => void,
  playing: () => boolean,
  exportSet: (takes: Take[]) => void,
) {
  const board = el<HTMLDialogElement>('#board')
  const list = el('#concepts')
  const family = select('family')
  for (const id of films) family.add(new Option(features[id].name, id))
  const lock = input('colours')
  const note = el('#board-note')
  let picks: Take[] = []
  try {
    picks = JSON.parse(localStorage.getItem(storage) ?? '[]').map(parseTake)
  } catch {
    toast('Could not restore your shortlist.')
  }
  let round: Round | undefined
  const past: Round[] = []
  let showingPicks = false,
    page = 0
  let tiles: Tile[] = []
  let pool: ReturnType<typeof previewPool> | undefined
  let frame = 0,
    revision = 0,
    resume = false,
    elapsed = 0
  let animate = !matchMedia('(prefers-reduced-motion: reduce)').matches
  const has = (take: Take) => picks.some((item) => key(item) === key(take))
  function mark(b: HTMLButtonElement, take: Take) {
    const saved = has(take)
    pressed(b, saved)
    b.title = saved ? 'Remove from shortlist' : 'Add to shortlist'
    b.setAttribute('aria-label', b.title)
  }
  function sync() {
    for (const tile of tiles) mark(tile.pin, tile.take)
    mark(button('favourite'), current())
    button('remix').hidden = !current().shot.scene || current().shot.scene === 'iris'
    el('#count').textContent = el('#picked').textContent = String(picks.length)
    button('picks').classList.toggle('has-picks', !!picks.length)
  }
  function toggle(take: Take) {
    if (has(take)) picks = picks.filter((item) => key(item) !== key(take))
    else picks.unshift(take)
    if (showingPicks && board.open) display(true)
    sync()
    try {
      localStorage.setItem(storage, JSON.stringify(picks))
    } catch {
      const error = 'Shortlist only available in this session. Local storage is full or unavailable.'
      if (board.open) note.textContent = error
      else toast(error)
    }
  }
  function card(take: Take) {
    const wrapper = document.createElement('article')
    const film = document.createElement('button')
    film.className = 'film'
    film.title = 'Edit ' + take.name
    const canvas = document.createElement('canvas')
    canvas.width = 252
    canvas.height = 448
    const name = document.createElement('strong')
    name.textContent = take.name
    const length = document.createElement('small')
    length.textContent = take.shot.duration + 's'
    film.append(canvas, name, length)
    const pin = document.createElement('button')
    pin.className = 'pin'
    pin.append(createElement(Heart))
    pin.onclick = () => toggle(take)
    const actions = document.createElement('div')
    actions.className = 'row actions'
    const remix = document.createElement('button')
    remix.append(createElement(Shuffle), 'Remix')
    const scene = take.shot.scene
    if (scene && scene !== 'iris') {
      remix.onclick = () => {
        family.value = scene
        lock.checked = true
        generate(take)
      }
      actions.append(remix)
    }
    const open = document.createElement('button')
    open.append(createElement(Pencil), 'Edit')
    open.onclick = film.onclick = () => {
      board.close()
      edit(take)
    }
    actions.append(open)
    wrapper.append(film, pin, actions)
    list.append(wrapper)
    return { pin, canvas, take }
  }
  function preview() {
    cancelAnimationFrame(frame)
    const id = ++revision
    const start = performance.now(),
      offset = elapsed
    let last = -Infinity
    const active = pool!
    const cards = tiles
    async function tick(now: number) {
      if (id !== revision || !board.open) return
      if (now - last >= 50) {
        elapsed = offset + (now - start) / 1000
        for (const tile of cards) {
          if (id !== revision) return
          if (!tile.take.shot.scene && last !== -Infinity) continue
          try {
            await active.draw(tile, elapsed + 0.63)
          } catch {
            if (id === revision)
              note.textContent = 'Unable to preview a scene. Check hardware acceleration in Chrome.'
          }
        }
        last = now
      }
      if (animate && id === revision) frame = requestAnimationFrame(tick)
    }
    void tick(start)
  }
  function animationIcon() {
    const b = button('animate')
    b.replaceChildren(createElement(animate ? Pause : Play))
    b.title = animate ? 'Pause previews' : 'Play previews'
    b.setAttribute('aria-label', b.title)
  }
  function display(saved: boolean) {
    showingPicks = saved
    pressed(button('discover'), !saved)
    pressed(button('shortlist'), saved)
    el('#selection').hidden = !saved
    el('#filters').hidden = saved
    button('previous').disabled = !past.length
    const pages = Math.max(1, Math.ceil(picks.length / 4))
    page = Math.min(pages - 1, page)
    button('earlier').disabled = page === 0
    button('later').disabled = page + 1 >= pages
    button('batch').disabled = !picks.length
    el('#page').textContent = page + 1 + ' / ' + pages
    const seconds = picks.reduce((n, take) => n + take.shot.duration, 0)
    el('#picked-time').textContent = picks.length + ' selected · ' + seconds + 's'
    list.replaceChildren()
    tiles = (saved ? picks.slice(page * 4, page * 4 + 4) : round!.takes).map(card)
    if (!tiles.length) {
      list.innerHTML =
        '<div class="empty"><h3>Your shortlist is empty</h3><p>Use the heart on a clip to keep it here.</p><button class="primary">Explore ideas</button></div>'
      list.querySelector('button')!.onclick = () => button('discover').click()
    }
    const source = round?.recipe.parent ?? current()
    const palette = round?.recipe.colours ?? source.shot
    el('#pair').style.setProperty('--a', palette.sand)
    el('#pair').style.setProperty('--b', palette.accent)
    note.textContent = saved
      ? tiles.some((t) => !t.take.shot.scene)
        ? 'Raked scenes use still previews.'
        : 'Export all picks as separate videos with editable scene files in one ZIP.'
      : round?.recipe.parent
        ? 'Remixing ' + source.name + ' · Choose a motion to start a different set.'
        : 'Heart a clip to keep it. Remix explores four takes on its motion and colours.'
    sync()
    elapsed = 0
    preview()
  }
  function generate(parent?: Take, palette = parent?.shot ?? current().shot) {
    if (round) past.push(round)
    if (past.length > 30) past.shift()
    const recipe: Recipe = {
      scene: (family.value || undefined) as Film | undefined,
      parent,
      colours: lock.checked ? palette : undefined,
    }
    round = { recipe, takes: ideas(crypto.getRandomValues(new Uint32Array(1))[0], recipe) }
    display(false)
  }
  function show(saved: boolean, remix?: Take) {
    resume = playing()
    play(false)
    pool = previewPool()
    board.showModal()
    page = 0
    animationIcon()
    if (remix) {
      family.value = remix.shot.scene!
      lock.checked = true
      generate(remix)
    } else if (!saved && !round) generate()
    else display(saved)
  }
  board.onclose = () => {
    revision++
    cancelAnimationFrame(frame)
    pool?.dispose()
    pool = undefined
    tiles = []
    list.replaceChildren()
    if (resume) play(true)
  }
  button('animate').onclick = () => {
    animate = !animate
    animationIcon()
    if (animate) preview()
    else cancelAnimationFrame(frame)
  }
  button('remix').onclick = () => show(false, current())
  button('ideas').onclick = () => show(false)
  button('picks').onclick = () => show(true)
  button('favourite').onclick = () => toggle(current())
  button('discover').onclick = () => (round ? display(false) : generate())
  button('shortlist').onclick = () => {
    page = 0
    display(true)
  }
  button('earlier').onclick = () => {
    page--
    display(true)
  }
  button('later').onclick = () => {
    page++
    display(true)
  }
  button('batch').onclick = () => {
    const wasPlaying = resume
    resume = false
    board.close()
    play(wasPlaying)
    exportSet([...picks])
  }
  button('generate').onclick = () => generate(round?.recipe.parent, round?.recipe.colours)
  family.onchange = () => generate(undefined, round?.recipe.colours)
  lock.onchange = () => generate(round?.recipe.parent)
  button('previous').onclick = () => {
    round = past.pop()!
    family.value = round.recipe.scene ?? ''
    lock.checked = !!round.recipe.colours
    display(false)
  }
  sync()
  return sync
}

import { createElement, type IconNode, ImagePlus, RefreshCw, SlidersHorizontal, Sparkles, Upload, X } from 'lucide'
import { fitFrame } from './imageFilm.ts'
import { card, entrances, isTidy, moveScene, outdated, removeScene, sticky, type Board, type Note, type Scene } from './board.ts'

type Host = {
  board: () => Board
  // Run a change as one undo step, then save and redraw.
  edit: (change: () => void) => void
  // Typing is one undo step per visit to a field.
  track: (field: HTMLInputElement | HTMLTextAreaElement) => void
  typed: () => void
  select: (id?: string) => void
  selected: () => string | undefined
  settings: (id: string, entrance?: boolean) => void
  create: (id: string) => void
  upload: (id: string) => void
  insert: (index: number) => void
  note: (at: { left: number; top: number }) => void
  // What each scene is waiting for, and its sand in the last film.
  working: (id: string) => string | undefined
  sand: (id: string) => { image: string; note: string } | undefined
}

export function icon(node: IconNode) {
  const svg = createElement(node)
  svg.setAttribute('aria-hidden', 'true')
  return svg
}
export function iconButton(node: IconNode, label: string, className = 'icon', text = '') {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = className
  if (text) button.append(icon(node), text)
  else {
    button.append(icon(node))
    button.setAttribute('aria-label', label)
  }
  button.title = label
  return button
}

const clampZoom = (k: number) => Math.max(0.15, Math.min(2, k))
type Spot = { index: number; x: number; y: number }

export function boardCanvas(host: Host) {
  const get = (name: string) => document.getElementById('board-' + name)!
  const pane = get('canvas'), world = get('world'), cards = get('scenes'), notes = get('notes'), joints = get('joints')
  const arrows = document.getElementById('board-arrows')!
  const view = { x: 0, y: 0, k: 1 }
  const shown = new Map<string, ReturnType<typeof sceneCard>>()
  const stuck = new Map<string, HTMLElement>()
  let spots: Spot[] = []

  function place() {
    world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`
    pane.style.setProperty('--dot', 22 * view.k + 'px')
    pane.style.backgroundPosition = view.x + 'px ' + view.y + 'px'
    get('scale').textContent = Math.round(view.k * 100) + '%'
  }
  function zoom(k: number, cx = pane.clientWidth / 2, cy = pane.clientHeight / 2) {
    const next = clampZoom(k)
    view.x = cx - (cx - view.x) * next / view.k
    view.y = cy - (cy - view.y) * next / view.k
    view.k = next
    place()
  }
  const height = (id: string) => shown.get(id)?.element.offsetHeight || card.height
  function fit() {
    const { scenes, notes: list } = host.board()
    const boxes = [
      ...scenes.map(s => ({ ...s, w: card.width, h: height(s.id) })),
      ...list.map(n => ({ ...n, w: sticky.width, h: sticky.height })),
    ]
    if (!boxes.length) {
      Object.assign(view, { x: pane.clientWidth / 2 - card.width / 2, y: 90, k: 1 })
      return place()
    }
    const left = Math.min(...boxes.map(b => b.left)), top = Math.min(...boxes.map(b => b.top))
    const w = Math.max(...boxes.map(b => b.left + b.w)) - left, h = Math.max(...boxes.map(b => b.top + b.h)) - top
    // The tools float over the bottom edge.
    const room = { w: pane.clientWidth - 72, h: pane.clientHeight - 124 }
    view.k = clampZoom(Math.min(1, room.w / w, room.h / h))
    view.x = (pane.clientWidth - w * view.k) / 2 - left * view.k
    view.y = 36 + Math.max(0, (room.h - h * view.k) / 2) - top * view.k
    place()
  }
  // Bring a scene into view without changing the zoom more than needed.
  function reveal(id: string) {
    const scene = host.board().scenes.find(s => s.id === id)
    if (!scene) return
    const h = height(id)
    const x = scene.left * view.k + view.x, y = scene.top * view.k + view.y
    if (x >= 12 && y >= 12 && x + card.width * view.k <= pane.clientWidth - 12 && y + h * view.k <= pane.clientHeight - 70) return
    view.x = pane.clientWidth / 2 - (scene.left + card.width / 2) * view.k
    view.y = (pane.clientHeight - 60) / 2 - (scene.top + h / 2) * view.k
    place()
  }
  const at = (event: MouseEvent) => {
    const box = pane.getBoundingClientRect()
    return { left: (event.clientX - box.left - view.x) / view.k, top: (event.clientY - box.top - view.y) / view.k }
  }
  const middle = () => ({
    left: (pane.clientWidth / 2 - view.x) / view.k - sticky.width / 2,
    top: (pane.clientHeight / 2 - view.y) / view.k - sticky.height / 2,
  })

  pane.addEventListener('wheel', event => {
    const field = (event.target as Element).closest('textarea')
    if (field && field === document.activeElement && field.scrollHeight > field.clientHeight && !event.ctrlKey) return
    event.preventDefault()
    if (event.ctrlKey || event.metaKey) {
      const box = pane.getBoundingClientRect()
      zoom(view.k * Math.exp(-event.deltaY * (event.deltaMode ? 0.05 : 0.008)), event.clientX - box.left, event.clientY - box.top)
      return
    }
    const step = event.deltaMode ? 24 : 1
    view.x -= (event.shiftKey ? event.deltaY : event.deltaX) * step
    view.y -= event.shiftKey ? 0 : event.deltaY * step
    place()
  }, { passive: false })
  // Drag the empty canvas to move around it.
  pane.addEventListener('pointerdown', event => {
    const empty = !(event.target as Element).closest('.scene, .sticky, .joint, .board-float')
    if (!empty && event.button !== 1) return
    if (event.button > 1) return
    event.preventDefault()
    ;(document.activeElement as HTMLElement | null)?.blur()
    host.select()
    pane.focus({ preventScroll: true })
    follow(event, (dx, dy) => {
      view.x += dx
      view.y += dy
      place()
    })
  })
  pane.addEventListener('dblclick', event => {
    if ((event.target as Element).closest('.scene, .sticky, .joint, .board-float')) return
    const spot = at(event)
    host.note({ left: spot.left - sticky.width / 2, top: spot.top - 20 })
  })
  function follow(down: PointerEvent, move: (dx: number, dy: number, event: PointerEvent) => void, done?: (event: PointerEvent, cancelled: boolean) => void) {
    let { clientX, clientY } = down
    const target = down.currentTarget as HTMLElement
    target.setPointerCapture(down.pointerId)
    const step = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return
      move(event.clientX - clientX, event.clientY - clientY, event)
      clientX = event.clientX
      clientY = event.clientY
    }
    const end = (event: PointerEvent) => {
      if (event.pointerId !== down.pointerId) return
      target.removeEventListener('pointermove', step)
      target.removeEventListener('pointerup', end)
      target.removeEventListener('pointercancel', end)
      done?.(event, event.type === 'pointercancel')
    }
    target.addEventListener('pointermove', step)
    target.addEventListener('pointerup', end)
    target.addEventListener('pointercancel', end)
  }

  // Move an item with the pointer. The board changes once, on release.
  function draggable(element: HTMLElement, item: () => Scene | Note | undefined, drop: (event: PointerEvent, spot: { left: number; top: number }) => void, during?: (event: PointerEvent) => void) {
    element.addEventListener('pointerdown', event => {
      if (event.button || (event.target as Element).closest('input, textarea, button')) return
      const start = item()
      if (!start) return
      const { left, top } = start
      let moved = false, dx = 0, dy = 0
      follow(event, (x, y, pointer) => {
        dx += x
        dy += y
        if (!moved && Math.hypot(dx, dy) < 4) return
        moved = true
        element.classList.add('dragging')
        element.style.left = left + dx / view.k + 'px'
        element.style.top = top + dy / view.k + 'px'
        during?.(pointer)
      }, (pointer, cancelled) => {
        element.classList.remove('dragging')
        if (!moved) return
        if (cancelled) render()
        else drop(pointer, { left: Math.round(left + dx / view.k), top: Math.round(top + dy / view.k) })
      })
    })
  }

  // The nearest gap between two scenes, where a dropped card joins the order.
  function gap(event: PointerEvent, index: number) {
    const { left, top } = at(event)
    let best: Spot | undefined, reach = 84
    for (const spot of spots) {
      if (spot.index === index || spot.index === index + 1) continue
      const distance = Math.hypot(spot.x - left, spot.y - top)
      if (distance < reach) { best = spot; reach = distance }
    }
    return best
  }

  function sceneCard(id: string) {
    const element = document.createElement('article')
    element.className = 'scene'
    element.dataset.id = id
    element.tabIndex = 0
    const scene = () => host.board().scenes.find(s => s.id === id)
    const index = () => host.board().scenes.findIndex(s => s.id === id)
    const head = document.createElement('header')
    const number = document.createElement('b')
    const title = document.createElement('input')
    title.maxLength = 48
    const more = iconButton(SlidersHorizontal, 'Scene settings')
    more.onclick = () => host.settings(id)
    head.append(number, title, more)
    const picture = document.createElement('div')
    picture.className = 'picture'
    const prompt = document.createElement('textarea')
    prompt.rows = 4
    prompt.maxLength = 1200
    prompt.placeholder = 'Describe the picture…'
    const foot = document.createElement('footer')
    const state = document.createElement('small')
    const redo = iconButton(RefreshCw, 'Make this picture again from the description', 'link', 'Redo')
    redo.onclick = () => host.create(id)
    const swap = iconButton(Upload, 'Use a picture from this computer', 'link', 'Replace')
    swap.onclick = () => host.upload(id)
    foot.append(state, redo, swap)
    element.append(head, picture, prompt, foot)
    for (const [field, key] of [[title, 'title'], [prompt, 'prompt']] as const) {
      host.track(field)
      field.oninput = () => {
        const target = scene()
        if (!target) return
        target[key] = field.value
        host.typed()
        update(target, index())
      }
    }
    element.addEventListener('pointerdown', () => host.select(id))
    element.addEventListener('focusin', () => host.select(id))
    element.onkeydown = event => {
      if (event.target !== element) return
      if (event.key === 'Enter') { event.preventDefault(); title.focus() }
      if (event.key === 'Delete' || event.key === 'Backspace') {
        event.preventDefault()
        host.edit(() => removeScene(host.board(), id))
        pane.focus({ preventScroll: true })
      }
      if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
        event.preventDefault()
        const to = index() + (event.key === 'ArrowLeft' ? -1 : 1)
        if (to < 0 || to >= host.board().scenes.length) return
        host.edit(() => moveScene(host.board(), id, to))
        element.focus({ preventScroll: true })
      }
    }
    draggable(element, scene, (event, spot) => {
      const from = index()
      const target = gap(event, from)
      highlight()
      host.edit(() => {
        const board = host.board()
        if (target) {
          // On a hand-arranged board the card stays where it was dropped.
          if (!isTidy(board.scenes)) Object.assign(board.scenes[from], spot)
          moveScene(board, id, target.index > from ? target.index - 1 : target.index)
        } else Object.assign(board.scenes[from], spot)
      })
    }, event => highlight(gap(event, index())))

    let painted = ''
    function update(scene: Scene, i: number) {
      element.style.left = scene.left + 'px'
      element.style.top = scene.top + 'px'
      element.setAttribute('aria-label', 'Scene ' + (i + 1))
      element.classList.toggle('selected', host.selected() === id)
      number.textContent = String(i + 1)
      title.setAttribute('aria-label', 'Scene ' + (i + 1) + ' title')
      prompt.setAttribute('aria-label', 'Scene ' + (i + 1) + ' picture description')
      if (title.value !== scene.title) title.value = scene.title
      if (prompt.value !== scene.prompt) prompt.value = scene.prompt
      const busy = host.working(id)
      const sand = host.sand(id)
      element.classList.toggle('working', !!busy)
      const old = outdated(scene)
      state.textContent = busy ?? (old ? 'Description changed' : scene.hold ? 'Holds ' + scene.hold + 's' : '')
      state.classList.toggle('attention', old && !busy)
      foot.hidden = !scene.image && !busy
      redo.hidden = !scene.image || !!busy || !scene.prompt.trim()
      swap.hidden = !scene.image || !!busy
      const key = [scene.picture, scene.x, scene.y, scene.zoom, busy, sand?.note, sand?.image.length, sand?.image.slice(-40)].join('|')
      if (key === painted) return
      painted = key
      if (scene.image) picture.replaceChildren(fitFrame(scene, 600, 408))
      else {
        const make = iconButton(Sparkles, 'Make this picture from the description', 'bordered', 'Create picture')
        make.onclick = () => host.create(id)
        const upload = iconButton(ImagePlus, 'Use a picture from this computer', 'link', 'or use my own')
        upload.onclick = () => host.upload(id)
        const empty = document.createElement('div')
        empty.className = 'missing'
        if (busy) empty.append(busy)
        else empty.append(make, upload)
        picture.replaceChildren(empty)
      }
      if (sand && !busy) {
        const still = new Image()
        still.className = 'in-sand'
        still.src = sand.image
        still.alt = 'Scene ' + (i + 1) + ' in sand'
        still.title = 'How the engine drew it · ' + sand.note
        still.draggable = false
        picture.append(still)
      }
    }
    return { element, update }
  }

  function noteCard(id: string) {
    const element = document.createElement('div')
    element.className = 'sticky'
    element.dataset.id = id
    const note = () => host.board().notes.find(n => n.id === id)
    const text = document.createElement('textarea')
    text.maxLength = 500
    text.placeholder = 'An idea…'
    host.track(text)
    text.oninput = () => {
      const target = note()
      if (!target) return
      target.text = text.value
      host.typed()
    }
    const by = document.createElement('small')
    const remove = iconButton(X, 'Delete note')
    remove.onclick = () => host.edit(() => {
      const board = host.board()
      board.notes = board.notes.filter(n => n.id !== id)
    })
    const head = document.createElement('header')
    head.append(by, remove)
    element.append(head, text)
    draggable(element, note, (_, spot) => host.edit(() => { Object.assign(note() ?? {}, spot) }))
    return element
  }

  // Arrows follow the film order. A wrapped row runs through the gap below.
  function link(a: Scene, b: Scene) {
    const right = a.left + card.width, mid = 170
    if (b.left >= right - 20) return [right, a.top + mid, b.left, b.top + mid, Math.max(30, (b.left - right) / 2), 0]
    if (b.left + card.width <= a.left && Math.abs(b.top - a.top) < card.height)
      return [a.left, a.top + mid, b.left + card.width, b.top + mid, -Math.max(30, (a.left - b.left - card.width) / 2), 0]
    const down = b.top >= a.top
    return [a.left + card.width / 2, down ? a.top + height(a.id) : a.top, b.left + card.width / 2, down ? b.top : b.top + height(b.id), 0, down ? 52 : -52]
  }
  function connect(scenes: Scene[]) {
    const lines: SVGPathElement[] = []
    spots = []
    const list: HTMLElement[] = []
    scenes.slice(1).forEach((b, i) => {
      const [x1, y1, x2, y2, bx, by] = link(scenes[i], b)
      const line = document.createElementNS('http://www.w3.org/2000/svg', 'path')
      line.setAttribute('class', 'line')
      line.setAttribute('marker-end', 'url(#board-tip)')
      line.setAttribute('d', `M${x1} ${y1}C${x1 + bx} ${y1 + by} ${x2 - bx} ${y2 - by} ${x2} ${y2}`)
      lines.push(line)
      const spot = { index: i + 1, x: (x1 + x2) / 2, y: (y1 + y2) / 2 }
      spots.push(spot)
      const joint = document.createElement('div')
      joint.className = 'joint'
      joint.dataset.index = String(i + 1)
      joint.style.left = spot.x + 'px'
      joint.style.top = spot.y + 'px'
      const kind = b.entrance ?? 'auto'
      const way = document.createElement('button')
      way.className = 'way'
      way.textContent = kind === 'auto' ? '→' : { carry: 'Carry', isolate: 'Keep part', clear: 'Clear' }[kind]
      way.title = 'How scene ' + (i + 2) + ' arrives: ' + entrances[kind]
      way.setAttribute('aria-label', way.title)
      way.onclick = () => host.settings(b.id, true)
      const add = document.createElement('button')
      add.className = 'add'
      add.textContent = '+'
      add.title = 'Add a scene here'
      add.setAttribute('aria-label', 'Add a scene after scene ' + (i + 1))
      add.onclick = () => host.insert(i + 1)
      joint.append(way, add)
      list.push(joint)
    })
    // The ends of the film take a dropped card, too.
    if (scenes.length > 1) {
      const first = scenes[0], last = scenes.at(-1)!
      for (const end of [{ index: 0, x: first.left - 34, y: first.top + 170 }, { index: scenes.length, x: last.left + card.width + 34, y: last.top + 170 }]) {
        spots.push(end)
        const mark = document.createElement('div')
        mark.className = 'joint end'
        mark.dataset.index = String(end.index)
        mark.style.left = end.x + 'px'
        mark.style.top = end.y + 'px'
        list.push(mark)
      }
    }
    arrows.querySelector('g')!.replaceChildren(...lines)
    joints.replaceChildren(...list)
  }
  function highlight(spot?: Spot) {
    for (const joint of joints.children)
      joint.classList.toggle('over', !!spot && (joint as HTMLElement).dataset.index === String(spot.index))
    get('drag-hint').hidden = !cards.querySelector('.dragging')
  }

  function render() {
    const board = host.board()
    const ids = new Set(board.scenes.map(s => s.id))
    for (const [id, view] of shown) if (!ids.has(id)) { view.element.remove(); shown.delete(id) }
    board.scenes.forEach((scene, i) => {
      let view = shown.get(scene.id)
      if (!view) {
        view = sceneCard(scene.id)
        shown.set(scene.id, view)
      }
      // Tab order follows the film. Moving a node would drop its focus.
      if (cards.children[i] !== view.element) {
        const focused = view.element.contains(document.activeElement) ? document.activeElement as HTMLElement : undefined
        cards.insertBefore(view.element, cards.children[i] ?? null)
        focused?.focus({ preventScroll: true })
      }
      view.update(scene, i)
    })
    const kept = new Set(board.notes.map(n => n.id))
    for (const [id, element] of stuck) if (!kept.has(id)) { element.remove(); stuck.delete(id) }
    for (const note of board.notes) {
      let element = stuck.get(note.id)
      if (!element) {
        element = noteCard(note.id)
        stuck.set(note.id, element)
        notes.append(element)
      }
      element.style.left = note.left + 'px'
      element.style.top = note.top + 'px'
      element.classList.toggle('studio', note.by === 'studio')
      element.querySelector('small')!.textContent = note.by === 'studio' ? 'Studio AI' : 'Note'
      const text = element.querySelector('textarea')!
      text.setAttribute('aria-label', note.by === 'studio' ? 'Note from Studio AI' : 'Note')
      if (text.value !== note.text) text.value = note.text
    }
    connect(board.scenes)
    get('empty').hidden = !!(board.scenes.length || board.notes.length)
  }
  // Draw the eye to what the AI just changed.
  function flash(ids: Set<string>) {
    for (const id of ids) {
      const element = shown.get(id)?.element ?? stuck.get(id)
      if (!element) continue
      element.classList.remove('touched')
      void element.offsetWidth
      element.classList.add('touched')
      setTimeout(() => element.classList.remove('touched'), 1800)
    }
  }
  get('zoom-in').onclick = () => zoom(view.k * 1.25)
  get('zoom-out').onclick = () => zoom(view.k / 1.25)
  get('fit').onclick = fit
  place()
  return {
    render, fit, reveal, flash, zoom, middle,
    focusNote: (id: string) => stuck.get(id)?.querySelector('textarea')?.focus({ preventScroll: true }),
    focusScene: (id: string) => shown.get(id)?.element.querySelector('textarea')?.focus({ preventScroll: true }),
    sceneAt: (event: Event) => (event.target as Element).closest<HTMLElement>('.scene')?.dataset.id,
    scale: () => view.k,
    clear() {
      shown.clear()
      stuck.clear()
      cards.replaceChildren()
      notes.replaceChildren()
    },
  }
}

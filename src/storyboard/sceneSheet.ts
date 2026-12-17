import { ChevronLeft, ChevronRight, Eye, EyeOff, Merge, Minus, Plus, RotateCcw, Scissors } from 'lucide'
import type { DeskEvent, DeskScene } from '../cut/desk.ts'
import { afterPress, el } from '../cut/elements.ts'
import { changeRows, hueColour, hues, seconds, tc } from '../cut/look.ts'
import { anglesFor, angleTiles } from '../cut/takes.ts'
import { kindOf, kinds, labelOf, type Kind } from '../story/cut.ts'
import { moves, type Cue, type Move } from '../story/story.ts'
import { icon, iconButton } from '../ui/icons.ts'
import type { FilmStage, SceneSheet } from './boardEditor.ts'
import { get } from './elements.ts'

export const sheetPanel = `
  <section id="board-cut" class="sheet" aria-label="Cut" tabindex="-1" hidden>
    <div class="sheet-main">
      <div class="sheet-filters" role="group" aria-label="Find shots"></div>
      <div class="sheet-rows" role="group" aria-label="Scenes of the film"></div>
    </div>
    <aside class="sheet-side" aria-label="Preview">
      <div class="paper"></div>
      <div class="sheet-transport">
        <button id="sheet-play" class="primary" title="Play or pause (Space)"><i data-lucide="play"></i><i data-lucide="pause"></i><span>Play</span></button>
        <span id="sheet-clock" class="mono"></span>
      </div>
      <div class="sheet-changes">
        <div class="change-head"><h3 id="sheet-count"></h3><button class="bordered" id="sheet-reset"></button></div>
        <div id="sheet-list"></div>
      </div>
    </aside>
  </section>`

type Filter = Kind | 'long' | 'changed'
const filters: [Filter, string][] = [
  ['mica', kinds.mica], ['detail', kinds.detail], ['tool', kinds.tool], ['long', 'Over 20s'], ['changed', 'Changed'],
]
const speeds: [string, string][] = [['', 'Auto'], ['0.5', '½×'], ['0.75', '¾×'], ['1', '1×'], ['1.5', '1.5×'], ['2', '2×']]
const pictureWidth = 110

// A drawn film as a page: one line per scene on a common scale, and a bench
// that unfolds under the shot being worked on.
export function sceneSheet(stage: FilmStage): SceneSheet {
  const desk = stage.cut
  const root = get<HTMLElement>('board-cut')
  const part = (name: string) => root.querySelector<HTMLElement>('.' + name)!
  const rows = part('sheet-rows'), chips = part('sheet-filters')
  let shown = false, opened = false
  let filter: Filter | undefined
  let unwatch: (() => void) | undefined
  // Where each shot sits on its line.
  let places: { left: number; width: number; row: HTMLElement }[] = []

  const at = (p: number) => desk.clock.screenAt(p)
  const lengthOf = (shot: Cue) => at(shot.end) - at(shot.start)
  const changed = () => new Set(desk.changes.map(c => c.now?.start))
  const matches = (which: Filter) => {
    if (which !== 'changed') return desk.find(which)
    const set = changed()
    return desk.shots.flatMap((s, i) => set.has(s.start) ? [i] : [])
  }
  const scenes = (): DeskScene[] => desk.scenes.length ? desk.scenes : [{
    title: 'Film', end: 0, hold: 0, n: 0, start: 0, from: 1, until: 1, reveal: 1,
    brief: undefined, subject: undefined, shots: desk.shots.map((_, i) => i), off: false,
  }]

  function button(node: Parameters<typeof icon>[0], label: string, title: string, act: () => void) {
    const item = iconButton(node, title, '', label)
    item.onclick = act
    return item
  }
  function showFilters() {
    const marks = filters.flatMap(([id, name]) => {
      const count = matches(id).length
      if (!count && filter !== id) return []
      const chip = el('button', 'find k-' + id, {}, name, el('span', 'mono', {}, String(count)))
      chip.dataset.find = id
      chip.setAttribute('aria-pressed', String(filter === id))
      chip.onclick = () => {
        filter = filter === id ? undefined : id
        render()
      }
      return [chip]
    })
    const tail: HTMLElement[] = [el('div', 'spacer')]
    if (filter) {
      const list = matches(filter)
      if (['mica', 'detail', 'tool'].includes(filter) && list.length > 1) {
        const thin = el('button', 'bordered', {}, 'Thin out')
        thin.title = 'Merge every second one into the shot before it'
        thin.onclick = () => {
          desk.pick(list)
          desk.thin()
          desk.pick([])
        }
        tail.push(thin)
      }
      const next = el('button', 'bordered', {}, 'Next', icon(ChevronRight))
      next.onclick = () => go(list.find(i => i > desk.active()) ?? list[0], true)
      tail.push(next)
    } else {
      const count = scenes().filter(s => !s.off).length
      tail.push(el('span', 'mono', {}, count + (count === 1 ? ' scene · ' : ' scenes · ') + desk.shots.filter(s => !s.out).length + ' shots'))
    }
    chips.replaceChildren(...marks, ...tail)
  }

  function strip(scene: DeskScene, pps: number, row: HTMLElement) {
    const line = el('div', 'strip')
    const active = desk.active(), edits = changed()
    const lit = filter && new Set(matches(filter))
    let left = 0
    for (const i of scene.shots) {
      const shot = desk.shots[i], kind = kindOf(shot.name)
      const width = spanOf(shot) * pps
      const cell = el('button', 'cell k-' + kind, { left: left + 'px', width: Math.max(1, width) + 'px' })
      cell.dataset.shot = String(i)
      cell.title = labelOf(shot) + ' · ' + (shot.out ? 'cut out' : seconds(lengthOf(shot)))
      cell.setAttribute('aria-label', labelOf(shot) + ' shot at ' + tc(at(shot.start)) + (shot.out ? ', cut out' : ''))
      cell.classList.toggle('on', i === active)
      if (i !== active) cell.tabIndex = -1
      cell.classList.toggle('dim', !!lit && !lit.has(i))
      cell.classList.toggle('out', !!shot.out)
      cell.classList.toggle('edited', edits.has(shot.start))
      if (width >= (kind === 'art' || kind === 'reveal' ? 6 : 40))
        for (let x = 0; x < width; x += pictureWidth) {
          const p = shot.start + (shot.end - shot.start) * Math.min(0.98, (x + Math.min(pictureWidth, width - x) / 2) / width)
          const source = desk.frames.picture(desk.shots, i, p)
          const image = el('i', 'pic', { left: (width < pictureWidth ? (width - pictureWidth) / 2 : x) + 'px' })
          if (source) image.style.backgroundImage = `url(${source})`
          cell.append(image)
        }
      line.append(cell)
      places[i] = { left, width, row }
      left += width
    }
    line.append(el('div', 'now'))
    return line
  }
  const spanOf = (shot: Cue) => shot.out ? (shot.end - shot.start) * desk.duration : lengthOf(shot)

  function bench(scene: DeskScene, i: number) {
    const shot = desk.shots[i], own = scene.shots, n = own.indexOf(i)
    const step = (by: number, label: string, node: Parameters<typeof icon>[0]) => {
      const item = iconButton(node, label)
      item.disabled = own[n + by] === undefined
      item.onclick = () => go(own[n + by])
      return item
    }
    const reel = el('div', 'reel', {}, step(-1, 'Previous shot (←)', ChevronLeft),
      ...[-2, -1, 0, 1, 2].map(by => {
        const k = own[n + by], other = desk.shots[k]
        if (!other) return el('div', 'blank')
        const picture = el('i'), source = desk.frames.picture(desk.shots, k)
        if (source) picture.style.backgroundImage = `url(${source})`
        const tile = el('button', 'take k-' + kindOf(other.name), {}, picture,
          el('span', '', {}, labelOf(other), el('small', 'mono', {}, other.out ? 'out' : seconds(lengthOf(other)))))
        tile.setAttribute('aria-pressed', String(!by))
        tile.onclick = () => go(k)
        return tile
      }), step(1, 'Next shot (→)', ChevronRight))
    const takes = el('div', 'takes', {}, ...angleTiles(desk, i, anglesFor(shot, desk.generated, stage.mica),
      name => desk.set({ name, insert: undefined, continuous: undefined }, [i])))

    const last = i === desk.shots.length - 1, length = lengthOf(shot)
    const longer = (by: number) => () => {
      const list = desk.retime(i + 1, shot.end + by * 0.5 * (shot.end - shot.start) / Math.max(0.1, length))
      desk.commit(list, Math.min(desk.position, (shot.start + list[i + 1].start) / 2))
    }
    const shorter = iconButton(Minus, 'Shorter. The next shot starts earlier'), more = iconButton(Plus, 'Longer. The next shot starts later')
    shorter.disabled = last || !!shot.out || length < 1
    more.disabled = last || !!shot.out
    shorter.onclick = longer(-1)
    more.onclick = longer(1)
    const menu = (label: string, choices: [string, string][], value: string, act: (value: string) => void) => {
      const field = document.createElement('select')
      field.setAttribute('aria-label', label)
      for (const [id, name] of choices) field.add(new Option(name, id))
      field.value = value
      field.onchange = () => act(field.value)
      return el('label', '', {}, label, field)
    }
    const light = el('span', 'lights', {}, 'Light', ...hues.map(([hue, name]) => {
      const dot = el('button', 'light', hue ? { background: hueColour(hue) } : {})
      dot.title = name
      dot.setAttribute('aria-label', name)
      dot.setAttribute('aria-pressed', String((shot.hue ?? 0) === hue))
      dot.onclick = () => desk.set({ hue: hue || undefined }, [i])
      return dot
    }))
    const merge = button(Merge, 'Merge', 'Merge into the shot before (Delete)', desk.merge)
    merge.disabled = !i
    const cut = button(Scissors, 'Cut', 'Cut at the playhead (C)', desk.cut)
    cut.disabled = !!shot.out
    const reset = iconButton(RotateCcw, 'Back to the automatic shot')
    reset.disabled = !changed().has(shot.start)
    reset.onclick = desk.resetShots
    return el('div', 'bench' + (opened && root.querySelector('.bench') ? '' : ' new'), {}, reel, takes, el('div', 'ctl', {},
      el('span', 'length', {}, 'Length', el('span', 'step', {}, shorter, el('output', 'mono', {}, shot.out ? 'Out' : seconds(length)), more)),
      menu('Speed', speeds.slice(shot.adaptive ? 0 : 1), String(shot.speed ?? (shot.adaptive ? '' : 1)),
        value => desk.set({ speed: value ? Number(value) : undefined }, [i])),
      menu('Motion', [['', 'Same as film'], ...Object.entries(moves)], shot.move ?? '',
        value => desk.set({ move: (value || undefined) as Move | undefined }, [i])),
      light, el('div', 'spacer'), cut, merge,
      button(shot.out ? Eye : EyeOff, shot.out ? 'Put back' : 'Cut out', shot.out ? 'Put back in the film (X)' : 'Leave out of the film (X)', () => desk.out([i])),
      reset))
  }

  function render() {
    if (!shown || !desk.shots.length) return
    desk.frames.refresh()
    desk.frames.forget()
    desk.frames.forget(true)
    showFilters()
    const list = scenes()
    const longest = Math.max(...list.map(s => s.shots.reduce((n, i) => n + spanOf(desk.shots[i]), 0)))
    const pps = Math.max(40, rows.clientWidth - 36 - (innerWidth > 760 ? 190 : 0)) / Math.max(1, longest)
    const active = desk.active(), { scrollTop } = rows
    // A key or a press on a control keeps its place when the lines are new.
    const focused = document.activeElement as HTMLElement | null
    const held = focused && root.contains(focused) && rows.contains(focused)
      ? { title: focused.title || focused.getAttribute('aria-label'), row: focused.closest<HTMLElement>('.scene-row')?.dataset.row, cell: !!focused.dataset.shot } : undefined
    places = []
    rows.replaceChildren(...list.map(scene => {
      const row = el('div', 'scene-row')
      row.dataset.row = String(scene.n)
      row.classList.toggle('off', scene.off)
      const name = el('strong', '', {}, scene.title)
      name.title = scene.title
      const meta = el('div', 'meta', {}, el('span', 'mono', {}, scene.off ? 'Cut out' : tc(scene.shots.reduce((n, i) => n + lengthOf(desk.shots[i]), 0))))
      if (desk.scenes.length) {
        const hold = (by: number, label: string) => {
          const item = iconButton(by < 0 ? Minus : Plus, label)
          item.disabled = scene.hold + by < 1 || scene.hold + by > 12
          item.onclick = () => desk.hold(scene, scene.hold + by)
          return item
        }
        const eye = iconButton(scene.off ? EyeOff : Eye, scene.off ? 'Put this scene back' : 'Cut this scene out')
        eye.onclick = () => desk.out(scene.shots, !scene.off)
        const held = el('span', 'mono held', {}, 'Hold ' + scene.hold + 's')
        held.title = 'Pause on the finished picture'
        meta.append(el('div', 'spacer'), ...(scene.off ? [] : [hold(-1, 'Shorter hold'), held, hold(1, 'Longer hold')]), eye)
      }
      row.append(el('div', 'gut', {}, name, meta), strip(scene, pps, row))
      if (opened && scene.shots.includes(active)) row.append(bench(scene, active))
      return row
    }))
    rows.scrollTop = scrollTop
    if (held) {
      const controls = rows.querySelectorAll<HTMLElement>(`[data-row="${held.row}"] :is(button:not(:disabled), select)`)
      const again = held.cell ? undefined : [...controls].find(c => (c.title || c.getAttribute('aria-label')) === held.title)
      ;(again ?? rows.querySelector<HTMLElement>('.cell.on'))?.focus({ preventScroll: true })
    }
    if (!root.contains(document.activeElement)) root.focus({ preventScroll: true })
    const { changes } = desk
    get('sheet-count').textContent = changes.length ? changes.length + (changes.length > 1 ? ' changes' : ' change') : 'Automatic cut'
    get('sheet-reset').textContent = desk.edited ? 'Reset cut' : 'New cut'
    get('sheet-list').replaceChildren(...changeRows(desk))
    showClock()
  }
  let frame = 0
  const later = () => { frame ||= requestAnimationFrame(() => { frame = 0; render() }) }
  const showPictures = afterPress(rows, later)

  function showClock() {
    get('sheet-clock').textContent = tc(desk.playhead) + ' / ' + tc(desk.clock.seconds)
    const play = get('sheet-play'), { playing } = stage
    play.dataset.state = playing ? 'pause' : 'play'
    play.querySelector('span')!.textContent = playing ? 'Pause' : 'Play'
    get('cut-undo').disabled = !stage.canUndo
    get('cut-redo').disabled = !stage.canRedo
    const i = desk.active(), place = places[i], shot = desk.shots[i]
    for (const row of rows.children) {
      const now = row.querySelector<HTMLElement>('.now')!
      now.hidden = row !== place?.row
      if (!now.hidden) now.style.left = place.left + place.width * Math.min(1, (desk.position - shot.start) / (shot.end - shot.start)) + 'px'
    }
  }
  function showActive() {
    const i = desk.active()
    for (const cell of rows.querySelectorAll('.cell.on')) cell.classList.remove('on')
    rows.querySelector(`[data-shot="${i}"]`)?.classList.add('on')
    showClock()
  }
  // Keep the line being worked on in sight, with its bench.
  function reveal() {
    const row = places[desk.active()]?.row
    if (!row) return
    const a = row.getBoundingClientRect(), b = rows.getBoundingClientRect()
    if (a.bottom > b.bottom) rows.scrollTop += Math.min(a.bottom - b.bottom + 8, a.top - b.top)
    else if (a.top < b.top) rows.scrollTop += a.top - b.top
  }
  function go(i: number | undefined, open = opened) {
    if (i === undefined) return
    const before = opened
    opened = open
    if (i === desk.active() && before !== open) render()
    else desk.goto(i)
    reveal()
    rows.querySelector<HTMLElement>(`[data-shot="${i}"]`)?.focus({ preventScroll: true })
  }
  function watch(event: DeskEvent) {
    if (event === 'pictures') showPictures()
    else if (event === 'time') showClock()
    else if (event === 'shot' && stage.playing) showActive()
    else render()
  }

  rows.onclick = event => {
    const cell = (event.target as Element).closest<HTMLElement>('[data-shot]')
    if (!cell) return
    const i = Number(cell.dataset.shot), shot = desk.shots[i]
    // A passage that is cut out has no moment to show, so it goes back in.
    if (shot.out) return desk.out([i], false)
    const again = i === desk.active() && opened
    opened = !again
    if (!event.detail) desk.goto(i)
    else {
      const box = cell.getBoundingClientRect()
      const part = Math.max(0, Math.min(0.98, (event.clientX - box.left) / box.width))
      desk.seek(at(shot.start) + 0.001 + part * lengthOf(shot))
    }
    render()
    reveal()
  }
  get('sheet-play').onclick = stage.play
  get('sheet-reset').onclick = desk.reset
  get('cut-undo').onclick = stage.undo
  get('cut-redo').onclick = stage.redo
  root.querySelector<HTMLElement>('.paper')!.onclick = stage.play
  new ResizeObserver(later).observe(rows)

  function turn(by: number) {
    const list = scenes().filter(s => !s.off)
    const i = list.findIndex(s => s.shots.includes(desk.active()))
    go(list[Math.max(0, Math.min(list.length - 1, i + by))]?.shots.find(k => !desk.shots[k].out))
  }
  return {
    get shown() { return shown },
    open(film) {
      if (!stage.load(film)) return false
      if (shown) return true
      shown = true
      opened = false
      filter = undefined
      root.hidden = false
      stage.lend(part('paper'))
      unwatch = desk.watch(watch)
      desk.pick([])
      render()
      return true
    },
    close() {
      if (!shown) return
      shown = false
      stage.stop()
      unwatch?.()
      root.hidden = true
      rows.replaceChildren()
      stage.lend()
    },
    back() {
      if (!opened && !filter) return false
      if (opened) opened = false
      else filter = undefined
      render()
      return true
    },
    press(event) {
      const key = event.key.toLowerCase(), onButton = event.target instanceof HTMLButtonElement
      if ((event.metaKey || event.ctrlKey) && key === 'z') get(event.shiftKey ? 'cut-redo' : 'cut-undo').click()
      else if (event.metaKey || event.ctrlKey || event.altKey) return false
      else if (key === ' ' && !(onButton && !(event.target as Element).closest('.sheet-rows'))) stage.play()
      else if (key === 'arrowleft' || key === 'arrowright') desk.step(key === 'arrowleft' ? -1 : 1)
      else if (key === 'arrowup' || key === 'arrowdown') turn(key === 'arrowup' ? -1 : 1)
      else if (key === 'enter' && !onButton) go(desk.active(), !opened)
      else if (key === 'c') desk.cut()
      else if (key === 'x') desk.out()
      else if (key === 'delete' || key === 'backspace') desk.merge()
      else return false
      return true
    },
  }
}

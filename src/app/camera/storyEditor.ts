import { RefreshCw, RotateCcw } from 'lucide'
import type { CutDesk } from '../../cut/desk.ts'
import { seconds } from '../../cut/look.ts'
import { anglesFor, angleTiles } from '../../cut/takes.ts'
import { maxBeats, validBeats, type Beat } from '../../robot/acting.ts'
import { labelOf } from '../../story/cut.ts'
import { followsStory, type Angle, type Cue, type Marker, type Move, type Story } from '../../story/story.ts'
import { tools } from '../../tools/changer.ts'
import { relabel } from '../../ui/icons.ts'

type Controls = {
  desk: CutDesk
  story: () => Story
  range: (range: HTMLInputElement) => void
}

export function storyEditor(api: Controls) {
  const get = (id: string) => document.getElementById(id)!
  const button = (id: string) => get(id) as HTMLButtonElement
  const input = (id: string) => get('marker-' + id) as HTMLInputElement
  const select = (id: string) => get('marker-' + id) as HTMLSelectElement
  const panel = get('story-editor')
  let cues: Cue[] = []
  let index = -1
  let shown = 0
  const { desk } = api
  // Every control applies to all the shots chosen on the timeline.
  const patch = (change: Partial<Marker>, which = desk.chosen()) => desk.set(change, which)
  const numeric = ['at', 'seconds', 'pause'] as const
  const choices = ['reaction', 'gaze', 'gesture', 'ears', 'chirp'] as const
  const beats = () => cues[index]?.acting ?? []
  const selected = () => Math.max(0, select('beat').selectedIndex)
  function showBeat(which: number) {
    const list = beats()
    get('beat-count').textContent = list.length ? ' · ' + list.length : ''
    button('beat-add').disabled = list.length >= maxBeats
    button('beat-remove').disabled = !list.length
    get('beat-controls').hidden = !list.length
    select('beat').replaceChildren(...list.map((b, i) => new Option((i + 1) + ' · ' + b.at + '%', String(i))))
    if (!list.length) return
    select('beat').selectedIndex = Math.min(which, list.length - 1)
    const beat = list[selected()]
    for (const key of numeric) input(key).valueAsNumber = beat[key]
    for (const key of choices) select(key).value = beat[key]
  }
  function commitBeats(list: Beat[], which: number) {
    const target = list[which]
    list.sort((a, b) => a.at - b.at)
    if (!validBeats(list)) return showBeat(selected())
    patch({ acting: list.length ? list : undefined }, [index])
    showBeat(target ? list.indexOf(target) : 0)
  }
  select('beat').onchange = () => showBeat(selected())
  button('beat-add').onclick = () => {
    const cue = cues[index]
    let at = Math.min(99, Math.round(100 * (desk.position - cue.start) / (cue.end - cue.start)))
    if (beats().length >= maxBeats) return
    while (beats().some(b => b.at === at)) at = (at + 25) % 100
    commitBeats([...beats(), { at, seconds: 1, pause: 0, reaction: 'auto', gesture: 'inspect',
      gaze: 'scan', ears: 'auto', chirp: 'none' }], beats().length)
  }
  button('beat-remove').onclick = () => commitBeats(beats().filter((_, i) => i !== selected()), 0)
  function changeBeat(change: Partial<Beat>) {
    commitBeats(beats().map((b, i) => i === selected() ? { ...b, ...change } : b), selected())
  }
  for (const key of numeric) input(key).onchange = () => changeBeat({ [key]: input(key).valueAsNumber })
  for (const key of choices) select(key).onchange = () => changeBeat({ [key]: select(key).value })
  button('marker-prev').onclick = () => desk.step(-1)
  button('marker-next').onclick = () => desk.step(1)
  button('marker-add').onclick = desk.cut
  button('marker-delete').onclick = desk.merge
  button('marker-out').onclick = () => desk.out()
  button('marker-thin').onclick = desk.thin
  button('story-reset').onclick = desk.reset
  button('marker-reset').onclick = desk.resetShots
  input('start').onchange = () => {
    const value = input('start').valueAsNumber / desk.duration
    if (!Number.isFinite(value)) return void (input('start').value = (cues[index].start * desk.duration).toFixed(2))
    const list = desk.retime(index, value)
    desk.commit(list, list[index].start)
  }
  const angle = (name: Angle) => patch({ name, insert: undefined, continuous: undefined })
  select('pip').onchange = () => patch({ pip: select('pip').value as Marker['pip'] })
  select('move').onchange = () => patch({ move: (select('move').value || undefined) as Move | undefined })
  select('blend').onchange = () => patch(select('blend').value === 'story'
    ? { continuous: true, blend: undefined, move: undefined }
    : { blend: Number(select('blend').value) })
  select('stop').onchange = () => patch({ stop: Number(select('stop').value) })
  select('speed').onchange = () => patch({ speed: select('speed').value === 'auto' ? undefined : Number(select('speed').value) })
  select('hue').onchange = () => patch({ hue: Number(select('hue').value) || undefined })
  function range(key: string) {
    const field = input(key)
    api.range(field)
    field.previousElementSibling!.textContent = field.value + (key === 'orbit' ? '°' : '%')
  }
  for (const key of ['zoom', 'orbit', 'volume', 'brightness']) input(key).oninput = () => range(key)
  input('zoom').onchange = () => patch({ zoom: input('zoom').valueAsNumber / 100 })
  input('volume').onchange = () => patch({ volume: input('volume').valueAsNumber / 100 })
  input('brightness').onchange = () => patch({ brightness: input('brightness').valueAsNumber / 100 })
  input('orbit').onchange = () => patch({ orbit: input('orbit').valueAsNumber })

  let pictured = ''
  function showAngles() {
    const shot = desk.shots[index]
    if (!shot || panel.offsetParent === null) return
    desk.frames.forget(true)
    const names = anglesFor(shot, desk.generated, !select('pip').disabled)
    const tiles = angleTiles(desk, index, names, angle)
    // Rebuild only as pictures arrive, so a press is never lost.
    const now = JSON.stringify([index, names, shot.name, tiles.map(t => !!(t.firstChild as HTMLElement).style.backgroundImage), desk.picked.length])
    if (now === pictured) return
    pictured = now
    get('marker-angles').replaceChildren(...tiles)
  }
  function show(shots: Cue[] | undefined, current: number) {
    panel.hidden = get('cut-summary').hidden = !shots
    if (!shots) {
      cues = []
      index = -1
      return
    }
    const changed = shots !== cues
    cues = shots
    const cue = cues[current], many = desk.picked.length
    button('marker-add').disabled = Math.min(desk.position - cue.start, cue.end - desk.position) < desk.gap
    if (!changed && index === current && many === shown) return
    index = current
    shown = many
    pictured = ''
    const { attention, markers } = api.story()
    get('story-source').textContent = markers ? 'Edited' : attention ? 'AI guided' : 'Automatic'
    const length = desk.clock.screenAt(cue.end) - desk.clock.screenAt(cue.start)
    get('marker-label').textContent = many ? many + ' shots selected'
      : [index + 1 + ' / ' + cues.length, labelOf(cue), seconds(length)].join(' · ')
    get('marker-label').title = (cue.tool && tools[cue.tool]) ?? ''
    button('marker-prev').disabled = !index
    button('marker-next').disabled = index === cues.length - 1
    button('marker-delete').disabled = cues.length < 2 || !index && !many
    button('marker-out').disabled = cues.length < 2
    button('marker-thin').hidden = !many
    button('marker-reset').disabled = !markers
    if (markers) relabel(button('story-reset'), RotateCcw, 'Reset cut')
    else relabel(button('story-reset'), RefreshCw, 'New cut')
    button('story-reset').title = markers ? 'Discard your edits to the shots' : 'Cut the film another way'
    button('story-reset').disabled =
      !markers &&
      (shots.at(-2)?.name === 'Pour' || !shots.some((s) => ['Artwork', 'Wide', 'Detail', 'Side', 'Arm'].includes(s.name)))
    input('start').disabled = !index || !!many
    select('blend').disabled = !index && !many
    panel.querySelector<HTMLElement>('.pip-performance')!.hidden = !!many
    input('start').value = (cue.start * desk.duration).toFixed(2)
    showBeat(0)
    select('pip').value = cue.pip ?? 'auto'
    select('move').value = cue.move ?? ''
    select('blend').options[0].hidden = !cue.continuous
    select('blend').value = followsStory(cue) ? 'story' : String(cue.blend ?? 0)
    select('stop').value = String(cue.stop ?? 0)
    input('zoom').value = String((cue.zoom ?? 1) * 100)
    input('orbit').value = String(cue.orbit ?? 0)
    select('speed').options[0].hidden = !cue.adaptive
    select('speed').value = String(cue.speed ?? (cue.adaptive ? 'auto' : 1))
    select('hue').value = String(cue.hue ?? '')
    for (const key of ['volume', 'brightness'] as const) {
      input(key).value = String((cue[key] ?? 1) * 100)
      range(key)
    }
    range('zoom')
    range('orbit')
  }
  return {
    show,
    showAngles,
    beat(which: number) {
      if (!beats()[which]) return
      get('story-editor').querySelector<HTMLDetailsElement>('.pip-performance')!.open = true
      showBeat(which)
    },
  }
}

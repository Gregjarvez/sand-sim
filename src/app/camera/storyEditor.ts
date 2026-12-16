import { RefreshCw, RotateCcw } from 'lucide'
import { sliceBeats, validBeats, type Beat } from '../../robot/acting.ts'
import { tools } from '../../tools/changer.ts'
import { relabel } from '../../ui/icons.ts'
import { clamp } from '../../robot/pivot.ts'
import { followsStory, type Angle, type Cue, type Marker, type Move, type Story } from '../../story/story.ts'

type Controls = {
  story: () => Story
  generated: () => Marker[] | undefined
  duration: () => number
  toTrack: (p: number) => number
  fromTrack: (p: number) => number
  position: () => number
  jump: (start: number) => void
  commit: (markers: Marker[] | undefined, position: number, variation?: number) => void
  range: (range: HTMLInputElement) => void
}

export function storyEditor(api: Controls) {
  const get = (id: string) => document.getElementById(id)!
  const button = (id: string) => get(id) as HTMLButtonElement
  const input = (id: string) => get('marker-' + id) as HTMLInputElement
  const select = (id: string) => get('marker-' + id) as HTMLSelectElement
  const track = get('shot-marks')
  const panel = get('story-editor')
  let cues: Cue[] = []
  let index = -1
  const gap = () => Math.min(0.1 / api.duration(), 0.01)
  const markers = (): Marker[] =>
    cues.map((cue) => {
      const marker: Marker & { end?: number } = { ...cue }
      delete marker.end
      return marker
    })
  function patch(change: Partial<Marker>, at = api.position()) {
    const list = markers()
    list[index] = { ...list[index], ...change }
    api.commit(list, at)
  }
  const numeric = ['at', 'seconds', 'pause'] as const
  const choices = ['reaction', 'gaze', 'gesture', 'ears', 'chirp'] as const
  const beats = () => cues[index]?.acting ?? []
  const selected = () => Math.max(0, select('beat').selectedIndex)
  function showBeat(which: number) {
    const list = beats()
    get('beat-count').textContent = list.length ? ' · ' + list.length : ''
    button('beat-add').disabled = list.length >= 4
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
    patch({ acting: list.length ? list : undefined })
    showBeat(target ? list.indexOf(target) : 0)
  }
  select('beat').onchange = () => showBeat(selected())
  button('beat-add').onclick = () => {
    const cue = cues[index]
    let at = Math.min(99, Math.round(100 * (api.position() - cue.start) / (cue.end - cue.start)))
    if (beats().length >= 4) return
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
  function bounds(i: number) {
    const room = Math.min(gap(), (cues[i].end - cues[i - 1].start) / 3)
    return [cues[i - 1].start + room, cues[i].end - room]
  }
  function retime(i: number, value: number) {
    const [lo, hi] = bounds(i)
    const start = clamp(value, lo, hi)
    const list = markers()
    list[i].start = start
    api.commit(list, start)
  }
  button('marker-prev').onclick = () => api.jump(cues[index - 1].start)
  button('marker-next').onclick = () => api.jump(cues[index + 1].start)
  button('marker-add').onclick = () => {
    const list = markers()
    const start = api.position()
    const name = cues[index].name === 'Detail' ? 'Artwork' : 'Detail'
    const cue = cues[index]
    const fraction = (start - cue.start) / (cue.end - cue.start)
    list[index].acting = sliceBeats(cue.acting, 0, fraction)
    list.splice(index + 1, 0, { name, start, tool: cue.tool, adaptive: cue.adaptive, acting: sliceBeats(cue.acting, fraction, 1) })
    api.commit(list, start)
  }
  button('marker-delete').onclick = () => {
    const list = markers()
    list.splice(index, 1)
    api.commit(list, api.position())
  }
  button('story-reset').onclick = () => {
    const { markers, variation = 0 } = api.story()
    api.commit(undefined, api.position(), markers ? variation : variation + 1)
  }
  button('marker-reset').onclick = () => {
    const list = markers()
    const start = list[index].start
    const original = api.generated()?.findLast((m) => m.start <= start)
    if (original) list[index] = { ...original, start }
    api.commit(list, api.position())
  }
  input('start').onchange = () => {
    if (Number.isFinite(input('start').valueAsNumber)) retime(index, input('start').valueAsNumber / api.duration())
    else input('start').value = (cues[index].start * api.duration()).toFixed(2)
  }
  select('angle').onchange = () => patch({ name: select('angle').value as Angle, insert: undefined, continuous: undefined })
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

  function handle(i: number) {
    const cue = cues[i]
    const mark = document.createElement('button')
    mark.className = 'story-mark'
    mark.style.left = api.toTrack(cue.start) * 100 + '%'
    mark.style.width = (api.toTrack(cue.end) - api.toTrack(cue.start)) * 100 + '%'
    const label = document.createElement('span')
    label.textContent = cue.name
    mark.append(label)
    mark.title = (cue.insert ?? cue.name) + ' · ' + (cue.start * api.duration()).toFixed(2) + 's'
    mark.setAttribute('aria-label', mark.title)
    mark.onclick = () => api.jump(cue.start)
    if (i)
      mark.onpointerdown = (e) => {
        if (e.button !== 0) return
        const origin = e.clientX
        const width = track.getBoundingClientRect().width
        const [lo, hi] = bounds(i)
        mark.setPointerCapture(e.pointerId)
        let next = cue.start
        mark.onpointermove = (ev) => {
          if (Math.abs(ev.clientX - origin) < 3 && next === cue.start) return
          next = clamp(api.fromTrack(api.toTrack(cue.start) + (ev.clientX - origin) / width), lo, hi)
          mark.classList.add('moving')
          mark.style.left = api.toTrack(next) * 100 + '%'
          label.textContent = (next * api.duration()).toFixed(2) + 's'
        }
        mark.onlostpointercapture = () => {
          mark.onpointermove = null
          mark.classList.remove('moving')
          mark.style.left = api.toTrack(cue.start) * 100 + '%'
          label.textContent = cue.name
          if (next !== cue.start && track.contains(mark)) {
            mark.onclick = null
            retime(i, next)
          }
        }
        mark.onpointercancel = () => {
          next = cue.start
        }
      }
    return mark
  }

  return (shots: Cue[] | undefined, current: number) => {
    panel.hidden = !shots
    if (!shots) {
      cues = []
      index = -1
      return
    }
    if (shots !== cues) {
      cues = shots
      index = -1
      track.replaceChildren(...shots.map((_, i) => handle(i)))
    }
    const cue = cues[current]
    button('marker-add').disabled = Math.min(api.position() - cue.start, cue.end - api.position()) < gap()
    if (index === current) return
    index = current
    const { attention, markers } = api.story()
    get('story-source').textContent = markers ? 'Edited' : attention ? 'AI guided' : 'Automatic'
    get('marker-label').textContent = [index + 1 + ' / ' + cues.length, cue.insert ?? (cue.tool && tools[cue.tool])]
      .filter(Boolean)
      .join(' · ')
    button('marker-prev').disabled = !index
    button('marker-next').disabled = index === cues.length - 1
    button('marker-delete').disabled = !index
    button('marker-reset').disabled = !markers
    if (markers) relabel(button('story-reset'), RotateCcw, 'Reset cut')
    else relabel(button('story-reset'), RefreshCw, 'New cut')
    button('story-reset').title = markers ? 'Discard your edits to the shots' : 'Cut the film another way'
    button('story-reset').disabled =
      !markers &&
      (shots.at(-2)?.name === 'Pour' || !shots.some((s) => ['Artwork', 'Wide', 'Detail', 'Side', 'Arm'].includes(s.name)))
    input('start').disabled = select('blend').disabled = !index
    input('start').value = (cue.start * api.duration()).toFixed(2)
    for (const option of select('angle').options) {
      option.disabled =
        option.value === 'Tool'
          ? !cue.tool
          : option.value === 'Mica'
            ? select('pip').disabled
            : ['Pickup', 'Pour'].includes(option.value) && !api.generated()?.some((m) => m.name === option.value)
    }
    select('angle').value = cue.name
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
}

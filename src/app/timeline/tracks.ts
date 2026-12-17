import { Scissors } from 'lucide'
import type { CutDesk, DeskScene } from '../../cut/desk.ts'
import { drag, el } from '../../cut/elements.ts'
import { hueColour, seconds, tc } from '../../cut/look.ts'
import { maxBeats } from '../../robot/acting.ts'
import { clamp } from '../../robot/pivot.ts'
import { reactions } from '../../robot/scout.ts'
import { kindOf, labelOf } from '../../story/cut.ts'
import type { Cue, Marker } from '../../story/story.ts'
import type { FilmScore } from '../../tools/film.ts'
import { icon } from '../../ui/icons.ts'

// How far the tool travels in each half second of drawing, and what it does.
type Activity = { travel: Float32Array; pours: Uint8Array; rests: number[]; most: number }
const activities = new WeakMap<FilmScore['samples'], Activity>()
const bin = 0.5
function activityOf({ samples, firstContact, duration }: FilmScore) {
  let found = activities.get(samples)
  if (found) return found
  const travel = new Float32Array(Math.ceil(duration / bin) + 1), pours = new Uint8Array(travel.length)
  const rests: number[] = []
  samples.forEach((s, i) => {
    const next = samples[i + 1]
    if (!next) return
    const n = Math.floor((firstContact + s.t) / bin)
    if (next.start || s.handful !== next.handful) {
      if (next.t - s.t > 0.35) rests.push((firstContact + (s.t + next.t) / 2) / duration)
      return
    }
    travel[n] += Math.hypot(next.x - s.x, next.y - s.y)
    pours[n] = s.action === 'lift' ? 2 : s.action === 'pour' ? 1 : 3
  })
  const busy = travel.filter(Boolean).sort()
  found = { travel, pours, rests, most: busy[Math.floor(busy.length * 0.97)] ?? 1 }
  activities.set(samples, found)
  return found
}

type Options = {
  // The shot controls, for a beat chosen on the timeline.
  beat: (index: number, beat?: number) => void
  playing: () => boolean
  // A scene chosen on the timeline brings its controls forward.
  scene: (scene: DeskScene) => void
}

// Every layer of the film on one clock, at any zoom.
export function tracks(dock: HTMLElement, desk: CutDesk, options: Options) {
  const lane = (name: string) => dock.querySelector<HTMLElement>('.lane.' + name)!
  const [over, ruler, sceneLane, camera, mica, sand] = ['over', 'ruler', 'scenes', 'camera', 'mica', 'sand'].map(lane)
  const strip = over.querySelector<HTMLElement>('.strip')!
  const lens = over.querySelector<HTMLElement>('.lens')!
  const head = dock.querySelector<HTMLElement>('.head-line')!
  const tip = dock.querySelector<HTMLElement>('.tip')!
  const zoom = dock.querySelector<HTMLInputElement>('#track-zoom')!
  const canvas = sand.querySelector('canvas')!
  const most = 140
  let pps = 0, x = 0, wide = 1000, opened = false
  // The scale that last showed the whole film. It keeps doing so as edits
  // change the length of the film or the window its width.
  let whole = 0

  const total = () => desk.clock.seconds
  const fit = () => wide / Math.max(1, total())
  const at = (p: number) => desk.clock.screenAt(p)
  const X = (t: number) => t * pps - x
  const seen = (a: number, b: number) => X(b) > -20 && X(a) < wide + 20
  const local = (event: MouseEvent) => event.clientX - camera.getBoundingClientRect().left
  const timeAt = (event: MouseEvent) => clamp((local(event) + x) / pps, 0, total())
  const bound = () => {
    pps = clamp(pps, fit(), Math.max(fit(), most))
    x = clamp(x, 0, Math.max(0, total() * pps - wide))
  }
  function zoomTo(next: number, anchor = desk.playhead, px = clamp(X(anchor), 0, wide)) {
    pps = next
    bound()
    x = anchor * pps - px
    bound()
    draw()
  }
  function showScene(scene = sceneAt(desk.position)) {
    if (!scene) return showFilm()
    const from = at(scene.start), to = at(scene.until)
    pps = (wide - 24) / Math.max(1, to - from)
    x = from * pps - 12
    bound()
    draw()
  }
  function showFilm() {
    pps = 0
    x = 0
    draw()
  }
  const sceneAt = (p: number) => desk.scenes.find(s => p < s.until) ?? desk.scenes.at(-1)

  function picture(index: number, p?: number) {
    const source = desk.frames.picture(desk.shots, index, p)
    const image = el('i', 'pic')
    if (source) image.style.backgroundImage = `url(${source})`
    return image
  }
  function drawOver() {
    const { shots } = desk
    const k = wide / total(), w = desk.frames.tall ? 15 : 46
    const list = desk.scenes.length ? desk.scenes.filter(s => !s.off).map(s => ({ from: s.start, to: s.until, own: s.shots }))
      : [{ from: 0, to: 1, own: shots.map((_, i) => i) }]
    const parts = list.map(({ from, to, own }, n) => {
      const a = at(from) * k, b = at(to) * k
      const block = el('div', 'ov', { left: a + 'px', width: Math.max(2, b - a - (n < list.length - 1 ? 2 : 0)) + 'px' })
      // Artwork frames only, so the strip shows how each picture grows.
      const art = own.filter(i => !shots[i].out && ['art', 'reveal'].includes(kindOf(shots[i].name)))
      const count = Math.ceil((b - a) / w)
      for (let i = 0; i < count && art.length; i++) {
        const p = desk.clock.sourceAt(Math.min(at(to) - 0.2, at(from) + (i + 0.5) / count * (at(to) - at(from))))
        block.append(picture(art.reduce((best, j) => Math.abs(shots[j].start - p) < Math.abs(shots[best].start - p) ? j : best, art[0]), p))
      }
      return block
    })
    const ticks = new Set([...desk.changes.map(c => c.at), ...desk.picked.map(i => shots[i].start)])
    strip.replaceChildren(...parts, ...[...ticks].map(p => el('i', 'tick', { left: at(p) * k + 'px' })))
  }
  function drawRuler() {
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300].find(s => s * pps >= 64) ?? 600
    const marks = []
    for (let t = Math.floor(x / pps / step) * step; X(t) < wide; t += step)
      marks.push(el('span', '', { left: X(t) + 'px' }, tc(t)))
    ruler.replaceChildren(...marks)
  }
  function drawScenes() {
    const list = desk.scenes
    sceneLane.replaceChildren(...list.flatMap(scene => {
      const from = at(scene.start), to = at(scene.until)
      if (scene.off) {
        const back = el('button', 'scar', { left: clamp(X(from), 9, wide - 9) + 'px' }, icon(Scissors))
        back.title = scene.title + ' is left out. Put it back'
        back.setAttribute('aria-label', back.title)
        back.onclick = () => desk.out(scene.shots, false)
        return [back]
      }
      if (!seen(from, to)) return []
      const w = (to - from) * pps
      const holdStart = Math.max(from, Math.min(to, at(scene.from)))
      const block = el('button', 'sc', { left: X(from) + 'px', width: Math.max(2, w - 1) + 'px' })
      block.dataset.scene = String(scene.n)
      const inside = el('span', 'in', { left: Math.max(0, -X(from)) + 'px' })
      const reveal = scene.shots.findLast(i => !desk.shots[i].out && ['Reveal', 'Artwork'].includes(desk.shots[i].name))
      if (w > 80 && reveal !== undefined) inside.append(picture(reveal, scene.reveal))
      inside.append(el('b', '', {}, scene.n + 1 + ' · ' + scene.title), el('span', 'mono', {}, tc(to - from)))
      block.append(inside)
      block.title = scene.title + ' · ' + tc(to - from)
      const hw = clamp((to - holdStart) * pps, 8, Math.max(8, w / 2))
      const hold = el('button', 'hold', { left: X(to) - hw - 1 + 'px', width: hw + 'px' },
        hw > 60 ? 'Hold ' + scene.hold + 's' : hw > 22 ? scene.hold + 's' : '')
      hold.dataset.hold = String(scene.n)
      hold.title = 'Hold ' + scene.hold + 's. Drag to change'
      hold.setAttribute('aria-label', scene.title + ' holds ' + scene.hold + ' seconds')
      return [block, hold]
    }))
  }
  const title = (shot: Cue) => labelOf(shot) + ' · ' + seconds(at(shot.end) - at(shot.start))
  function drawCamera() {
    const { shots } = desk
    const active = desk.active(), picked = new Set(desk.picked)
    const changed = new Set(desk.changes.map(c => c.now?.start))
    const fw = desk.frames.tall ? 33 : 103
    const nodes: Node[] = []
    shots.forEach((shot, i) => {
      const from = at(shot.start), to = at(shot.end)
      if (shot.out) {
        if (!seen(from, from)) return
        const back = el('button', 'scar', { left: X(from) + 'px' }, icon(Scissors))
        back.title = seconds((shot.end - shot.start) * desk.duration) + ' cut out. Put it back'
        back.setAttribute('aria-label', back.title)
        back.onclick = () => desk.out([i], false)
        return nodes.push(back)
      }
      if (!seen(from, to)) return
      const w = (to - from) * pps, left = X(from), kind = kindOf(shot.name)
      const clip = el('button', 'clip k-' + kind, { left: left + 'px', width: w + 'px' })
      clip.dataset.shot = String(i)
      clip.title = title(shot)
      clip.setAttribute('aria-label', labelOf(shot) + ' shot at ' + tc(from))
      if (i === active) clip.setAttribute('aria-current', 'true')
      else clip.tabIndex = -1
      clip.classList.toggle('on', picked.has(i) || (!picked.size && i === active))
      clip.classList.toggle('edited', changed.has(shot.start))
      if (w >= (kind === 'art' || kind === 'reveal' ? 6 : 24)) {
        clip.classList.add('pictured')
        for (let n = Math.max(0, Math.floor(-left / fw)); n * fw < Math.min(w, wide - left); n++) {
          const p = desk.clock.sourceAt(from + Math.min(w - 2, (n + 0.5) * fw) / pps)
          const image = picture(i, clamp(p, shot.start, shot.end))
          image.style.left = w <= fw ? (w - fw) / 2 + 'px' : n * fw + 'px'
          clip.append(image)
        }
      }
      if (shot.hue) clip.append(el('u', '', { background: hueColour(shot.hue) }))
      const label = el('span', 'lb', { paddingLeft: 5 + Math.max(0, -left) + 'px' }, w > 34 ? labelOf(shot) : '')
      if (w > 110) label.append(el('span', 'mono', {}, seconds(to - from)))
      if (shot.speed && w > 150) label.append(el('span', 'mono', {}, shot.speed + '×'))
      clip.append(label)
      nodes.push(clip)
      if (shots[i + 1] && !shots[i + 1].out && (w > 14 || i === active || i + 1 === active)) {
        const edge = el('span', 'edge', { left: X(to) + 'px' })
        edge.dataset.cut = String(i + 1)
        nodes.push(edge)
      }
    })
    const focused = camera.querySelector(':focus-visible')
    camera.replaceChildren(...nodes)
    if (focused) camera.querySelector<HTMLElement>('[aria-current]')?.focus()
  }
  function drawMica() {
    mica.replaceChildren(...desk.shots.flatMap((shot, i) => {
      const from = at(shot.start), to = at(shot.end)
      if (shot.out || !seen(from, to)) return []
      const nodes = []
      if (shot.name === 'Mica') {
        const w = (to - from) * pps - 1
        const portrait = el('button', 'beat', { left: X(from) + 'px', width: Math.max(4, w) + 'px' }, w > 60 ? labelOf(shot) : '')
        portrait.dataset.shot = String(i)
        portrait.title = title(shot)
        nodes.push(portrait)
      }
      shot.acting?.forEach((beat, n) => {
        const start = at(shot.start + (shot.end - shot.start) * beat.at / 100)
        const w = Math.max(14, Math.max(beat.seconds, beat.pause) * pps)
        const chip = el('button', 'beat acted', { left: X(start) + 'px', width: w + 'px' }, w > 64 ? reactions[beat.reaction] : '')
        chip.dataset.beat = i + ':' + n
        chip.title = reactions[beat.reaction] + '. Drag to move'
        nodes.push(chip)
      })
      return nodes
    }))
  }
  function drawSand() {
    const h = sand.clientHeight, ratio = devicePixelRatio
    if (!h) return
    canvas.width = Math.round(wide * ratio)
    canvas.height = Math.round(h * ratio)
    const c = canvas.getContext('2d')!, style = getComputedStyle(dock)
    const colour = (name: string) => style.getPropertyValue(name).trim()
    const tones = [colour('--track'), colour('--accent'), colour('--muted'), colour('--text')]
    const { travel, pours, most } = activityOf(desk.score)
    const chosen = new Set(desk.chosen())
    c.scale(ratio, ratio)
    desk.shots.forEach((shot, i) => {
      const from = at(shot.start), to = at(shot.end), volume = shot.volume ?? 1
      if (shot.out || !seen(from, to)) return
      const x0 = Math.max(0, X(from)), x1 = Math.min(wide, X(to))
      c.globalAlpha = 0.75
      for (let px = Math.ceil(x0 / 3) * 3; px < x1; px += 3) {
        const n = clamp(Math.floor(desk.clock.sourceAt((px + x) / pps) * desk.duration / bin), 0, travel.length - 1)
        const tall = Math.max(1, Math.min(1, travel[n] / most) ** 0.7 * (h - 10) * volume)
        c.fillStyle = tones[travel[n] ? pours[n] : 0]
        c.fillRect(px, h - 3 - tall, 2, tall)
      }
      c.globalAlpha = 1
      const on = chosen.has(i)
      c.fillStyle = on ? colour('--accent') : colour('--line-strong')
      c.fillRect(x0, 4 + (1 - volume) * (h - 10), x1 - x0 - 1, on ? 2 : 1)
    })
  }
  function drawHead() {
    const px = X(desk.playhead)
    head.hidden = px < -1 || px > wide + 1
    head.style.transform = `translateX(${px}px)`
  }
  function drawLens() {
    const k = wide / total()
    lens.style.left = x / pps * k + 'px'
    lens.style.width = Math.min(wide, wide / pps * k) + 'px'
    lens.hidden = wide / pps >= total() - 0.5 || !camera.clientHeight
  }
  function draw() {
    if (!dock.classList.contains('desk') || !desk.shots.length) return
    wide = over.clientWidth || wide
    if (!opened) {
      // Open on the scene at hand, or on the whole of a short film.
      opened = true
      pps = 0
      if (desk.scenes.length > 1 && camera.clientHeight) return showScene()
    }
    if (!pps || pps === whole) pps = fit()
    bound()
    whole = pps <= fit() * 1.001 ? pps : 0
    desk.frames.forget()
    // The overview only changes with the cut or as its pictures arrive.
    drawOver()
    if (camera.clientHeight) {
      drawRuler()
      if (sceneLane.clientHeight) drawScenes()
      drawCamera()
      drawMica()
      drawSand()
    }
    drawLens()
    const value = fit() >= most ? 0 : 100 * Math.log(pps / fit()) / Math.log(most / fit())
    zoom.value = String(value)
    zoom.style.setProperty('--v', value + '%')
    drawHead()
  }
  let frame = 0
  const later = () => { frame ||= requestAnimationFrame(() => { frame = 0; draw() }) }

  function say(event?: MouseEvent, text = '') {
    tip.hidden = !event
    if (!event) return
    const box = dock.getBoundingClientRect()
    tip.textContent = text
    tip.style.left = clamp(event.clientX - box.left, 70, box.width - 70) + 'px'
    tip.style.top = Math.max(26, event.clientY - box.top - 14) + 'px'
  }
  dock.addEventListener('wheel', event => {
    if (!(event.target as Element).closest('.lane')) return
    event.preventDefault()
    if (event.ctrlKey || event.metaKey) return zoomTo(pps * Math.exp(-event.deltaY * 0.008), timeAt(event), local(event))
    x += Math.abs(event.deltaX) > Math.abs(event.deltaY) ? event.deltaX : event.deltaY
    later()
  }, { passive: false })
  zoom.oninput = () => zoomTo(fit() * Math.pow(most / fit(), zoom.valueAsNumber / 100))
  ruler.onpointerdown = event => {
    if (event.button) return
    desk.seek(timeAt(event))
    drag(next => desk.seek(timeAt(next)), () => {})
  }
  lens.onpointerdown = event => {
    if (event.button) return
    event.preventDefault()
    const k = total() / wide, origin = local(event) * k, left = x / pps, span = wide / pps
    const edge = (event.target as HTMLElement).dataset.edge
    drag(next => {
      const t = clamp(local(next) * k, 0, total())
      if (!edge) x = (left + t - origin) * pps
      else {
        const a = edge === 'l' ? Math.min(t, left + span - 2) : left
        const b = edge === 'r' ? Math.max(t, left + 2) : left + span
        pps = wide / (b - a)
        x = a * pps
      }
      later()
    }, () => {})
  }
  // Clicking the film beside the window brings the window there.
  strip.onpointerdown = event => {
    if (event.button) return
    const t = local(event) * total() / wide
    desk.seek(t)
    if (pps > fit() * 1.01) { x = t * pps - wide / 2; later() }
  }
  let dragged = false
  sceneLane.onpointerdown = event => {
    const target = (event.target as Element).closest<HTMLElement>('[data-hold]')
    dragged = false
    if (event.button || !target) return
    event.preventDefault()
    const scene = desk.scenes[Number(target.dataset.hold)]
    const origin = event.clientX, width = target.offsetWidth, left = target.offsetLeft
    let hold = scene.hold
    drag(next => {
      const dx = next.clientX - origin
      if (!dragged && Math.abs(dx) < 3) return
      dragged = true
      hold = clamp(Math.round(scene.hold - dx / pps), 1, 12)
      const w = Math.max(8, width + (hold - scene.hold) * pps)
      target.style.width = w + 'px'
      target.style.left = left + width - w + 'px'
      say(next, 'Hold ' + hold + 's')
    }, (_, cancelled) => {
      say()
      if (!cancelled && hold !== scene.hold) desk.hold(scene, hold)
      else draw()
    })
  }
  sceneLane.onclick = event => {
    const n = (event.target as Element).closest<HTMLElement>('[data-scene], [data-hold]')
    if (!n || dragged) return
    const scene = desk.scenes[Number(n.dataset.scene ?? n.dataset.hold)]
    if (event.detail && n.dataset.scene) desk.seek(timeAt(event))
    else desk.seek(at(scene.reveal))
    options.scene(scene)
  }
  sceneLane.ondblclick = event => {
    const n = (event.target as Element).closest<HTMLElement>('[data-scene]')?.dataset.scene
    if (n) showScene(desk.scenes[Number(n)])
  }
  camera.onpointerdown = event => {
    const edge = (event.target as Element).closest<HTMLElement>('[data-cut]')
    dragged = false
    if (event.button || !edge) return
    event.preventDefault()
    const i = Number(edge.dataset.cut), original = desk.shots
    const { start } = original[i], clock = desk.clock
    const origin = event.clientX, from = clock.screenAt(start)
    const stops = [desk.position, ...activityOf(desk.score).rests]
    let list: Marker[] | undefined
    drag(next => {
      const dx = next.clientX - origin
      if (!dragged && Math.abs(dx) < 3) return
      dragged = true
      let p = clock.sourceAt(clamp(from + dx / pps, 0, clock.seconds))
      // Settle on the playhead or where the tool lifts. Option places freely.
      const near = stops.reduce((best, s) => Math.abs(s - p) < Math.abs(best - p) ? s : best, Infinity)
      const snapped = !next.altKey && Math.abs(near - p) * desk.duration * pps < 7
      if (snapped) p = near
      list = desk.retime(i, p)
      const draft = desk.draft(list)!
      drawCamera()
      drawMica()
      drawSand()
      camera.querySelector(`[data-cut="${i}"]`)?.classList.add('moving')
      const length = (n: number) => seconds(draft.clock.screenAt(draft.shots[n].end) - draft.clock.screenAt(draft.shots[n].start))
      say(next, length(i - 1) + '  |  ' + length(i) + (snapped ? near === stops[0] ? '  playhead' : '  tool lifted' : ''))
    }, (_, cancelled) => {
      say()
      desk.draft()
      if (list && !cancelled && list[i].start !== start) desk.commit(list, list[i].start)
      else draw()
    })
  }
  camera.onclick = event => {
    const n = (event.target as Element).closest<HTMLElement>('[data-shot]')?.dataset.shot
    if (n === undefined || dragged) return
    const i = Number(n), { picked } = desk, active = desk.active()
    if (event.shiftKey) {
      const from = Math.min(i, picked[0] ?? active), to = Math.max(i, picked.length ? picked.at(-1)! : active)
      return desk.pick(desk.shots.flatMap((s, k) => k >= from && k <= to && !s.out ? [k] : []))
    }
    if (event.metaKey || event.ctrlKey) {
      const set = new Set(picked.length ? picked : [active])
      if (!set.delete(i)) set.add(i)
      return desk.pick([...set])
    }
    desk.pick([])
    const { start, end } = desk.shots[i]
    if (event.detail) desk.seek(clamp(timeAt(event), at(start) + 0.001, Math.max(at(start) + 0.001, at(end) - 0.01)))
    else desk.goto(i)
    options.beat(i)
  }
  camera.ondblclick = event => {
    const n = (event.target as Element).closest<HTMLElement>('[data-shot]')?.dataset.shot
    if (n === undefined) return
    const { start, end } = desk.shots[Number(n)]
    pps = wide * 0.6 / Math.max(0.5, at(end) - at(start))
    bound()
    x = (at(start) + at(end)) / 2 * pps - wide / 2
    draw()
  }
  mica.onpointerdown = event => {
    const id = (event.target as Element).closest<HTMLElement>('[data-beat]')?.dataset.beat
    dragged = false
    if (event.button || !id) return
    event.preventDefault()
    const [i, n] = id.split(':').map(Number), shot = desk.shots[i], beat = shot.acting![n]
    const others = shot.acting!.filter(b => b !== beat)
    const origin = event.clientX, from = at(shot.start + (shot.end - shot.start) * beat.at / 100), clock = desk.clock
    let to = beat.at
    drag(next => {
      if (!dragged && Math.abs(next.clientX - origin) < 3) return
      dragged = true
      const p = clock.sourceAt(clamp(from + (next.clientX - origin) / pps, 0, clock.seconds))
      to = clamp(100 * (p - shot.start) / (shot.end - shot.start), 0, 98)
      const chip = mica.querySelector<HTMLElement>(`[data-beat="${id}"]`)
      if (chip) chip.style.left = X(clock.screenAt(shot.start + (shot.end - shot.start) * to / 100)) + 'px'
      say(next, tc(clock.screenAt(shot.start + (shot.end - shot.start) * to / 100)))
    }, (_, cancelled) => {
      say()
      while (others.some(b => b.at === to)) to += 0.1
      if (!cancelled && to !== beat.at) {
        const acting = [...others, { ...beat, at: to }].sort((a, b) => a.at - b.at)
        desk.set({ acting }, [i])
        options.beat(i, acting.findIndex(b => b.at === to))
      } else {
        draw()
        if (!cancelled) { desk.goto(i); options.beat(i, n) }
      }
    })
  }
  mica.onclick = event => {
    const target = event.target as Element
    if (dragged || target.closest('[data-beat]')) return
    const n = target.closest<HTMLElement>('[data-shot]')?.dataset.shot
    if (n !== undefined) return desk.goto(Number(n))
    // Empty space adds a beat there.
    const t = timeAt(event), p = desk.clock.sourceAt(t)
    const i = desk.shots.findIndex(s => p < s.end || s.end === 1), shot = desk.shots[i]
    if (!shot) return
    const beats = shot.acting ?? []
    if (beats.length >= maxBeats) return desk.say('A shot holds up to four beats')
    const to = clamp(100 * (p - shot.start) / (shot.end - shot.start), 0, 98)
    if (beats.some(b => Math.abs(b.at - to) < 0.5)) return
    const acting = [...beats, { at: to, seconds: 1, pause: 0, reaction: 'curious' as const, gesture: 'auto' as const,
      gaze: 'auto' as const, ears: 'auto' as const, chirp: 'none' as const }].sort((a, b) => a.at - b.at)
    desk.seek(t)
    desk.set({ acting }, [i])
    options.beat(i, acting.findIndex(b => b.at === to))
  }
  sand.onpointerdown = event => {
    if (event.button) return
    event.preventDefault()
    const p = desk.clock.sourceAt(timeAt(event))
    const i = desk.shots.findIndex(s => p < s.end || s.end === 1)
    const which = desk.picked.includes(i) ? desk.picked : [i]
    const from = desk.shots[i].volume ?? 1, origin = event.clientY
    const list = (volume: number) => desk.shots.map((s, n) => which.includes(n) ? { ...s, volume } : s)
    let volume = from
    drag(next => {
      const dy = next.clientY - origin
      if (volume === from && Math.abs(dy) < 3) return
      volume = clamp(Math.round((from * 100 - dy * 1.8) / 5) * 5, 0, 100) / 100
      desk.draft(list(volume))
      drawSand()
      say(next, 'Sound ' + Math.round(volume * 100) + '%')
    }, (_, cancelled) => {
      say()
      desk.draft()
      if (volume !== from && !cancelled) desk.set({ volume }, which)
      else {
        if (!which.includes(desk.active())) desk.pick([])
        desk.seek(timeAt(event))
      }
    })
  }
  new ResizeObserver(later).observe(over)

  return {
    draw, later, showFilm,
    open() { opened = false },
    showScene: () => showScene(),
    zoomBy: (by: number) => zoomTo(pps * by),
    // Keep the playhead in sight while the film plays or a key moves it.
    follow() {
      const px = X(desk.playhead)
      if (pps > fit() * 1.001 && (px < 0 || px > wide - (options.playing() ? 40 : 0))) {
        x = desk.playhead * pps - (options.playing() ? 60 : wide / 3)
        draw()
      } else drawHead()
    },
  }
}

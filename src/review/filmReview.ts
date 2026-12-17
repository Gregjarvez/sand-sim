import { blindTimes, type SceneTarget } from '../ai/vision.ts'
import { automaticJev } from '../ai/autoReview.ts'
import { visionReview } from './visionReview.ts'
import type { Film } from '../ai/review.ts'
import { contrast, diagnose, difference, luma, reviewPlan, type Finding, type Measurement } from './timeline.ts'
import { crop, formats, type Format } from '../camera/delivery.ts'
import { replay, type FilmSettings } from '../replay/replay.ts'
import type { Stroke } from '../sand/sand.ts'
import type { StoryTime } from '../story/storyTime.ts'
import './filmReview.css'

type Player = Awaited<ReturnType<typeof replay>>
type Source = {
  film: Film
  targets: SceneTarget[]
  format: Format
  setup: FilmSettings
  strokes: Stroke[]
  timing: StoryTime
  playhead: number
  art: Player
  measure: (player: Player) => Omit<Measurement, 'change' | 'contrast'>
}

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById('timeline-' + id) as T
const sec = (t: number) => t.toFixed(2) + 's'

// Use a private replay so scanning, scrubbing and looping never move the editor.
export async function reviewTimeline({ film, targets, format, setup, strokes, timing, art, playhead, measure }: Source) {
  const dialog = document.getElementById('review-timeline') as HTMLDialogElement
  const status = get('status'), workspace = get('workspace')
  const movie = get<HTMLCanvasElement>('movie'), ctx = movie.getContext('2d')!
  const source = document.createElement('canvas')
  const area = crop(format, setup.orientation)
  source.width = setup.orientation === 'landscape' ? 960 : 540
  source.height = setup.orientation === 'landscape' ? 540 : 960
  movie.width = area.width / 2
  movie.height = area.height / 2
  const lifetime = new AbortController()
  const { signal } = lifetime
  let player: Player | undefined, animation = 0, jump: number | undefined
  const closed = new Promise<void>(resolve => {
    dialog.addEventListener('close', () => {
      lifetime.abort()
      cancelAnimationFrame(animation)
      resolve()
    }, { once: true })
  })
  get('close').addEventListener('click', () => dialog.close(), { signal })
  workspace.hidden = true
  get('auto-status').textContent = ''
  status.textContent = 'Preparing frames…'
  dialog.showModal()
  const automatic = automaticJev(signal)
  try {
    player = await replay(source, 0, art.backend)
    if (signal.aborted) return
    player.configure(setup)
    player.reset(strokes, 'replace', art.layered)
    const render = (time: number) => {
      player!.draw(timing?.sourceAt(time) ?? time / film.runtime, undefined, 0, undefined, {
        rhythm: art.rhythm, acting: timing?.actingAt(time),
      })
      if (setup.view && !player!.camera) throw Error('The review camera needs WebGL 2.')
      ctx.drawImage(source, area.x / 2, area.y / 2, movie.width, movie.height, 0, 0, movie.width, movie.height)
    }
    const plan = reviewPlan(film), samples = new Map<number, Measurement>(), jumps = new Map<number, number>()
    const thumb = document.createElement('canvas')
    const width = thumb.width = Math.round(movie.width * 0.3), height = thumb.height = Math.round(movie.height * 0.3)
    const c = thumb.getContext('2d', { willReadFrequently: true })!
    const keyframes = new Set(Array.from({ length: 12 }, (_, i) => (i + 0.5) * film.runtime / 12))
    // Encode the clean delivery frames during the existing forward scan.
    // Background checks never touch playback, the playhead or measurements.
    const images = new Map<number, string>()
    const scan = await automatic
    const cues = new Set(scan ? [...blindTimes(film, targets), ...targets.filter(t => t.required.trim()).map(t => t.time)] : [])
    const jpeg = () => {
      for (const quality of [0.9, 0.8, 0.65]) {
        const image = movie.toDataURL('image/jpeg', quality)
        if (image.length <= 900000) return image
      }
    }
    const frames = [...new Set([...plan.times, ...keyframes, ...cues])].sort((a, b) => a - b)
    const checks = new Set(plan.times)
    const thumbs = get('thumbs')
    thumbs.replaceChildren()
    // Retain extra luma planes only while straddling a possible insert.
    const cuts = plan.passages.filter(p => p.cuts.length)
    const edges = new Map<number, Uint8Array>()
    const lastUse = new Map(cuts.flatMap(p => p.cuts.slice(0, 2).map(t => [t, p.cuts[2]] as const)))
    let last: Uint8Array | undefined, start = performance.now()
    for (const [i, t] of frames.entries()) {
      if (signal.aborted || !dialog.open) return
      render(t)
      if (cues.has(t)) {
        const image = jpeg()
        if (image) images.set(t, image)
      }
      c.drawImage(movie, 0, 0, width, height)
      if (keyframes.has(t)) {
        const cell = document.createElement('canvas')
        cell.width = width
        cell.height = height
        cell.getContext('2d')!.drawImage(thumb, 0, 0)
        thumbs.append(cell)
      }
      if (!checks.has(t)) continue
      const pixels = luma(c.getImageData(0, 0, width, height).data)
      const frame = measure(player)
      samples.set(t, { ...frame, change: last ? difference(last, pixels) : 1,
        contrast: frame.drawing && contrast(pixels, width, frame.drawing.box) })
      last = pixels
      for (const { cuts: [before, inside, after] } of cuts) {
        if (t === before || t === inside) edges.set(t, pixels)
        if (t === after) {
          const b = edges.get(inside)!
          jumps.set(inside, Math.min(difference(edges.get(before)!, b), difference(b, pixels)))
          if (lastUse.get(before) === t) edges.delete(before)
          if (lastUse.get(inside) === t) edges.delete(inside)
        }
      }
      if (performance.now() - start > 90) {
        status.textContent = 'Checking frames · ' + (i + 1) + ' / ' + frames.length
        await new Promise(resolve => setTimeout(resolve))
        start = performance.now()
      }
    }
    if (signal.aborted || !dialog.open) return
    const scout = !!setup.scout && !!setup.machine && setup.mechanism === 'pivot'
    const rows = diagnose(plan, samples, jumps, { vertical: format === 'vertical', scout })
    status.textContent = formats[format].name + ' · ' + samples.size + ' frames checked locally · Silent'
    const seek = get<HTMLInputElement>('seek'), loop = get('loop'), keep = get('keep'), areaButton = get('area')
    const pins = get('pins'), list = get('moments')
    const kept = new Set<Finding>()
    let active: Finding | undefined, time = playhead, outline = false
    const pos = (t: number) => 100 * t / film.runtime + '%'
    const paint = (t: number) => {
      time = Math.max(0, Math.min(film.runtime, t))
      render(time)
      if (outline && active?.box && time === active.time) {
        const [x, y, right, bottom] = active.box
        ctx.strokeStyle = getComputedStyle(dialog).getPropertyValue('--accent')
        ctx.lineWidth = 3
        ctx.strokeRect(movie.width * x, movie.height * y, movie.width * (right - x), movie.height * (bottom - y))
      }
      vision.sync()
      seek.value = String(time)
      get('cursor').style.left = pos(time)
      get('clock').textContent = sec(time) + ' / ' + sec(film.runtime)
      const shot = film.shots.findLast(s => s.from <= time)
      get('shot').textContent = film.outlines?.some(o => o.from <= time && time < o.to)
        ? 'Silhouette' : shot?.label ?? shot?.name ?? ''
    }
    function stop() {
      cancelAnimationFrame(animation)
      animation = 0
      get('play').textContent = 'Play'
      loop.setAttribute('aria-pressed', 'false')
    }
    function move(t: number) {
      stop()
      paint(t)
    }
    function play(repeat = false) {
      if (animation && (!repeat || loop.getAttribute('aria-pressed') === 'true')) return stop()
      stop()
      const from = active && repeat ? Math.max(0, active.from - 0.45) : 0
      const until = active && repeat ? Math.min(film.runtime, active.to + 0.45) : film.runtime
      let origin = performance.now() - 1000 * (repeat || time >= until ? from : time)
      function tick() {
        const now = performance.now()
        if (repeat && now - origin >= 1000 * until) origin = now - 1000 * from
        paint((now - origin) / 1000)
        if (time >= until) stop()
        else animation = requestAnimationFrame(tick)
      }
      get('play').textContent = 'Pause'
      loop.setAttribute('aria-pressed', String(repeat))
      tick()
    }
    const buttons = rows.map(() => document.createElement('button'))
    const flags = rows.filter(r => !r.protected)
    const markers = flags.map(() => document.createElement('button'))
    function update() {
      get('summary').textContent = !flags.length ? 'No issues found' : (flags.length - kept.size) + ' of ' + flags.length + ' to review'
      for (const [i, row] of rows.entries()) {
        const n = flags.indexOf(row)
        const label = row.protected ?? (kept.has(row) ? 'Kept' : String(n + 1))
        const badge = document.createElement('span'), stamp = document.createElement('time')
        badge.textContent = label
        stamp.textContent = sec(row.time)
        buttons[i].replaceChildren(badge, row.title, stamp)
        buttons[i].setAttribute('aria-pressed', String(active === row))
        if (n >= 0) markers[n].textContent = kept.has(row) ? '✓' : String(n + 1)
      }
      keep.textContent = active && kept.has(active) ? 'Undo keep' : 'Keep as is'
    }
    function inspect(row: Finding) {
      active = row
      outline = false
      get('detail').hidden = false
      get('reason').textContent = row.reason
      buttons[rows.indexOf(row)].scrollIntoView({ block: 'nearest' })
      keep.hidden = !!row.protected
      areaButton.hidden = !row.box
      areaButton.textContent = 'Show measured area'
      areaButton.setAttribute('aria-pressed', 'false')
      get('evidence').replaceChildren(...(row.evidence ?? []).map(t => {
        const button = document.createElement('button')
        button.textContent = sec(t)
        button.onclick = () => move(t)
        return button
      }))
      update()
      move(row.time)
    }
    get('detail').hidden = true
    list.replaceChildren(...buttons)
    pins.replaceChildren(...markers)
    for (const [i, row] of rows.entries()) buttons[i].onclick = () => inspect(row)
    for (const [i, row] of flags.entries()) {
      markers[i].style.left = pos(row.time)
      markers[i].title = row.title + ' · ' + sec(row.time)
      markers[i].onclick = () => inspect(row)
    }
    const on = (id: string, action: () => void) => get(id).addEventListener('click', action, { signal })
    on('play', () => play())
    on('loop', () => play(true))
    on('prev', () => move(time - 1 / 30))
    on('next', () => move(time + 1 / 30))
    on('keep', () => {
      if (!active) return
      if (kept.has(active)) kept.delete(active)
      else kept.add(active)
      update()
    })
    on('area', () => {
      outline = !outline
      areaButton.setAttribute('aria-pressed', String(outline))
      areaButton.textContent = outline ? 'Hide measured area' : 'Show measured area'
      move(active!.time)
    })
    on('jump', () => {
      jump = time
      dialog.close()
    })
    const vision = visionReview(film, targets, signal, {
      current: () => time,
      move,
      capture(t) {
        outline = false
        areaButton.setAttribute('aria-pressed', 'false')
        areaButton.textContent = 'Show measured area'
        move(t)
        // Capture the delivery crop without measurement overlays or editor labels.
        const image = jpeg()
        if (!image) throw Error('This frame is too large for review.')
        return image
      },
    })
    seek.max = String(film.runtime)
    seek.addEventListener('input', () => move(seek.valueAsNumber), { signal })
    dialog.addEventListener('keydown', e => {
      if (e.target instanceof HTMLElement && e.target.closest('#timeline-vision, #timeline-tabs')) return
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') move(time + (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 1 : 1 / 30))
      else if (e.key === 'Home' || e.key === 'End') move(e.key === 'Home' ? 0 : film.runtime)
      else if (vision.local() && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        const direction = e.key === 'ArrowDown' ? 1 : -1
        const at = active ? rows.indexOf(active) : direction === 1 ? -1 : 0
        inspect(rows[(at + direction + rows.length) % rows.length])
      }
      else if (vision.local() && e.key === 'l' && active) play(true)
      else if (e.key === ' ' && !(e.target instanceof HTMLButtonElement)) play()
      else return
      e.preventDefault()
    }, { signal })
    update()
    paint(playhead)
    workspace.hidden = false
    seek.focus()
    if (scan) vision.scan(images)
    await closed
    return jump
  } catch (error) {
    status.textContent = 'Review unavailable · ' + (error as Error).message
    await closed
  } finally {
    player?.dispose()
    source.width = movie.width = 0
    for (const id of ['thumbs', 'pins', 'moments', 'evidence', 'vision']) get(id).replaceChildren()
  }
}

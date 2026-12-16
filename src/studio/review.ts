import type { Beat } from '../lightbox/acting.ts'
import type { Answer } from './contract.ts'

// The director reviews a film from a handful of rendered frames and facts
// measured by the engine, never from an encoded video. Times are screen
// seconds, after slow motion and Mica's pauses.
export type Film = {
  runtime: number
  firstSand: number
  reveal: number
  shots: { name: string; from: number; to: number; pip?: string; label?: string; continuous?: boolean }[]
  outlines?: { from: number; to: number }[]
  holds?: { title: string; from: number; to: number }[]
  beats: { beat: Beat; from: number; to: number }[]
}
export type Moment = {
  time: number
  kind: 'opening' | 'first sand' | 'shot' | 'pip' | 'reveal' | 'end'
  label: string
}
// Measured in the delivered crop: (0, 0) top left, (1, 1) bottom right.
// Mica's width is a share of the picture width.
export type Frame = Moment & {
  n: number
  shot: string
  pip?: { x: number; y: number; width: number }
  // Share of the drawn area inside the picture and its bounding box there.
  drawing?: { visible: number; box: [number, number, number, number] }
}

const spacing = 0.3

// Choose up to `limit` frames. The opening, the first sand, the reveal, the
// last frame and Mica's acting come first; ordinary shots fill the rest.
export function moments(film: Film, limit = 12): Moment[] {
  const end = Math.max(0, film.runtime - 0.05)
  const at = (t: number) => Math.min(end, Math.max(0, t))
  const opening = at(Math.min(0.3, film.runtime / 2))
  const key: Moment[] = [
    { time: opening, kind: 'opening', label: 'Opening' },
    { time: at(Math.max(film.firstSand + 0.4, opening + spacing)), kind: 'first sand', label: 'First sand' },
    { time: at(film.reveal + 0.6), kind: 'reveal', label: 'Reveal' },
    { time: end, kind: 'end', label: 'Final frame' },
  ]
  const acting: Moment[] = film.beats.map(({ beat, from, to }) => ({
    time: at(from + 0.45 * (to - from)),
    kind: 'pip',
    label: 'Mica · ' + [beat.reaction, beat.gesture, beat.gaze === 'auto' ? '' : 'gaze ' + beat.gaze]
      .filter(s => s && s !== 'auto').join(' · '),
  }))
  for (const shot of film.shots)
    if (shot.pip && shot.pip !== 'auto' && !film.beats.some(b => b.from >= shot.from && b.from < shot.to))
      acting.push({ time: at((shot.from + shot.to) / 2), kind: 'pip', label: 'Mica · ' + shot.pip })
  const shots: Moment[] = film.shots
    .filter(s => s.to - s.from >= 0.5)
    .map(s => ({ time: at(s.from + Math.min(1.2, (s.to - s.from) / 2)), kind: 'shot', label: s.name }))
  const chosen: Moment[] = []
  const add = (m: Moment) => {
    if (chosen.length < limit && chosen.every(c => Math.abs(c.time - m.time) >= spacing)) chosen.push(m)
  }
  key.forEach(add)
  spread(acting, 4).forEach(add)
  spread(shots, limit).forEach(add)
  return chosen.sort((a, b) => a.time - b.time)
}

// Keep the first and last and spread the rest evenly.
function spread<T>(list: T[], count: number) {
  if (list.length <= count) return list
  return Array.from({ length: count }, (_, i) => list[Math.round((i * (list.length - 1)) / Math.max(1, count - 1))])
}

// Areas TikTok covers with its own interface on a 9:16 post.
export function underInterface(x: number, y: number) {
  return y < 0.08 || y > 0.8 || (x > 0.86 && y > 0.4)
}

const inside = (p: { x: number; y: number }) => p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
const percent = (v: number) => Math.round(100 * v)
const seconds = (v: number) => v.toFixed(1) + 's'

// Deterministic checks that need no model. They describe facts, so the
// director can trust them over its impression of a small thumbnail.
export function checks(film: Film, frames: Frame[], { vertical, scout }: { vertical: boolean; scout: boolean }) {
  const found: string[] = []
  // A short vertical feed is judged at once. A long landscape film can take its time.
  if (vertical && film.firstSand > 2)
    found.push('Sand first meets the glass at ' + seconds(film.firstSand) + '. Most viewers decide in the first two seconds.')
  for (const f of frames) {
    if (f.kind !== 'pip' || !scout) continue
    const name = '#' + f.n + ' (' + f.label + ')'
    if (!f.pip || !inside(f.pip)) found.push(name + ': Mica is out of the picture.')
    else if (f.pip.width < 0.07)
      found.push(name + ': Mica is ' + percent(f.pip.width) + '% of the frame width, too small to read the face on a phone.')
    else if (vertical && underInterface(f.pip.x, f.pip.y)) found.push(name + ": Mica sits under TikTok's caption or buttons.")
  }
  const last = frames.find(f => f.kind === 'end')
  if (last?.drawing) {
    const [x0, y0, x1, y1] = last.drawing.box
    if (last.drawing.visible < 0.92)
      found.push('#' + last.n + ': The final frame shows ' + percent(last.drawing.visible) + '% of the drawing.')
    else if (Math.max(x1 - x0, y1 - y0) < 0.55)
      found.push('#' + last.n + ': The finished drawing fills only ' + percent(Math.max(x1 - x0, y1 - y0)) + '% of the frame; frame closer so the art dominates.')
    else if (vertical && y1 > 0.84) found.push("#" + last.n + ": The bottom of the drawing sits under TikTok's caption.")
    if (last.pip && last.pip.x > x0 && last.pip.x < x1 && last.pip.y > y0 && last.pip.y < y1)
      found.push('#' + last.n + ': Mica is in front of the finished drawing.')
  }
  for (const s of film.shots)
    if (!s.continuous && s.name !== 'Mica' && s.name !== 'Reveal' && s.to - s.from < 0.7 && s.to > s.from &&
        ![...film.beats, ...(film.holds ?? [])].some(hold => hold.from < s.to && hold.to > s.from))
      found.push(s.name + ' at ' + seconds(s.from) + ' lasts only ' + seconds(s.to - s.from) + '.')
  return found
}

// What the director reads beside the contact sheet.
export function manifest(film: Film, frames: Frame[], found: string[], reference: boolean) {
  const round = (v: number) => Math.round(v * 10) / 10
  return {
    sheet: 'Storyboard frames #1-#' + frames.length + ' left to right, top to bottom, labelled with screen time and shot. ' +
      'Below: ' + (reference ? 'the reference photo, ' : '') + "the finished sand seen from above, then close crops of Mica's acting.",
    runtimeSeconds: round(film.runtime),
    firstSandSeconds: round(film.firstSand),
    revealSeconds: round(film.reveal),
    shotColumns: ['shot', 'from seconds', 'to seconds', 'pip'],
    shots: film.shots.slice(0, 60).map(s => [s.name, round(s.from), round(s.to), s.pip ?? 'auto']),
    frames: frames.map(f => ({
      n: f.n,
      seconds: round(f.time),
      kind: f.kind,
      label: f.label,
      shot: f.shot,
      ...(f.pip && { pip: { xPercent: percent(f.pip.x), yPercent: percent(f.pip.y), widthPercent: percent(f.pip.width) } }),
      ...(f.drawing && { drawingVisiblePercent: percent(f.drawing.visible) }),
    })),
    checks: found,
  }
}

type Picture = { image: CanvasImageSource; width: number; height: number; label: string }

// One JPEG keeps the request inside a single image attachment for both CLIs.
export function contactSheet(frames: Picture[], reference: Picture | undefined, drawing: Picture, faces: Picture[]) {
  const columns = 4,
    cell = 240,
    aspect = frames[0] ? frames[0].height / frames[0].width : 16 / 9,
    tall = Math.round(cell * aspect),
    rows = Math.ceil(frames.length / columns),
    pair = 300,
    face = faces.length ? cell : 0
  const canvas = document.createElement('canvas')
  canvas.width = columns * cell
  canvas.height = rows * tall + pair + face
  const c = canvas.getContext('2d')!
  c.fillStyle = '#111'
  c.fillRect(0, 0, canvas.width, canvas.height)
  const label = (text: string, x: number, y: number) => {
    c.font = '600 15px system-ui, sans-serif'
    const w = c.measureText(text).width + 12
    c.fillStyle = 'rgba(0,0,0,.72)'
    c.fillRect(x, y, w, 24)
    c.fillStyle = '#fff'
    c.fillText(text, x + 6, y + 17)
  }
  const fit = (p: Picture, x: number, y: number, w: number, h: number) => {
    const k = Math.min(w / p.width, h / p.height)
    const dw = p.width * k,
      dh = p.height * k
    c.drawImage(p.image, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
    label(p.label, x + 2, y + 2)
  }
  frames.forEach((p, i) => fit(p, (i % columns) * cell, Math.floor(i / columns) * tall, cell, tall))
  const y = rows * tall
  if (reference) fit(reference, 0, y, canvas.width / 2, pair)
  fit(drawing, reference ? canvas.width / 2 : 0, y, reference ? canvas.width / 2 : canvas.width, pair)
  faces.slice(0, columns).forEach((p, i) => fit(p, i * cell, y + pair, cell, cell))
  for (let quality = 0.84; ; quality -= 0.08) {
    const url = canvas.toDataURL('image/jpeg', quality)
    if (url.length < 880000 || quality < 0.4) return url
  }
}

// Plain-language lines for a proposed revision, shown before it is applied.
export function proposalLines({ shots, changes }: Pick<Answer, 'shots' | 'changes'>) {
  const lines: string[] = []
  const line = (text: string) => lines.push(text)
  for (const { control, value } of changes) line(control.replaceAll('-', ' ') + ' → ' + value)
  if (shots.length) line('Story direction')
  for (const s of shots) {
    const acting = () => {
      if (s.acting?.length === 0) line('Clear Mica beats')
      for (const b of s.acting ?? [])
        line('Mica at ' + b.at + '% of shot · ' + b.seconds + 's · ' + b.reaction + ' · ' + b.gesture +
          ' · gaze ' + b.gaze + ' · ears ' + b.ears + (b.pause ? ' · pause ' + b.pause + 's' : '') +
          (b.chirp === 'none' ? '' : ' · ' + b.chirp + ' chirp'))
    }
    const where = (s.phase && s.phase !== 'drawing' ? s.phase + ' ' : '') + s.at
    if (s.angle === 'Keep') {
      line(where + '% · Mica · ' + (s.pip ?? 'acting') + ' · keep existing shot')
      acting()
      continue
    }
    line(
      where +
        '% · ' +
        s.angle +
        ' · ' +
        s.seconds +
        's · ' +
        s.motion +
        ' · ' +
        s.zoom +
        '% · ' +
        s.speed +
        ' · ' +
        s.light + (s.pip ? ' · Mica · ' + s.pip : '') + (['brightness', 'volume', 'orbit', 'stop', 'blend'] as const).map(key => {
          const value = s[key]
          return value == null ? '' : ' · ' + key + ' ' + value
        }).join(''),
    )
    acting()
  }
  return lines
}

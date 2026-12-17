import { RotateCcw } from 'lucide'
import { labelOf, type Change } from '../story/cut.ts'
import { moves } from '../story/story.ts'
import { iconButton } from '../ui/icons.ts'
import type { CutDesk } from './desk.ts'

// Words and colours shared by the timeline, the shot controls and the
// scene sheet.
export const tc = (t: number) => {
  const s = Math.round(Math.max(0, t))
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')
}
export const seconds = (t: number) => t < 9.95 ? t.toFixed(1) + 's' : t < 59.5 ? Math.round(t) + 's' : tc(t)
export const hues: [number, string][] = [[0, 'Film light'], [35, 'Amber'], [195, 'Ice blue'], [285, 'Violet'], [350, 'Rose']]
export const hueColour = (hue: number) => `hsl(${hue} 72% 62%)`

export function describeChange({ kind, now, was, count }: Change) {
  if (kind === 'out') return count! > 1 ? count + ' shots cut out' : labelOf(now!) + ' cut out'
  if (kind === 'merged') return labelOf(was!) + ' merged'
  if (kind === 'added') return labelOf(now!) + ' added'
  if (kind === 'moved') return labelOf(now!) + ' moved'
  if (now!.out) return labelOf(was!) + ' cut out'
  const parts: string[] = []
  const a = now!, b = was!
  if (a.name !== b.name) parts.push(labelOf(b) + ' → ' + a.name)
  if (a.speed !== b.speed) parts.push(a.speed ? a.speed + '×' : 'Adaptive')
  if (a.zoom !== b.zoom) parts.push('Zoom ' + Math.round((a.zoom ?? 1) * 100) + '%')
  if (a.orbit !== b.orbit) parts.push('Orbit ' + (a.orbit ?? 0) + '°')
  if (a.move !== b.move) parts.push(a.move ? moves[a.move] : 'Film motion')
  if (a.hue !== b.hue) parts.push((hues.find(h => h[0] === (a.hue ?? 0))?.[1] ?? 'New') + (a.hue ? ' light' : ''))
  if (a.brightness !== b.brightness) parts.push('Light ' + Math.round((a.brightness ?? 1) * 100) + '%')
  if (a.volume !== b.volume) parts.push('Sound ' + Math.round((a.volume ?? 1) * 100) + '%')
  if (a.stop !== b.stop) parts.push('Aperture')
  if (a.name === b.name && a.insert === b.insert && (a.blend !== b.blend || a.continuous !== b.continuous)) parts.push('Transition')
  if (a.pip !== b.pip || JSON.stringify(a.acting ?? []) !== JSON.stringify(b.acting ?? [])) parts.push('Mica')
  return parts.length ? (a.name === b.name ? labelOf(a) + ' · ' : '') + parts.join(', ') : labelOf(a)
}

export function changeRows(desk: CutDesk, most = 60) {
  const { changes } = desk
  const rows: HTMLElement[] = changes.slice(0, most).map(item => {
    const row = document.createElement('div')
    row.className = 'change'
    const go = document.createElement('button')
    go.className = 'go'
    const time = document.createElement('span')
    time.className = 'mono'
    time.textContent = tc(desk.clock.screenAt(item.at))
    const text = document.createElement('span')
    text.textContent = describeChange(item)
    go.append(time, text)
    go.title = text.textContent
    go.onclick = () => {
      desk.pick([])
      desk.seek(desk.clock.screenAt(item.at) + 0.02)
    }
    const undo = iconButton(RotateCcw, 'Undo this change')
    undo.setAttribute('aria-label', 'Undo ' + text.textContent)
    undo.onclick = () => desk.undoChange(item)
    row.append(go, undo)
    return row
  })
  if (changes.length > most) {
    const more = document.createElement('p')
    more.className = 'note'
    more.textContent = changes.length - most + ' more'
    rows.push(more)
  }
  return rows
}

import type { CutDesk } from '../../cut/desk.ts'
import { el } from '../../cut/elements.ts'
import { changeRows, tc } from '../../cut/look.ts'
import { kinds, type Kind } from '../../story/cut.ts'

// How the film divides between kinds of shot, and what has been changed.
export function cutSummary(root: HTMLElement, desk: CutDesk) {
  const counts = root.querySelector<HTMLElement>('.mixes')!
  const list = root.querySelector<HTMLElement>('.changes')!
  const heading = root.querySelector<HTMLElement>('.change-count')!
  return () => {
    const { screenAt } = desk.clock
    const length = (which: number[]) => which.reduce((n, i) => n + screenAt(desk.shots[i].end) - screenAt(desk.shots[i].start), 0)
    const rows = (Object.entries(kinds) as [Kind, string][]).map(([kind, name]) => ({ kind: kind as Kind | 'long', name, which: desk.find(kind) }))
    const most = Math.max(...rows.map(r => length(r.which)))
    rows.push({ kind: 'long', name: 'Over 20s', which: desk.find('long') })
    counts.replaceChildren(...rows.filter(r => r.which.length).map(({ kind, name, which }) => {
      const row = el('button', 'mix k-' + kind, {}, el('span', '', {}, name),
        el('i', '', { width: kind === 'long' ? '0' : 100 * length(which) / most + '%' }),
        el('output', 'mono', {}, String(which.length)), el('output', 'mono', {}, tc(length(which))))
      row.title = 'Select all'
      row.onclick = () => desk.pick(which)
      return row
    }))
    const { changes } = desk
    heading.textContent = changes.length ? changes.length + (changes.length > 1 ? ' changes' : ' change') : 'Automatic cut'
    list.replaceChildren(...changeRows(desk))
  }
}

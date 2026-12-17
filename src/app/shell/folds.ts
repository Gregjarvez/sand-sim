// Inspector sections fold from their heading, like an accordion, so a long
// tab shows only what is in use. Folds are remembered in this browser.
const storage = 'sand-lightbox.folds'
let folded = new Set<string>()

function setFold(group: HTMLElement, fold: boolean) {
  group.toggleAttribute('data-folded', fold)
  group.querySelector('.fold')!.setAttribute('aria-expanded', String(!fold))
  const name = group.dataset.fold!
  if (fold === folded.has(name)) return
  if (fold) folded.add(name)
  else folded.delete(name)
  try {
    localStorage.setItem(storage, JSON.stringify([...folded]))
  } catch {
    // Folds then last for this visit only.
  }
}

export function foldSections() {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storage) ?? '[]')
    if (Array.isArray(saved)) folded = new Set(saved.filter((name) => typeof name === 'string'))
  } catch {
    folded = new Set()
  }
  for (const head of document.querySelectorAll<HTMLElement>('.kit .panel > .group > .group-head')) {
    const group = head.parentElement!
    const title = head.querySelector('h2')!.textContent!.trim()
    // A renamed section keeps its old name here, so its fold is remembered.
    group.dataset.fold = group.closest('.panel')!.id + ':' + (group.dataset.fold ?? title.toLowerCase())
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'fold'
    button.setAttribute('aria-label', title)
    button.onclick = () => setFold(group, !group.hasAttribute('data-folded'))
    head.prepend(button)
    setFold(group, folded.has(group.dataset.fold))
  }
}

// Open the section holding a control that is being brought into view.
export function unfold(element: Element) {
  const group = element.closest<HTMLElement>('[data-folded]')
  if (group) setFold(group, false)
}

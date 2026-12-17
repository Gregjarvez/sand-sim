import type { IconNode } from 'lucide'
import { icon } from './icons.ts'
import './ui.css'

type Look = {
  // Short names where the menu's own wording is longer than a button allows.
  names?: Record<string, string>
  // An icon, a diagram or a colour for each value.
  art?: Record<string, IconNode | string>
  // What an option does, when its name alone does not say.
  tips?: Record<string, string>
  // row: art beside the name. stack: art above it. tiles: a grid of stacks.
  // swatches: colours alone, with the chosen name shown beside the label.
  layout?: 'row' | 'stack' | 'tiles' | 'swatches'
}

// Show a menu's options side by side. The menu stays in the page as the
// control itself, so its id, value and change events are what they were and
// saved settings and the AI Director still read it. The buttons mirror it.
export function choice(select: HTMLSelectElement, { names = {}, art = {}, tips = {}, layout = 'row' }: Look = {}) {
  const group = document.createElement('div')
  group.className = layout === 'row' ? 'options' : 'options ' + layout
  group.setAttribute('role', 'radiogroup')
  const label = select.labels?.[0]
  const name = select.getAttribute('aria-label') ?? label?.textContent?.trim() ?? ''
  group.setAttribute('aria-label', name)
  if (select.title) group.title = select.title
  const current = layout === 'swatches' ? document.createElement('output') : undefined
  let buttons: HTMLButtonElement[] = []

  function build() {
    const focused = buttons.find(b => b === document.activeElement)?.dataset.value
    buttons = [...select.options].map(option => {
      const button = document.createElement('button')
      const text = names[option.value] ?? option.text
      button.type = 'button'
      button.dataset.value = option.value
      button.setAttribute('role', 'radio')
      // An option that does not apply yet takes no room.
      button.hidden = option.hidden || option.disabled
      const look = art[option.value]
      if (layout === 'swatches') {
        button.style.setProperty('--swatch', look as string)
        button.setAttribute('aria-label', text)
        button.title = text
      } else {
        if (typeof look === 'string') button.innerHTML = look
        else if (look) button.append(icon(look))
        const span = document.createElement('span')
        span.textContent = text
        button.append(span)
        if (tips[option.value]) button.title = tips[option.value]
      }
      button.onclick = () => pick(option.value)
      return button
    })
    group.replaceChildren(...buttons)
    sync()
    if (focused !== undefined) buttons.find(b => b.dataset.value === focused)?.focus()
  }
  function sync() {
    const shown = buttons.filter(b => !b.hidden)
    const chosen = shown.find(b => b.dataset.value === select.value)
    for (const button of buttons) {
      button.setAttribute('aria-checked', String(button === chosen))
      button.tabIndex = button === (chosen ?? shown[0]) ? 0 : -1
      button.disabled = select.disabled
    }
    if (current) current.textContent = chosen?.title ?? ''
  }
  function pick(value: string) {
    if (select.value === value) return
    select.value = value
    select.dispatchEvent(new Event('input', { bubbles: true }))
    select.dispatchEvent(new Event('change', { bubbles: true }))
  }
  group.onkeydown = event => {
    const shown = buttons.filter(b => !b.hidden)
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key]
    if (!step || event.altKey || event.metaKey || event.ctrlKey) return
    // Arrows also step the film, so keep this press for the choice.
    event.preventDefault()
    event.stopPropagation()
    const next = shown[(shown.indexOf(event.target as HTMLButtonElement) + step + shown.length) % shown.length]
    next.focus()
    pick(next.dataset.value!)
  }

  // Code sets a menu's value without an event, so follow the property too.
  for (const key of ['value', 'selectedIndex'] as const) {
    const { get, set } = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, key)!
    Object.defineProperty(select, key, {
      configurable: true,
      get: () => get!.call(select),
      set(value) { set!.call(select, value); sync() },
    })
  }
  select.addEventListener('change', sync)
  new MutationObserver(records => {
    if (records.every(r => r.target === select && r.type === 'attributes')) sync()
    else build()
  }).observe(select, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['disabled', 'hidden'] })

  select.classList.add('chosen-by-buttons')
  select.tabIndex = -1
  select.setAttribute('aria-hidden', 'true')
  select.addEventListener('focus', () => buttons.find(b => b.tabIndex === 0)?.focus())
  build()
  select.after(group)
  if (current) label?.after(current)
  return group
}

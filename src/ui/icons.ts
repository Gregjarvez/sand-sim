import { createElement, type IconNode } from 'lucide'

// A Lucide icon beside a label or inside a named control. It is never read out.
export function icon(node: IconNode) {
  const svg = createElement(node)
  svg.setAttribute('aria-hidden', 'true')
  return svg
}

// An icon alone always carries its name, for a screen reader and as a tooltip.
export function iconButton(node: IconNode, label: string, className = 'icon', text = '') {
  const button = document.createElement('button')
  button.type = 'button'
  button.className = className
  button.append(icon(node))
  if (text) button.append(text)
  else button.setAttribute('aria-label', label)
  button.title = label
  return button
}

// Change the icon and the words of a button that has two states.
export function relabel(button: HTMLElement, node: IconNode, text: string) {
  button.replaceChildren(icon(node), text)
}

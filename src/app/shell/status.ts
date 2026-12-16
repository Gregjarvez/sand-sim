import { get } from '../dom.ts'

// The status line is a toast. Saving is shown quietly in the header.
export function watchStatus() {
  const status = get('status'), saved = get('saved')
  let timer = 0
  new MutationObserver(() => {
    const text = status.textContent ?? ''
    clearTimeout(timer)
    if (/^Drawing saved/.test(text) || !text) {
      status.classList.remove('show')
      if (text) {
        saved.textContent = 'Saved'
        saved.dataset.state = 'saved'
      }
      return
    }
    if (/Session only/.test(text)) {
      saved.textContent = 'Not saved'
      saved.dataset.state = 'unsaved'
    }
    status.classList.add('show')
    timer = window.setTimeout(() => status.classList.remove('show'), 4200)
  }).observe(status, { childList: true, characterData: true, subtree: true })
}

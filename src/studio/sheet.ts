import { chatPanel } from './chat.ts'
import { modelFields } from './models.ts'

// Studio AI is a sheet over the Inspector, so it can be asked from any tab
// and closed back to the controls it was asked about. It holds the one
// provider and model that every AI feature uses.
export const studioSheet = `
<section id="studio" class="sheet" role="dialog" aria-labelledby="studio-title" hidden>
  <header class="sheet-head">
    <i data-lucide="sparkles"></i><h2 id="studio-title">Studio</h2>
    <div class="spacer"></div>
    <button id="chat-clear" class="link" type="button">Clear</button>
    <button id="studio-close" type="button" title="Close (Esc)" aria-label="Close Studio"><i data-lucide="x"></i></button>
  </header>
  <div class="sheet-body">
    ${modelFields}
    ${chatPanel}
  </div>
</section>`

export function studioSheetControls(opening: () => void, changed: () => void) {
  const get = (id: string) => document.getElementById(id)!
  const sheet = get('studio')
  const button = get('studio-open')
  // Focus the message box, another control in the sheet, or nothing.
  function show(open: boolean, focus: string | null = 'chat-question') {
    if (sheet.hidden === open) {
      sheet.hidden = !open
      button.setAttribute('aria-expanded', String(open))
      if (open) opening()
      else if (sheet.contains(document.activeElement)) button.focus()
    }
    if (open && focus) get(focus).focus()
  }
  // Restoring a visit also shows the sheet, so only these clicks save it.
  button.onclick = () => {
    show(sheet.hidden)
    changed()
  }
  get('studio-close').onclick = () => {
    show(false)
    changed()
  }
  return { show, isOpen: () => !sheet.hidden }
}

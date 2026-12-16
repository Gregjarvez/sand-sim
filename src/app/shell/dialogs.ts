import { get } from '../dom.ts'
import type { Editor } from '../editor.ts'

// The shortcuts sheet, and closing any sheet from its backdrop.
export function dialogs(editor: Pick<Editor, 'exporter'>) {
  const keys = get<HTMLDialogElement>('keys')
  get('help').onclick = () => keys.showModal()
  keys.querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => keys.close()
  for (const dialog of document.querySelectorAll('dialog'))
    dialog.addEventListener('click', (event) => {
      // A click on the backdrop closes the sheet unless a film is rendering.
      if (event.target === dialog && !editor.exporter.running) dialog.close()
    })
}

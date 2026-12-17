import { Download, Trash2, type IconNode } from 'lucide'
import { formatBytes } from '../../camera/delivery.ts'
import { canSaveRenders, deleteAllRenders, deleteRender, listRenders, renderFile, type Render } from '../../export/renders.ts'
import { iconButton } from '../../ui/icons.ts'
import { button, download, get, say } from '../dom.ts'

function action(node: IconNode, label: string, run: () => Promise<unknown>, failure: string) {
  const control = iconButton(node, label)
  control.onclick = async () => {
    control.disabled = true
    try {
      await run()
    } catch (error) {
      console.error(failure, error)
      say(failure)
    }
    control.disabled = false
  }
  return control
}

// Each render stays in browser storage after it downloads. List them so
// they can be downloaded again or deleted, rather than filling the disk.
export async function showRenders() {
  if (!canSaveRenders()) return
  let renders: Render[]
  try {
    renders = await listRenders()
  } catch (error) {
    console.error('Could not list saved renders', error)
    return
  }
  get('renders-list').replaceChildren(
    ...renders.map((render) => {
      const row = document.createElement('li')
      const name = document.createElement('span')
      name.className = 'name'
      name.textContent = name.title = render.name
      const meta = document.createElement('small')
      meta.textContent =
        formatBytes(render.size) +
        ' · ' +
        new Date(render.created).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
      row.append(
        name,
        meta,
        action(Download, 'Download ' + render.name, async () => download(await renderFile(render), render.name), 'Could not read this film. Export it again.'),
        action(Trash2, 'Delete ' + render.name, () => deleteRender(render).then(showRenders), 'Could not delete this film. Try again.'),
      )
      return row
    }),
  )
  const total = renders.reduce((sum, render) => sum + render.size, 0)
  get('renders-usage').textContent = renders.length
    ? `${renders.length} · ${formatBytes(total)}`
    : ''
  get('renders').hidden = !renders.length
}

export function savedRenders() {
  button('renders-clear').onclick = async () => {
    const control = button('renders-clear')
    control.disabled = true
    try {
      await deleteAllRenders()
    } catch (error) {
      console.error('Could not delete saved renders', error)
      say('Could not delete the films. Try again.')
    }
    control.disabled = false
    await showRenders()
  }
  // Also sweeps up anything a crashed or closed tab left half-written.
  void showRenders()
}

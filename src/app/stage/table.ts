import { artifacts, type Artifact } from '../../stage/stage.ts'
import { readModel } from '../../stage/tableModel.ts'
import { choice } from '../../ui/choice.ts'
import { button, get, input, mainArea, say, select } from '../dom.ts'
import type { Editor, Table } from '../editor.ts'
import { sandSwatches } from './sandSwatches.ts'

// The room, the object on the table and an object opened from a GLB file.
export function tableObjects(
  editor: Pick<Editor, 'art' | 'choices' | 'settings' | 'playback' | 'camera' | 'light' | 'refresh'>,
): Table {
  const { art, choices, settings } = editor
  const menu = select('artifact')
  const localOption = menu.querySelector<HTMLOptionElement>('[value="local"]')!
  const importOption = menu.querySelector<HTMLOptionElement>('[value="import"]')!
  let sandChosen = false
  choice(select('material'), { layout: 'swatches', art: sandSwatches })

  function choose(local: boolean) {
    choices.useModel = local
    menu.value = local ? 'local' : choices.artifact
    get('model-note').hidden = !local
  }

  // Menus and switches that change the film as soon as they are set.
  for (const id of ['pour', 'machine', 'scout', 'mechanism', 'head', 'setting', 'tray', 'material', 'move', 'light-cue', 'glow-source'])
    get(id).onchange = () => {
      if (id === 'material') sandChosen = true
      if (id === 'mechanism' || id === 'machine' || id === 'scout') editor.camera.show()
      editor.light.show()
      settings.apply(id)
    }

  menu.onchange = () => {
    if (menu.value === 'import') {
      choose(choices.useModel)
      input('model').click()
      return
    }
    if (Object.hasOwn(artifacts, menu.value)) choices.artifact = menu.value as Artifact
    choose(menu.value === 'local')
    settings.apply('artifact')
  }
  input('model').onchange = async () => {
    const file = input('model').files?.[0]
    if (!file) return
    const main = mainArea()
    editor.playback.stop()
    main.inert = true
    button('export').disabled = true
    say('Loading object…')
    try {
      const next = await readModel(await file.arrayBuffer())
      const previous = choices.model
      choices.model = next
      localOption.textContent = file.name
      localOption.hidden = false
      say('')
      choose(true)
      settings.apply('artifact')
      previous?.dispose()
    } catch (error) {
      say(error instanceof Error ? error.message : 'Could not open this object.')
    } finally {
      input('model').value = ''
      main.inert = false
      editor.refresh()
    }
  }

  return {
    get sandChosen() { return sandChosen },
    choose,
    fallBack() {
      if (art.canImport || importOption.disabled) return false
      importOption.disabled = localOption.disabled = true
      importOption.textContent = 'GLB needs WebGL 2'
      if (!choices.useModel) return false
      choose(false)
      art.configure(settings.read())
      say('WebGL stopped, so the earlier object is back on the table.')
      return true
    },
  }
}

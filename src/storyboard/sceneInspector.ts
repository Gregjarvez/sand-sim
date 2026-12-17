import { sceneLimit } from '../ai/storyboard.ts'
import { choice } from '../ui/choice.ts'
import { diagram } from '../ui/diagrams.ts'
import { entrances, insertScene, moveScene, newId, removeScene, type Scene } from './board.ts'
import type { BoardEditor, SceneInspector } from './boardEditor.ts'
import { get, input, select, textarea } from './elements.ts'
import { fitFrame } from './imageFilm.ts'

const holds = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1} s</option>`).join('')

export const scenePanel = `
      <section id="board-scene" role="tabpanel" aria-labelledby="board-tab-scene" hidden>
        <p id="scene-none" class="note">No scene selected.</p>
        <div id="scene-fields">
          <div class="side-head"><h3 id="scene-heading"></h3>
            <button class="icon" id="scene-earlier" title="Move earlier (⌥←)" aria-label="Move earlier"><i data-lucide="chevron-left"></i></button>
            <button class="icon" id="scene-later" title="Move later (⌥→)" aria-label="Move later"><i data-lucide="chevron-right"></i></button>
          </div>
          <div class="field" id="scene-entrance-field"><label for="scene-entrance">Transition</label><select id="scene-entrance">
            ${Object.entries(entrances).map(([key, name]) => `<option value="${key}">${name}</option>`).join('')}
          </select></div>
          <div id="scene-subject" hidden>
            <canvas width="600" height="408" aria-label="The part of the last image that stays"></canvas>
            <p class="note">Click the part to keep.</p>
            <div class="field slider"><label for="scene-radius">Size</label><output></output><input id="scene-radius" type="range" min="3" max="50"></div>
          </div>
          <div class="field"><label for="scene-hold">Hold</label><select id="scene-hold"><option value="">Auto</option>${holds}</select></div>
          <details id="scene-crop">
            <summary>Crop and align</summary>
            <canvas width="600" height="408" aria-label="Cropped image"></canvas>
            <label class="check switch" id="scene-ghost-field"><input id="scene-ghost" type="checkbox" checked><span>Show the last image over it</span></label>
            ${(['zoom', 'x', 'y'] as const).map(key => `<div class="field slider"><label for="scene-${key}">${{ zoom: 'Zoom', x: 'Across', y: 'Down' }[key]}</label><output></output><input id="scene-${key}" type="range" min="${key === 'zoom' ? 100 : 0}" max="${key === 'zoom' ? 180 : 100}"></div>`).join('')}
          </details>
          <p class="note" id="scene-rehearsal" hidden></p>
          <label class="stacked" for="scene-direction">Direction</label>
          <textarea id="scene-direction" rows="3" maxlength="500" placeholder="What to keep, or reveal last…"></textarea>
          <div class="row scene-actions">
            <button class="bordered" id="scene-save" title="Save this image"><i data-lucide="download"></i>Save</button>
            <button class="bordered" id="scene-copy"><i data-lucide="copy"></i>Duplicate</button>
            <button class="bordered danger" id="scene-remove"><i data-lucide="trash-2"></i>Remove</button>
          </div>
        </div>
      </section>`

const entranceNotes = {
  auto: 'Keeps the shapes both scenes share and moves the rest',
  carry: 'Reshapes the last scene into this one',
  isolate: 'Clears everything but one part of the last scene',
  clear: 'Sweeps the tray empty first',
}
type Panel = Parameters<SceneInspector['open']>[0]
const panels: Panel[] = ['chat', 'scene', 'film']

const slider = (name: string) => input('scene-' + name)
function fill(range: HTMLInputElement) {
  range.style.setProperty('--v', 100 * (range.valueAsNumber - +range.min) / (+range.max - +range.min) + '%')
  range.parentElement!.querySelector('output')!.textContent = range.value + '%'
}

// The side panel, and the settings of the selected scene in it.
export function sceneInspector(
  editor: Pick<BoardEditor, 'open' | 'record' | 'canvas' | 'render'>,
): SceneInspector {
  const { open, record } = editor
  choice(select('scene-entrance'), {
    layout: 'stack', tips: entranceNotes,
    art: { auto: diagram('auto'), carry: diagram('carry'), isolate: diagram('isolate'), clear: diagram('clear') },
  })
  const selected = () => open.board.scenes.find(s => s.id === open.selected)

  function openPanel(panel: Panel) {
    for (const name of panels) {
      get('board-' + name).hidden = name !== panel
      const tab = get('board-tab-' + name)
      tab.setAttribute('aria-selected', String(name === panel))
      tab.tabIndex = name === panel ? 0 : -1
    }
    if (panel === 'scene') show()
  }
  for (const name of panels) {
    const tab = get('board-tab-' + name)
    tab.onclick = () => openPanel(name)
    tab.onkeydown = event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      const to = panels[(panels.indexOf(name) + (event.key === 'ArrowRight' ? 1 : 2)) % 3]
      openPanel(to)
      get('board-tab-' + to).focus()
    }
  }

  function show() {
    if (get('board-scene').hidden) return
    const { scenes } = open.board
    const scene = selected()
    get('scene-none').hidden = !!scene
    get('scene-fields').hidden = !scene
    if (!scene) return
    const i = scenes.indexOf(scene)
    const before = scenes[i - 1]
    const review = get('scene-rehearsal')
    review.textContent = open.sand[scene.id]?.note ?? ''
    review.hidden = !review.textContent || open.working.has(scene.id)
    get('scene-heading').textContent = 'Scene ' + (i + 1) + ' of ' + scenes.length
    get('scene-earlier').disabled = !i
    get('scene-later').disabled = i === scenes.length - 1
    get('scene-entrance-field').hidden = !i
    const way = scene.entrance ?? 'auto'
    select('scene-entrance').value = way
    select('scene-hold').value = scene.hold?.toString() ?? ''
    get('scene-subject').hidden = !i || way !== 'isolate' || !before?.image
    if (!get('scene-subject').hidden) showSubject(scene, before)
    get('scene-crop').hidden = get('scene-save').hidden = !scene.image
    if (scene.image) showCrop(scene, before)
    const note = textarea('scene-direction')
    if (note.value !== (scene.direction ?? '')) note.value = scene.direction ?? ''
  }
  // The part of the previous picture that stays while the rest is cleared.
  function showSubject(scene: Scene, before: Scene) {
    const { x, y, radius } = scene.subject ?? { x: 50, y: 50, radius: 15 }
    const ctx = get('scene-subject').querySelector('canvas')!.getContext('2d')!
    ctx.drawImage(fitFrame(before, 600, 408), 0, 0)
    ctx.beginPath()
    ctx.rect(0, 0, 600, 408)
    ctx.arc(6 * x, 4.08 * y, 6 * radius, 0, 2 * Math.PI)
    ctx.fillStyle = '#0009'
    ctx.fill('evenodd')
    slider('radius').valueAsNumber = radius
    fill(slider('radius'))
  }
  function showCrop(scene: Scene, before: Scene | undefined) {
    const ctx = get('scene-crop').querySelector('canvas')!.getContext('2d')!
    ctx.globalAlpha = 1
    ctx.drawImage(fitFrame(scene, 600, 408), 0, 0)
    get('scene-ghost-field').hidden = !before?.image
    if (before?.image && slider('ghost').checked) {
      ctx.globalAlpha = 0.45
      ctx.drawImage(fitFrame(before, 600, 408), 0, 0)
    }
    for (const key of ['zoom', 'x', 'y'] as const) {
      slider(key).valueAsNumber = scene[key]
      fill(slider(key))
    }
    slider('x').disabled = slider('y').disabled = scene.zoom === 100
  }

  const change = (apply: (scene: Scene) => void) => record.edit(() => { const scene = selected(); if (scene) apply(scene) })
  select('scene-entrance').onchange = () => change(s => {
    const way = select('scene-entrance').value as NonNullable<Scene['entrance']>
    s.entrance = way === 'auto' ? undefined : way
  })
  select('scene-hold').onchange = () => change(s => { s.hold = Number(select('scene-hold').value) || undefined })
  get('scene-subject').querySelector('canvas')!.onclick = event => change(s => {
    const { clientWidth, clientHeight } = event.target as HTMLElement
    s.subject = {
      x: Math.round(100 * event.offsetX / clientWidth),
      y: Math.round(100 * event.offsetY / clientHeight),
      radius: s.subject?.radius ?? 15,
    }
  })
  slider('ghost').onchange = show
  get('scene-crop').ontoggle = show
  // One undo step per drag of a slider, saved as it moves.
  for (const key of ['zoom', 'x', 'y', 'radius'] as const) {
    let held = false
    slider(key).oninput = () => {
      const scene = selected()
      if (!scene) return
      if (!held) record.remember()
      held = true
      const value = slider(key).valueAsNumber
      if (key === 'radius') scene.subject = { x: 50, y: 50, ...scene.subject, radius: value }
      else scene[key] = value
      record.changed()
      editor.render()
    }
    slider(key).onchange = () => { held = false }
  }
  const note = textarea('scene-direction')
  record.track(note)
  note.oninput = () => {
    const scene = selected()
    if (!scene) return
    scene.direction = note.value || undefined
    record.changed()
  }
  for (const [name, step] of [['earlier', -1], ['later', 1]] as const)
    get('scene-' + name).onclick = () => {
      const i = open.board.scenes.findIndex(s => s.id === open.selected)
      record.edit(() => moveScene(open.board, open.selected!, i + step))
      editor.canvas.reveal(open.selected!)
    }
  get('scene-copy').onclick = () => {
    const scene = selected()
    const { scenes } = open.board
    if (!scene || scenes.length >= sceneLimit) return
    const copy = { ...scene, id: newId() }
    record.edit(() => insertScene(open.board, copy, scenes.indexOf(scene) + 1))
    open.selected = copy.id
    editor.render()
    editor.canvas.reveal(copy.id)
  }
  get('scene-remove').onclick = () => record.edit(() => removeScene(open.board, open.selected!))
  get('scene-save').onclick = () => {
    const scene = selected()
    if (!scene?.image) return
    const link = document.createElement('a')
    link.download = (open.board.scenes.indexOf(scene) + 1) + '-' + (scene.title || 'scene') + '.' + scene.picture!.split('.')[1]
    link.href = scene.image.src
    link.click()
  }

  return { show, open: openPanel }
}

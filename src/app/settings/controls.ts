import { panel, type Control, type Values } from '../../ai/controls.ts'
import { clampView, type Axis } from '../../camera/camera.ts'
import { orientationOf, type Format, type Orientation } from '../../camera/delivery.ts'
import { automaticViews, type AutomaticView } from '../../camera/framing.ts'
import type { Elbow } from '../../robot/pivot.ts'
import type { Artifact } from '../../stage/stage.ts'
import { viewKeys } from '../camera/view.ts'
import { get, input, updateRange } from '../dom.ts'
import type { Controls, Editor } from '../editor.ts'

// Set several controls at once, for the AI Director and for undo.
export function filmControls(
  editor: Pick<Editor, 'choices' | 'settings' | 'frame' | 'camera' | 'table' | 'light' | 'arm' | 'exporter'>,
): Controls {
  const { choices } = editor
  return {
    // Only restore settings touched by this suggestion. Ordinary drawing undo
    // should leave later manual lighting and sound choices alone.
    prior(changes) {
      if (!changes) return
      const current = panel(choices.elbow, editor.frame.format())
      const before: Values = {}
      for (const id of Object.keys(changes) as Control[]) {
        if (id === 'camera' || id.startsWith('view-')) {
          before.camera = current.camera.value
          if (before.camera === 'custom' && choices.view) {
            for (const key of viewKeys) before[`view-${key}`] = String(choices.view[key])
          }
        } else before[id] = current[id].value
      }
      return before
    },

    // Set the whole batch before recomputing the film clock and redrawing.
    set(changes) {
      // Turn the frame first, so a camera in the same edit is placed for it.
      if (changes.orientation) editor.frame.orient(changes.orientation as Orientation, false)
      if (changes['drawing-axis']) editor.frame.lay(changes['drawing-axis'] as Axis, false)
      for (const id of Object.keys(changes) as Control[]) {
        const value = changes[id]!
        if (id === 'orientation' || id === 'drawing-axis') continue
        if (id === 'elbow') choices.elbow = value as Elbow
        else if (id === 'format') {
          editor.frame.orient(orientationOf(value as Format, choices.orientation), false)
          editor.frame.choose(value as Format)
        } else if (id === 'artifact') {
          if (value !== 'local') choices.artifact = value as Artifact
          editor.table.choose(value === 'local')
        } else if (id === 'camera') {
          const presets = editor.camera.presets()
          choices.tracking = Object.hasOwn(automaticViews, value) ? value as AutomaticView : undefined
          choices.view = value === 'flat' ? undefined : { ...(presets[value as keyof typeof presets] ?? presets.crane) }
        } else if (!id.startsWith('view-')) {
          const control = get<HTMLInputElement | HTMLSelectElement>(id)
          if (control.type === 'checkbox') (control as HTMLInputElement).checked = value === 'true'
          else control.value = value
          if (id === 'volume' || id.endsWith('-volume')) control.dispatchEvent(new Event('input'))
          if (id === 'feed' || id === 'vibration') {
            get(id + '-value').textContent = value + '%'
            updateRange(input(id))
          }
          if (id === 'glow-strength' || id === 'glow-pool') {
            control.parentElement!.querySelector('output')!.textContent = value + '%'
            updateRange(input(id))
          }
        }
      }
      for (const key of viewKeys) {
        const value = changes[`view-${key}`]
        if (value === undefined) continue
        choices.tracking = undefined
        choices.view = clampView({ ...(choices.view ?? editor.camera.presets().crane), [key]: Number(value) })
      }
      editor.camera.show()
      editor.arm.show()
      editor.light.show()
      editor.light.explain()
      editor.exporter.showKind()
      editor.settings.save()
    },
  }
}

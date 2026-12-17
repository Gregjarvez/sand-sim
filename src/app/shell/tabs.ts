import { button, get, inspectorPanels } from '../dom.ts'
import type { Editor, Tabs } from '../editor.ts'

// The Inspector's tabs, in the order a film is usually made: a drawing by
// hand or from a photo, the stage it is drawn on, how it is filmed and how it
// sounds. The app bar opens the storyboard, where films of several pictures
// are made with AI, as a page.
export const tabs = {
  draw: ['Draw', 'pencil-line'],
  photo: ['Photo', 'image'],
  stage: ['Stage', 'lamp-desk'],
  camera: ['Camera', 'video'],
  sound: ['Sound', 'audio-lines'],
} as const
export type Tab = keyof typeof tabs
export const tabNames = Object.keys(tabs) as Tab[]

// Show one Inspector tab. Context such as inspecting the arm or loading a
// photo brings its tab forward so the matching controls are in view.
export function inspectorTabs(editor: Pick<Editor, 'settings'>): Tabs {
  const panels = inspectorPanels()
  let current: Tab = 'draw'
  function show(next: Tab, focus = false) {
    if (next !== current) panels.scrollTop = 0
    current = next
    for (const key of tabNames) {
      const on = key === next
      const item = button('tab-' + key)
      item.setAttribute('aria-selected', String(on))
      item.tabIndex = on ? 0 : -1
      get('panel-' + key).hidden = !on
      if (on && focus) item.focus()
    }
  }
  for (const key of tabNames)
    button('tab-' + key).onclick = () => {
      show(key)
      editor.settings.save()
    }
  return {
    get current() {
      return current
    },
    show,
  }
}

// Creative settings only. Never resolve a provider-supplied DOM selector or
// expose file pickers, account settings, downloads or library operations.
export const controls = [
  'light-hue', 'light-tint', 'light-brightness', 'light-cue', 'glow-source', 'glow-strength', 'glow-pool',
  'setting', 'artifact', 'tray', 'material',
  'machine', 'scout', 'mechanism', 'head', 'elbow', 'clearance', 'feed', 'vibration', 'pour',
  'orientation', 'drawing-axis', 'camera', 'move', 'view-orbit', 'view-tilt', 'view-distance', 'view-lens',
  'view-x', 'view-y', 'view-z', 'view-roll', 'view-stop',
  'volume', 'sand-volume', 'joints-volume', 'drawing-volume',
  'speed', 'format', 'quality', 'export-speed', 'sound', 'loudness', 'still-type',
] as const
export type Control = typeof controls[number]
export type Values = Partial<Record<Control, string>>
export type Change = { control: Control; value: string }
type Setting = { value: string } & ({ choices: string[] } | { min: number; max: number; step: number })
export type Panel = Record<Control, Setting>

// Read limits from the same sliders and menus as the human editor.
export function panel(elbow: string, format: string): Panel {
  const result = {} as Panel
  for (const id of controls) {
    if (id === 'elbow') {
      result[id] = { value: elbow, choices: ['left', 'right'] }
    } else if (id === 'format') {
      const radios = document.querySelectorAll<HTMLInputElement>('input[name=format]')
      result[id] = { value: format, choices: [...radios].map(r => r.value) }
    } else {
      const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement
      if (el instanceof HTMLSelectElement) {
        const choices = [...el.options].filter(o => !o.hidden && !o.disabled && !['import', 'local'].includes(o.value))
        result[id] = { value: el.value, choices: choices.map(o => o.value) }
      } else if (el.type === 'checkbox') {
        result[id] = { value: String(el.checked), choices: ['true', 'false'] }
      } else {
        result[id] = { value: el.value, min: +el.min, max: +el.max, step: Number(el.step || 1) }
      }
    }
  }
  return result
}

export function validateChanges(scene: Panel, changes: Change[] = []): Values {
  const result: Values = {}
  for (const { control, value } of changes) {
    if (!controls.includes(control) || Object.hasOwn(result, control)) throw Error('Unknown or repeated Studio control.')
    const rule = scene[control]
    const n = Number(value)
    const valid = 'choices' in rule
      ? rule.choices.includes(value)
      : /^-?\d+(\.\d+)?$/.test(value) && n >= rule.min && n <= rule.max &&
        Math.abs((n - rule.min) / rule.step - Math.round((n - rule.min) / rule.step)) < 1e-6
    if (!valid) throw Error('Invalid value for ' + control + '. Ask Studio to revise the edit.')
    result[control] = value
  }
  return result
}

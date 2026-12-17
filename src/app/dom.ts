// Small helpers for the controls the page is made of. Elements are looked up
// by id, which the browser tests also use.
export const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const button = (id: string) => get<HTMLButtonElement>(id)
export const input = (id: string) => get<HTMLInputElement>(id)
export const select = (id: string) => get<HTMLSelectElement>(id)

// The choices of a menu, for markup.
export const options = (choices: Record<string, string>) =>
  Object.entries(choices)
    .map(([value, name]) => `<option value="${value}">${name}</option>`)
    .join('')

export const toggle = (id: string, on: boolean) => button(id).setAttribute('aria-pressed', String(on))
export const pressed = (id: string) => button(id).getAttribute('aria-pressed') === 'true'

// Fill a slider's track up to its value.
export function updateRange(range: HTMLInputElement) {
  range.style.setProperty(
    '--v',
    (100 * (range.valueAsNumber - Number(range.min))) / (Number(range.max) - Number(range.min)) + '%',
  )
}

// The same for a slider in percent, with its label.
export function showPercent(range: HTMLInputElement) {
  updateRange(range)
  range.parentElement!.querySelector('output')!.textContent = range.value + '%'
}

// Tell the user something. shell/status.ts shows it as a toast.
export const say = (text: string) => { get('status').textContent = text }

export const filmCanvas = () => document.querySelector<HTMLCanvasElement>('.frame canvas')!
export const mainArea = () => document.querySelector('main')!
export const inspectorPanels = () => document.querySelector<HTMLElement>('.panels')!

export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')

export function download(blob: Blob, name: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

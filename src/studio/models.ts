import { studioModels, type ModelList } from './client.ts'
import type { Brief } from './contract.ts'

const key = (provider: string) => 'sand-studio.model.' + provider

// The Model menu follows the AI provider. Each provider remembers its own
// choice on this device; "CLI default" leaves the choice to the CLI.
let available: ReturnType<typeof studioModels> | undefined
export function modelPicker(prefix = 'image') {
  const provider = document.getElementById(prefix + '-provider') as HTMLSelectElement
  const model = document.getElementById(prefix + '-model') as HTMLSelectElement
  let list: ModelList | undefined
  function fill() {
    const choices = list?.[provider.value as Brief['provider']] ?? []
    let saved = ''
    try {
      saved = localStorage.getItem(key(provider.value)) ?? ''
    } catch {
      // Storage blocked: start from the CLI default.
    }
    model.replaceChildren(new Option('CLI default', ''), ...choices.map((c) => new Option(c.label, c.id)))
    model.value = choices.some((c) => c.id === saved) ? saved : ''
  }
  provider.addEventListener('change', fill)
  model.addEventListener('change', () => {
    try {
      localStorage.setItem(key(provider.value), model.value)
    } catch {
      // The choice still applies for this session.
    }
  })
  fill()
  void (available ??= studioModels()).then((models) => {
    list = models
    fill()
  })
  return {
    // The chosen model id, or undefined for the CLI default.
    get: () => model.value || undefined,
    label: (from: Brief['provider'], id: string) => list?.[from]?.find((c) => c.id === id)?.label ?? id,
  }
}

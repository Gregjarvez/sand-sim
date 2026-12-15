import { studioModels, type ModelList } from './client.ts'
import type { Brief } from './contract.ts'

type Provider = Brief['provider']
const key = (provider: string) => 'sand-studio.model.' + provider
const field = (name: string) => document.getElementById('image-' + name) as HTMLSelectElement

// One provider and model serve the chat, the AI Director and both
// composers. The menus live in the Studio sheet.
export const modelFields = `
<div class="ai-pick" title="Used by Studio chat, AI Director and the composers. Model access depends on your CLI account.">
  <select id="image-provider" aria-label="AI provider">
    <option value="codex">Codex CLI</option><option value="claude">Claude Code CLI</option>
  </select>
  <select id="image-model" aria-label="Model"></select>
</div>`

// A feature that asks the AI names the choice and links to the menus.
export const modelLink = `
<p class="ai-using">Uses <button type="button" class="link" data-ai-model title="Choose the AI provider and model in Studio"></button></p>`

// The provider, and the model id or undefined for the CLI default.
export const chosenModel = () => ({
  provider: field('provider').value as Provider,
  model: field('model').value || undefined,
})

// The Model menu follows the AI provider. Each provider remembers its own
// choice on this device; "CLI default" leaves the choice to the CLI.
export function modelPicker(open: () => void) {
  const provider = field('provider')
  const model = field('model')
  const links = document.querySelectorAll<HTMLButtonElement>('[data-ai-model]')
  let list: ModelList | undefined
  function name() {
    for (const link of links)
      link.textContent = provider.selectedOptions[0].text + ' · ' + model.selectedOptions[0].text
  }
  function fill() {
    const choices = list?.[provider.value as Provider] ?? []
    let saved = ''
    try {
      saved = localStorage.getItem(key(provider.value)) ?? ''
    } catch {
      // Storage blocked: start from the CLI default.
    }
    model.replaceChildren(new Option('CLI default', ''), ...choices.map((c) => new Option(c.label, c.id)))
    model.value = choices.some((c) => c.id === saved) ? saved : ''
    name()
  }
  provider.addEventListener('change', fill)
  model.addEventListener('change', () => {
    try {
      localStorage.setItem(key(provider.value), model.value)
    } catch {
      // The choice still applies for this session.
    }
    name()
  })
  for (const link of links) link.onclick = open
  fill()
  void studioModels().then((models) => {
    list = models
    fill()
  })
  return {
    label: (from: Provider, id: string) => list?.[from]?.find((c) => c.id === id)?.label ?? id,
  }
}

// The menus that pick the AI provider and its model.
type Provider = 'codex' | 'claude'
type Models = Record<Provider, { id: string, label: string }[]>
const key = (provider: string) => 'sand-studio.model.' + provider
const field = (name: string) => document.getElementById('image-' + name) as HTMLSelectElement

// One provider and model serve the AI Director and the storyboard. These menus sit in the Photo tab.
export const modelFields = `
<div class="ai-pick" title="Shared with the storyboard. Models depend on your CLI account.">
  <select id="image-provider" aria-label="AI provider">
    <option value="codex">Codex CLI</option><option value="claude">Claude Code CLI</option>
  </select>
  <select id="image-model" aria-label="Model"></select>
</div>`

// The same two menus on the storyboard, where the Photo tab is out of reach.
export const modelPair = `
<div class="ai-pick" data-ai-pair><select aria-label="AI provider for this page"></select><select aria-label="Model for this page"></select></div>`

// The provider, and the model id or undefined for the CLI default.
export const chosenModel = () => ({
  provider: field('provider').value as Provider,
  model: field('model').value || undefined,
})

// Say who receives a request, beside the button that sends it.
export const providerName = () => field('provider').value === 'claude' ? 'Claude' : 'Codex'
export function onProvider(show: (name: string) => void) {
  field('provider').addEventListener('change', () => show(providerName()))
  show(providerName())
}

// The Model menu follows the AI provider. Each provider remembers its own
// choice on this device; "CLI default" leaves the choice to the CLI.
export function modelPicker(load: () => Promise<Models | undefined>) {
  const provider = field('provider')
  const model = field('model')
  let list: Models | undefined
  const pairs = [...document.querySelectorAll('[data-ai-pair]')].map(pair => [...pair.querySelectorAll('select')])
  for (const pair of pairs)
    [provider, model].forEach((source, i) => {
      pair[i].onchange = () => {
        source.value = pair[i].value
        source.dispatchEvent(new Event('change', { bubbles: true }))
      }
    })
  function mirror() {
    for (const pair of pairs)
      [provider, model].forEach((source, i) => {
        pair[i].replaceChildren(...[...source.options].map(o => new Option(o.text, o.value)))
        pair[i].value = source.value
      })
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
    mirror()
  }
  provider.addEventListener('change', fill)
  model.addEventListener('change', () => {
    try {
      localStorage.setItem(key(provider.value), model.value)
    } catch {
      // The choice still applies for this session.
    }
    mirror()
  })
  fill()
  void load().then((models) => {
    list = models
    fill()
  })
  return {
    label: (from: Provider, id: string) => list?.[from]?.find((c) => c.id === id)?.label ?? id,
  }
}

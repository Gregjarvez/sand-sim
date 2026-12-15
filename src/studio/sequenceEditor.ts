import { examples } from './sequenceExamples.ts'
import { requestStudio } from './client.ts'
import { compileSequence, sequencePlan, type SequencePlan } from './sequence.ts'
import { scenes } from '../lightbox/composition.ts'
import { applyContact, bareSeed } from '../lightbox/grains.ts'
import { gestures } from '../lightbox/gesture.ts'
import { sand, type Stroke } from '../lightbox/sand.ts'
import { warmLight } from '../lightbox/backlight.ts'
import type { Brief } from './contract.ts'

export const sequencePanel = `
  <details id="ai-artist">
    <summary>Stylised strokes with AI</summary>
    <fieldset id="artist-fields">
      <div class="field"><label for="artist-example">AI examples</label>
        <select id="artist-example"><option value="">Preview locally…</option></select>
      </div>
      <p class="note">Describe a transformation or give the artist up to four images to connect.</p>
      <div class="field"><label for="artist-style">Approach</label>
        <select id="artist-style"><option>Conceptual</option><option>Abstract</option></select>
      </div>
      <textarea id="artist-idea" rows="3" maxlength="1200" aria-label="Composition idea" placeholder="A drop of water becomes a vibrating string, then a bird taking flight…"></textarea>
      <div class="row">
        <button class="link" id="artist-upload">Add references</button>
        <button class="link" id="artist-clear" hidden>Clear</button>
        <input type="file" id="artist-files" accept="image/*" multiple hidden>
      </div>
      <img id="artist-sheet" alt="Reference images in scene order" hidden>
      <div class="field"><label for="artist-provider">AI artist</label>
        <select id="artist-provider"><option value="codex">Codex CLI</option><option value="claude">Claude Code CLI</option></select>
      </div>
      <div class="field"><label for="artist-model">Model</label><select id="artist-model"></select></div>
      <p class="note">Generate sends your idea and the reference sheet to the selected provider. Review the sand before applying.</p>
      <button id="artist-generate" class="primary">Generate composition</button>
    </fieldset>
    <button class="wide" id="artist-cancel" hidden>Cancel</button>
    <p id="artist-status" role="status" class="note"></p>
    <div id="artist-preview"></div>
    <button class="primary" id="artist-apply" hidden>Apply composition</button>
    <p class="note" id="artist-warning" hidden>Replaces the film in one undoable edit. Sets the frame to 16:9 with the pivot arm.</p>
  </details>`

async function sheet(files: File[]) {
  const canvas = document.createElement('canvas')
  const columns = files.length === 1 ? 1 : 2
  canvas.width = 480 * columns
  canvas.height = 360 * Math.ceil(files.length / columns)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#181818'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  for (const [i, file] of files.entries()) {
    const image = await createImageBitmap(file)
    const scale = Math.min(470 / image.width, 350 / image.height)
    const w = image.width * scale, h = image.height * scale
    ctx.drawImage(image, (i % columns) * 480 + (480 - w) / 2, Math.floor(i / columns) * 360 + (360 - h) / 2, w, h)
    image.close()
  }
  return canvas.toDataURL('image/jpeg', 0.82)
}

// Work on a separate, continuous bed so even an abandoned proposal leaves
// the open film and its history untouched. Yield between batches of grains.
export async function previewScenes(strokes: Stroke[], signal: AbortSignal, captions?: string[]) {
  const bed = sand(bareSeed())
  const cards = document.createDocumentFragment()
  let start = 0
  try {
    for (const [index, scene] of scenes(strokes).entries()) {
      const samples = gestures(strokes.slice(start, scene.end + 1)).samples
      start = scene.end + 1
      let last = performance.now()
      for (const [i, sample] of samples.entries()) {
        applyContact(bed, sample, samples[i - 1] ?? sample)
        if (performance.now() - last > 18) {
          await new Promise(resolve => setTimeout(resolve, 0))
          signal.throwIfAborted()
          last = performance.now()
        }
      }
      bed.paint('river', warmLight, 0)
      const card = document.createElement('figure')
      const canvas = document.createElement('canvas')
      canvas.width = 680
      canvas.height = 462
      canvas.getContext('2d')!.drawImage(bed.canvas, 0, 0, canvas.width, canvas.height)
      const caption = document.createElement('figcaption')
      caption.textContent = captions?.[index] ?? ''
      const label = document.createElement('strong')
      label.textContent = (index + 1) + ' · ' + scene.title
      card.append(canvas, label)
      if (caption.textContent) card.append(caption)
      cards.append(card)
    }
    return cards
  } finally {
    bed.dispose()
  }
}

export function sequenceEditor(apply: (marks: Stroke[]) => void) {
  const get = <T extends HTMLElement = HTMLButtonElement>(key: string) => document.getElementById('artist-' + key) as T
  const fields = get<HTMLFieldSetElement>('fields')
  const idea = get<HTMLTextAreaElement>('idea')
  const style = get<HTMLSelectElement>('style')
  const provider = get<HTMLSelectElement>('provider')
  const model = get<HTMLSelectElement>('model')
  const files = get<HTMLInputElement>('files')
  const image = get<HTMLImageElement>('sheet')
  const status = get<HTMLElement>('status')
  const example = get<HTMLSelectElement>('example')
  examples.forEach((plan, index) => example.add(new Option(plan.title, String(index))))
  let count = 0
  let pending: AbortController | undefined
  let proposal: Stroke[] | undefined
  function clear() {
    proposal = undefined
    get('warning').hidden = get('apply').hidden = true
    get('preview').replaceChildren()
    status.textContent = ''
  }
  idea.oninput = style.onchange = provider.onchange = model.onchange = clear
  get('upload').onclick = () => files.click()
  function clearReferences() {
    clear()
    count = 0
    image.removeAttribute('src')
    image.hidden = get('clear').hidden = true
    get('upload').textContent = 'Add references'
  }
  get('clear').onclick = clearReferences
  files.onchange = async () => {
    const selected = Array.from(files.files ?? [])
    files.value = ''
    if (!selected.length) return
    clearReferences()
    if (selected.length > 4) {
      status.textContent = 'Choose up to four images.'
      return
    }
    fields.disabled = true
    try {
      image.src = await sheet(selected)
      count = selected.length
      image.hidden = get('clear').hidden = false
      get('upload').textContent = 'Replace references'
    } catch {
      status.textContent = 'Could not read a reference. Try a JPEG or PNG.'
    } finally {
      fields.disabled = false
    }
  }
  get('cancel').onclick = () => pending?.abort()
  example.onchange = () => {
    if (example.value) void rehearse(examples[Number(example.value)])
    example.value = ''
  }
  get('generate').onclick = () => void rehearse()
  async function rehearse(sample?: SequencePlan) {
    if (!sample && !idea.value.trim() && !count) {
      status.textContent = 'Enter an idea or add references first.'
      idea.focus()
      return
    }
    clear()
    pending = new AbortController()
    const { signal } = pending
    fields.disabled = true
    get('cancel').hidden = false
    status.textContent = sample ? 'Preparing the example…' : 'Finding a shared shape and planning the gestures…'
    try {
      const answer = sample ?? await requestStudio({
        intent: 'compose', provider: provider.value as Brief['provider'], model: model.value || undefined,
        history: [], scene: '{}', attachment: count ? 'photo' : 'none', image: count ? image.src : undefined,
        question: [style.value === 'Abstract' ? 'Abstract. Explore rhythm, geometry, tension and negative space.'
          : 'Conceptual. Tell a story by changing what the same shape represents.',
          count ? count + ' reference images in reading order.' : '', idea.value.trim()].join(' '),
      }, signal)
      const result = sequencePlan.safeParse(answer)
      if (!result.success) throw Error('Invalid composition. Try a shorter idea.')
      status.textContent = 'Simulating the scene transitions…'
      const strokes = compileSequence(result.data)
      const cards = await previewScenes(strokes, signal, result.data.scenes.map(s => s.meaning))
      signal.throwIfAborted()
      proposal = strokes
      status.textContent = result.data.title + ' · ' + result.data.scenes.length + ' scenes · ' + strokes.length + ' gestures'
      get('preview').replaceChildren(cards)
      get('warning').hidden = get('apply').hidden = false
      status.scrollIntoView({ block: 'nearest' })
    } catch (error) {
      status.textContent = signal.aborted ? 'Cancelled. Your film is unchanged.' : (error as Error).message
    } finally {
      pending = undefined
      fields.disabled = false
      get('cancel').hidden = true
    }
  }
  get('apply').onclick = () => {
    if (!proposal) return
    apply(proposal)
    get('warning').hidden = get('apply').hidden = true
    document.getElementById('ai-artist')!.removeAttribute('open')
    document.getElementById('scene-list')!.scrollIntoView({ block: 'nearest' })
  }
}

import { ImagePlus, Sparkles, X } from 'lucide'
import { automaticJev, rehearsalChecks } from '../ai/autoReview.ts'
import { examples } from './sequenceExamples.ts'
import { requestStudio } from '../ai/client.ts'
import { compositionRevision } from '../ai/repair.ts'
import { compileSequence, sequencePlan, type SequencePlan } from '../ai/sequence.ts'
import { scenes } from '../story/composition.ts'
import { applyContact, bareSeed, grains } from '../sand/grains.ts'
import { gestures } from '../tools/gesture.ts'
import { height, riverProof, width, type Stroke } from '../sand/sand.ts'
import { chosenModel, modelPair, onProvider } from '../ui/modelMenus.ts'
import { choice } from '../ui/choice.ts'
import { icon, relabel } from '../ui/icons.ts'

export const sequencePanel = `
  <div id="ai-artist">
    <fieldset id="artist-fields">
      <textarea id="artist-idea" rows="3" maxlength="1200" aria-label="Idea" placeholder="A drop of water becomes a string, then a bird…"></textarea>
      <div class="row">
        <button class="bordered" id="artist-upload" title="Add up to 4 images"></button>
        <button class="bordered" id="artist-clear" title="Remove images" aria-label="Remove images" hidden></button>
        <input type="file" id="artist-files" accept="image/*" multiple hidden>
        <div class="spacer"></div>
        <select id="artist-example" aria-label="Example"><option value="">Load an example…</option></select>
      </div>
      <img id="artist-sheet" alt="Reference images in scene order" hidden>
      <div class="field"><label for="artist-style">Approach</label>
        <select id="artist-style"><option>Conceptual</option><option>Abstract</option></select>
      </div>
      ${modelPair}
      <button id="artist-generate" class="primary"></button>
      <p class="note"><span id="artist-sends"></span><span id="artist-jev" hidden></span></p>
    </fieldset>
    <button class="wide bordered" id="artist-cancel" hidden>Cancel</button>
    <p id="artist-status" role="status" class="note"></p>
    <div id="artist-preview"></div>
    <div id="artist-foot" hidden>
      <p class="note" id="artist-warning">Opens in 16:9 with the pivot arm. Undo restores your drawing.</p>
      <button class="primary" id="artist-apply">Save and open</button>
    </div>
  </div>`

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
async function previewScenes(plan: SequencePlan, signal: AbortSignal,
  check?: Awaited<ReturnType<typeof rehearsalChecks>>) {
  let strokes = compileSequence(plan)
  let bed = grains(width, height, bareSeed())
  const proof = riverProof()
  const cards = document.createDocumentFragment()
  async function draw(index: number, bed: ReturnType<typeof grains>, plan: SequencePlan, strokes: Stroke[]) {
    const cuts = scenes(strokes)
    const start = index ? cuts[index - 1].end + 1 : 0
    const samples = gestures(strokes.slice(start, cuts[index].end + 1)).samples
    let last = performance.now()
    for (const [i, sample] of samples.entries()) {
      applyContact(bed, sample, samples[i - 1] ?? sample)
      if (performance.now() - last > 18) {
        await new Promise(resolve => setTimeout(resolve, 0))
        signal.throwIfAborted()
        last = performance.now()
      }
    }
    const tray = document.createElement('canvas')
    tray.width = 680
    tray.height = 462
    tray.getContext('2d')!.drawImage(proof.render(bed), 0, 0, tray.width, tray.height)
    return { tray, bed, plan, strokes }
  }
  try {
    for (const [index, scene] of plan.scenes.entries()) {
      signal.throwIfAborted()
      const seed = check && bed.settledSeed()
      const first = await draw(index, bed, plan, strokes)
      const review = await check?.(index, first, scene.meaning, {
        kind: 'composition',
        drawing: { motif: plan.motif, transition: scene.transition, marks: scene.marks },
        async redraw(revision) {
          const { marks } = compositionRevision.parse(revision)
          const revised = { ...plan, scenes: plan.scenes.map((s, i) => i === index ? { ...s, marks } : s) }
          // Compile the whole score to enforce the shared motif and total
          // gesture limits, then replay only this scene on its incoming bed.
          return draw(index, grains(width, height, seed!), revised, compileSequence(revised))
        },
      })
      signal.throwIfAborted()
      const chosen = review?.winner ?? first
      bed = chosen.bed
      plan = chosen.plan
      strokes = chosen.strokes
      const card = document.createElement('figure')
      const caption = document.createElement('figcaption')
      caption.textContent = [scene.meaning, review?.note].filter(Boolean).join(' · ')
      const label = document.createElement('strong')
      label.textContent = (index + 1) + ' · ' + scene.title
      card.append(chosen.tray, label)
      if (caption.textContent) card.append(caption)
      cards.append(card)
    }
    return { cards, strokes }
  } finally {
    proof.dispose()
  }
}

export function sequenceEditor(apply: (marks: Stroke[], title: string, still?: HTMLCanvasElement) => void) {
  const get = <T extends HTMLElement = HTMLButtonElement>(key: string) => document.getElementById('artist-' + key) as T
  const fields = get<HTMLFieldSetElement>('fields')
  const idea = get<HTMLTextAreaElement>('idea')
  const style = get<HTMLSelectElement>('style')
  const files = get<HTMLInputElement>('files')
  const image = get<HTMLImageElement>('sheet')
  const status = get<HTMLElement>('status')
  const example = get<HTMLSelectElement>('example')
  examples.forEach((plan, index) => example.add(new Option(plan.title, String(index))))
  relabel(get('upload'), ImagePlus, 'References')
  get('clear').append(icon(X))
  relabel(get('generate'), Sparkles, 'Generate')
  choice(style)
  onProvider(name => {
    get('sends').textContent = 'Sends your idea and references to ' + name + '.'
    get('jev').textContent = ' Jev sends each sand preview to TypeSafe, and flagged ones to ' + name + ', which may redraw a scene once. May use credits.'
  })
  void automaticJev(AbortSignal.timeout(3000)).then(on => { get('jev').hidden = !on })
  let count = 0
  let pending: AbortController | undefined
  let proposal: { strokes: Stroke[]; title: string } | undefined
  function clear() {
    proposal = undefined
    get('foot').hidden = true
    get('preview').replaceChildren()
    status.textContent = ''
  }
  idea.oninput = style.onchange = clear
  get('upload').onclick = () => files.click()
  function clearReferences() {
    clear()
    count = 0
    image.removeAttribute('src')
    image.hidden = get('clear').hidden = true
    relabel(get('upload'), ImagePlus, 'References')
  }
  get('clear').onclick = clearReferences
  files.onchange = async () => {
    const selected = Array.from(files.files ?? [])
    files.value = ''
    if (!selected.length) return
    clearReferences()
    if (selected.length > 4) {
      status.textContent = 'Choose up to 4 images.'
      return
    }
    fields.disabled = true
    try {
      image.src = await sheet(selected)
      count = selected.length
      image.hidden = get('clear').hidden = false
      relabel(get('upload'), ImagePlus, 'References · ' + count)
    } catch {
      status.textContent = 'Could not read an image. Try a JPEG or PNG.'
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
      status.textContent = 'Add an idea or references first.'
      idea.focus()
      return
    }
    clear()
    pending = new AbortController()
    const { signal } = pending
    fields.disabled = true
    get('cancel').hidden = false
    status.textContent = sample ? 'Loading example…' : 'Planning…'
    try {
      const model = chosenModel()
      const answer = sample ?? await requestStudio({
        intent: 'compose', ...model,
        history: [], scene: '{}', attachment: count ? 'photo' : 'none', image: count ? image.src : undefined,
        question: [style.value === 'Abstract' ? 'Abstract. Explore rhythm, geometry, tension and negative space.'
          : 'Conceptual. Tell a story by changing what the same shape represents.',
          count ? count + ' reference images in reading order.' : '', idea.value.trim()].join(' '),
      }, signal)
      const result = sequencePlan.safeParse(answer)
      if (!result.success) throw Error('That plan did not work. Try a shorter idea.')
      status.textContent = 'Simulating the sand…'
      const check = sample ? undefined : await rehearsalChecks(model, signal, (index, stage) => {
        status.textContent = stage + ' · Scene ' + (index + 1)
      })
      const { cards, strokes } = await previewScenes(result.data, signal, check)
      signal.throwIfAborted()
      proposal = { strokes, title: result.data.title }
      status.textContent = result.data.title + ' · ' + result.data.scenes.length + ' scenes · ' + strokes.length + ' gestures'
      get('preview').replaceChildren(cards)
      get('foot').hidden = false
      status.scrollIntoView({ block: 'nearest' })
    } catch (error) {
      status.textContent = signal.aborted ? 'Cancelled' : (error as Error).message
    } finally {
      pending = undefined
      fields.disabled = false
      get('cancel').hidden = true
    }
  }
  get('apply').onclick = () => {
    if (!proposal) return
    const { strokes, title } = proposal
    apply(strokes, title, [...get('preview').querySelectorAll('canvas')].at(-1))
    clear()
  }
}

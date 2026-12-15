import { requestStudio, thumbnail } from './client.ts'
import { imageStory } from './storyboard.ts'
import { modelPicker } from './models.ts'
import { fitFrame, planFilm, type Frame } from './imageFilm.ts'
import { previewScenes } from './sequenceEditor.ts'
import type { Brief } from './contract.ts'
import type { Stroke } from '../lightbox/sand.ts'

export const storyPanel = `
<details id="board">
  <summary>Compose from images</summary>
  <fieldset id="board-fields">
    <p class="note">Plan a story with AI or import 2–5 images in scene order. Drafts stay in this tab until you reload.</p>
    <textarea id="board-idea" aria-label="Story idea" rows="3" maxlength="1600" placeholder="A child watches a robin through a window. Move outside with the robin, then show it taking flight."></textarea>
    <div class="field"><label for="board-provider">Story planner</label>
      <select id="board-provider"><option value="codex">Codex CLI</option><option value="claude">Claude Code CLI</option></select></div>
    <div class="field"><label for="board-model">Model</label><select id="board-model"></select></div>
    <div class="row"><button class="wide" id="board-plan">Plan story</button>
      <button class="wide" id="board-import">Import images</button></div>
    <input id="board-files" type="file" accept="image/*" multiple hidden>
    <div id="board-review" hidden>
      <input id="board-title" maxlength="48" aria-label="Film title">
      <div class="field"><label for="board-images">Image artist</label>
        <select id="board-images"><option value="gemini">Gemini · Nano Banana 3</option><option value="openai">OpenAI Images</option></select></div>
      <p class="note">Generate sends the scene prompt and preceding image to the selected image provider. Requires a server API key and incurs API charges. Replace images locally for free.</p>
      <button id="board-generate" class="wide">Generate missing images</button>
      <div id="board-scenes"></div>
      <div class="field"><label for="board-method">Photo planner</label>
        <select id="board-method"><option value="classic">Classic</option><option value="local">Local AI</option></select></div>
      <button class="primary" id="board-preview">Preview in sand</button>
    </div>
  </fieldset>
  <button class="wide" id="board-cancel" hidden>Cancel</button>
  <p id="board-status" role="status" class="note"></p>
  <div id="board-sand"></div>
  <div id="board-accept" hidden>
    <button id="board-apply" class="primary">Apply composition</button>
    <p class="note">Replaces the film in one undoable edit. Uses 16:9, river sand and the pivot arm.</p>
  </div>
</details>`

async function decode(source: string | File) {
  const image = new Image()
  image.src = typeof source === 'string' ? source : URL.createObjectURL(source)
  try {
    await image.decode()
    return image
  } catch {
    throw Error('Could not read this image. Try a JPEG or PNG.')
  } finally {
    if (typeof source !== 'string') URL.revokeObjectURL(image.src)
  }
}

export function storyboardEditor(apply: (marks: Stroke[]) => void) {
  const get = <T extends HTMLElement = HTMLButtonElement>(name: string) => document.getElementById('board-' + name) as T
  const models = modelPicker('board')
  const status = get('status')
  const fields = get<HTMLFieldSetElement>('fields')
  const title = get<HTMLInputElement>('title')
  const files = get<HTMLInputElement>('files')
  const method = get<HTMLSelectElement>('method')
  const idea = get<HTMLTextAreaElement>('idea')
  let frames: Frame[] = []
  let proposal: Stroke[] | undefined
  let pending: AbortController | undefined
  function reset() {
    proposal = undefined
    get('sand').replaceChildren()
    get('accept').hidden = true
    status.textContent = ''
  }
  title.oninput = method.onchange = reset
  async function run(job: (signal: AbortSignal) => Promise<void>) {
    if (pending) return
    pending = new AbortController()
    fields.disabled = true
    get('cancel').hidden = false
    try {
      await job(pending.signal)
    } catch (error) {
      status.textContent = pending.signal.aborted ? 'Cancelled. Your film is unchanged.' : (error as Error).message
    } finally {
      pending = undefined
      fields.disabled = false
      get('cancel').hidden = true
    }
  }
  get('cancel').onclick = () => pending?.abort()
  const provider = () => get<HTMLSelectElement>('provider').value as Brief['provider']
  get('plan').onclick = () => run(async signal => {
    if (!idea.value.trim()) throw Error('Describe a story first.')
    status.textContent = 'Planning the scenes…'
    const plan = imageStory.safeParse(await requestStudio({
      intent: 'storyboard', question: idea.value.trim(), attachment: 'none',
      history: [], scene: '{}', provider: provider(), model: models.get(),
    }, signal))
    signal.throwIfAborted()
    if (!plan.success) throw Error('Invalid storyboard. Try a shorter idea.')
    title.value = plan.data.title
    frames = plan.data.scenes.map(scene => ({ ...scene, x: 50, y: 50, zoom: 100 }))
    reset()
    render()
  })
  get('import').onclick = () => files.click()
  files.onchange = () => run(async signal => {
    const selected = Array.from(files.files ?? [])
    files.value = ''
    if (selected.length < 2 || selected.length > 5) throw Error('Choose 2–5 scene images.')
    const imported = await Promise.all(selected.map(async (file, i) => ({
      title: file.name.replace(/\.[^.]+$/, '').slice(0, 48) || 'Scene ' + (i + 1),
      prompt: '', image: await decode(file), x: 50, y: 50, zoom: 100,
    })))
    signal.throwIfAborted()
    frames = imported
    title.value = 'My film'
    reset()
    render()
  })
  async function generate(index: number, signal: AbortSignal) {
    const frame = frames[index]
    if (!frame.prompt.trim()) throw Error('Write an image prompt for scene ' + (index + 1) + '.')
    if (index && !frames[index - 1].image) throw Error('Create the preceding image first.')
    status.textContent = 'Illustrating scene ' + (index + 1) + ' of ' + frames.length + '…'
    const result = await requestStudio({
      imageProvider: get<HTMLSelectElement>('images').value === 'gemini' ? 'gemini' : 'openai',
      intent: 'illustrate', question: frame.prompt, provider: provider(), history: [], scene: '{}',
      attachment: index ? 'photo' : 'none', image: index ? thumbnail(fitFrame(frames[index - 1])) : undefined,
    }, signal)
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(result.image)) throw Error('Invalid image response.')
    const image = await decode(result.image)
    signal.throwIfAborted()
    replace(frame, image)
  }
  function replace(frame: Frame, image: HTMLImageElement) {
    Object.assign(frame, { image, x: 50, y: 50, zoom: 100 })
    reset()
    render()
  }
  get('generate').onclick = () => run(async signal => {
    for (const [i, frame] of frames.entries()) if (!frame.image) await generate(i, signal)
  })
  function render() {
    get('review').hidden = false
    get('generate').hidden = frames.every(f => f.image)
    get('preview').disabled = !get('generate').hidden
    get('scenes').replaceChildren(...frames.map((frame, i) => {
      const card = document.createElement('section')
      card.innerHTML = `
        <label>Scene ${i + 1}<input maxlength="48"></label>
        <textarea rows="3" maxlength="1200" aria-label="Scene ${i + 1} image prompt" placeholder="Describe the picture to generate…"></textarea>
        <div class="picture"></div>
        <div class="row"><button class="link">${frame.image ? 'Regenerate' : 'Generate'}</button>
        <button class="link">Replace locally</button></div>
        <input type="file" hidden accept="image/*">`
      const name = card.querySelector('input')!
      name.value = frame.title
      name.oninput = () => { frame.title = name.value; reset() }
      const prompt = card.querySelector('textarea')!
      prompt.value = frame.prompt
      prompt.oninput = () => { frame.prompt = prompt.value }
      const [create, upload] = card.querySelectorAll('button')
      create.onclick = () => run(signal => generate(i, signal))
      const file = card.querySelector<HTMLInputElement>('[type=file]')!
      upload.onclick = () => file.click()
      file.onchange = () => run(async signal => {
        const source = file.files?.[0]
        file.value = ''
        if (!source) return
        const image = await decode(source)
        signal.throwIfAborted()
        replace(frame, image)
      })
      const actions = document.createElement('div')
      actions.className = 'row'
      if (i) {
        const earlier = document.createElement('button')
        earlier.className = 'link'
        earlier.textContent = 'Move earlier'
        earlier.onclick = () => {
          frames.splice(i, 1)
          frames.splice(i - 1, 0, frame)
          reset()
          render()
        }
        actions.append(earlier)
      }
      if (frame.image) {
        const save = document.createElement('button')
        save.className = 'link'
        save.textContent = 'Save image'
        save.onclick = () => {
          const link = document.createElement('a')
          const source = frame.image!.src
          const format = /^data:image\/(jpeg|png|webp);/.exec(source)?.[1]
          link.download = (i + 1) + '-' + frame.title + '.' + (format ?? 'jpg')
          link.href = format ? source : fitFrame(frame).toDataURL('image/jpeg', 0.95)
          link.click()
        }
        actions.append(save)
        const picture = card.querySelector('.picture')!
        const alignment = document.createElement('details')
        alignment.innerHTML = '<summary>Align image</summary>'
        const paint = () => {
          const canvas = fitFrame(frame)
          if (alignment.open && i && frames[i - 1].image) {
            const ctx = canvas.getContext('2d')!
            ctx.globalAlpha = 0.45
            ctx.drawImage(fitFrame(frames[i - 1]), 0, 0)
          }
          picture.replaceChildren(canvas)
        }
        alignment.ontoggle = paint
        const hint = document.createElement('p')
        hint.className = 'note'
        hint.textContent = (i && frames[i - 1].image ? 'Previous scene overlaid. ' : '') + 'Zoom in to shift the crop.'
        alignment.append(hint)
        for (const key of ['zoom', 'x', 'y'] as const) {
          const label = document.createElement('label')
          label.textContent = { zoom: 'Zoom', x: 'Horizontal', y: 'Vertical' }[key]
          const slider = document.createElement('input')
          slider.type = 'range'
          slider.min = key === 'zoom' ? '100' : '0'
          slider.max = key === 'zoom' ? '180' : '100'
          slider.value = String(frame[key])
          slider.oninput = () => { frame[key] = slider.valueAsNumber; reset(); paint() }
          label.append(slider)
          alignment.append(label)
        }
        card.append(alignment)
        paint()
      }
      card.append(actions)
      return card
    }))
  }
  get('preview').onclick = () => run(async signal => {
    reset()
    const strokes = await planFilm(title.value.trim() || 'My film', frames, method.value === 'local', signal,
      i => { status.textContent = 'Planning scene ' + (i + 1) + ' of ' + frames.length + '…' })
    status.textContent = 'Simulating the full tray…'
    const cards = await previewScenes(strokes, signal)
    signal.throwIfAborted()
    proposal = strokes
    get('sand').replaceChildren(cards)
    get('accept').hidden = false
    status.textContent = frames.length + ' scenes · ' + strokes.length + ' strokes'
    status.scrollIntoView({ block: 'nearest' })
  })
  get('apply').onclick = () => {
    if (!proposal) return
    apply(proposal)
    reset()
    document.getElementById('board')!.removeAttribute('open')
    document.getElementById('scene-list')!.scrollIntoView({ block: 'nearest' })
  }
}

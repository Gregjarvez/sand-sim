import { requestStudio, thumbnail } from './client.ts'
import { imageStory, sceneLimit, type SceneDirection } from './storyboard.ts'
import { chosenModel, modelLink } from './models.ts'
import { fitFrame, planFilm, type Frame, type Rehearsal } from './imageFilm.ts'
import { decode, openDraft, type Draft } from './boardDraft.ts'
import './board.css'
import type { Stroke } from '../lightbox/sand.ts'

export const storyPanel = `
<details id="board" class="composer" name="composer">
  <summary>Compose from images</summary>
  <fieldset id="board-start" disabled>
    <textarea id="board-idea" aria-label="Story idea" rows="4" maxlength="2000" placeholder="Describe the story, visual style and number of scenes…"></textarea>
    ${modelLink}
    <div class="row"><button id="board-plan">Plan story</button><button id="board-import">Import images</button></div>
    <button class="primary" id="board-open">Open storyboard</button>
    <p class="note">One draft saves in this browser, including local images. Plan story replaces the board. Undo restores it during this session.</p>
    <input id="board-files" type="file" accept="image/*" multiple hidden>
  </fieldset>
  <div id="board-home"><div id="board-feedback">
    <p id="board-status" role="status" class="note"></p>
    <button id="board-cancel" hidden>Cancel</button>
  </div></div>
  <dialog id="board-space" aria-label="Storyboard">
    <div class="board-top">
      <strong>Storyboard</strong>
      <input id="board-title" maxlength="48" value="My film" aria-label="Film title">
      <span id="board-saved"></span>
      <button id="board-close">Close</button>
    </div>
    <fieldset id="board-fields">
      <div class="board-tools">
        <button id="board-overview" aria-pressed="false">Overview</button>
        <button id="board-add">+ Scene</button>
        <button id="board-append">Import images</button>
        <button id="board-undo">Undo</button>
        <button id="board-redo">Redo</button>
        <label>Card size <input id="board-zoom" type="range" min="245" max="535" value="340" step="5"></label>
        <button id="board-new">New board</button>
      </div>
      <div id="board-scroll">
        <details id="board-settings">
          <summary>Story &amp; illustration settings</summary>
          <textarea id="board-brief" aria-label="Film direction" rows="3" maxlength="2000" placeholder="Describe the story, recurring characters and style…"></textarea>
          <div class="board-tools">
            <button id="board-replan">Plan story</button>
            <label>Image artist <select id="board-images"><option value="gemini">Gemini · Nano Banana 3</option><option value="openai">OpenAI Images</option></select></label>
          </div>
        </details>
        <p class="note" id="board-cost">Generate sends prompts and the previous image to the image provider and incurs API charges. Import or replace locally for free.</p>
        <div id="board-scenes"></div>
        <div id="board-empty"><strong>Start with a scene</strong><p>Drop images here, add a scene or plan a story above.</p></div>
        <div id="board-sand"></div>
      </div>
    </fieldset>
    <div id="board-footer">
      <div id="board-progress"></div>
      <div class="board-tools">
        <span id="board-count"></span>
        <button id="board-generate">Generate missing images</button>
        <label>Planner <select id="board-method"><option value="classic">Classic</option><option value="local">Local AI</option><option value="director">AI Director</option></select></label>
        <button class="primary" id="board-preview">Preview in sand</button>
        <button class="primary" id="board-apply" hidden>Apply composition</button>
      </div>
      <p class="note" id="board-privacy"></p>
    </div>
  </dialog>
</details>`

export function storyboardEditor(apply: (marks: Stroke[], shots: SceneDirection['shots'][]) => void) {
  const get = <T extends HTMLElement = HTMLButtonElement>(name: string) => document.getElementById('board-' + name) as T
  const status = get('status')
  const fields = get<HTMLFieldSetElement>('fields')
  const title = get<HTMLInputElement>('title')
  const files = get<HTMLInputElement>('files')
  const method = get<HTMLSelectElement>('method')
  const imageProvider = get<HTMLSelectElement>('images')
  const idea = get<HTMLTextAreaElement>('idea')
  const dialog = get<HTMLDialogElement>('space')
  const start = get<HTMLFieldSetElement>('start')
  const brief = get<HTMLTextAreaElement>('brief')
  const grid = get('scenes')
  const undo: Draft[] = [], redo: Draft[] = []
  const directions: Rehearsal['directions'] = new Map()
  let frames: Frame[] = []
  let proposal: Awaited<ReturnType<typeof planFilm>> | undefined
  let pending: AbortController | undefined
  let storage: Awaited<ReturnType<typeof openDraft>> | undefined
  let timer = 0
  let revision = 0
  function snapshot(): Draft {
    return { title: title.value, idea: idea.value, method: method.value, imageProvider: imageProvider.value, frames: frames.map(f => ({ ...f })) }
  }
  function restore(draft: Draft) {
    title.value = draft.title
    brief.value = idea.value = draft.idea
    method.value = draft.method
    imageProvider.value = draft.imageProvider ?? 'gemini'
    frames = draft.frames
    render()
  }
  function save() {
    clearTimeout(timer)
    timer = 0
    const version = revision
    storage?.write(snapshot()).then(() => {
      if (revision === version) get('saved').textContent = 'Saved locally'
    }).catch(() => { get('saved').textContent = 'Draft not saved · check storage' })
  }
  window.addEventListener('pagehide', () => { if (timer) save() })
  void openDraft().then(async db => {
    const draft = await db.read()
    storage = db
    if (draft) restore(draft)
    get('saved').textContent = draft ? 'Saved locally' : 'Saves locally'
  }).catch(() => { get('saved').textContent = 'Draft storage unavailable' })
    .finally(() => { start.disabled = false })
  function remember() {
    undo.push(snapshot())
    if (undo.length > 30) undo.shift()
    redo.length = 0
    get('undo').disabled = false
    get('redo').disabled = true
  }
  function history(from: Draft[], to: Draft[]) {
    const draft = from.pop()
    if (!draft) return
    to.push(snapshot())
    restore(draft)
    reset()
  }
  get('undo').onclick = () => history(undo, redo)
  get('redo').onclick = () => history(redo, undo)
  function invalidatePreview() {
    proposal = undefined
    get('sand').replaceChildren()
    get('apply').hidden = true
    privacy()
    status.textContent = ''
  }
  function reset() {
    invalidatePreview()
    revision++
    if (storage) {
      get('saved').textContent = 'Saving…'
      clearTimeout(timer)
      timer = window.setTimeout(save, 300)
    }
  }
  function open() {
    if (dialog.open) return
    get('progress').append(get('feedback'))
    get<HTMLDetailsElement>('settings').open = !frames.length
    render()
    dialog.showModal()
  }
  dialog.onclose = () => {
    pending?.abort()
    if (timer) save()
    get('home').append(get('feedback'))
  }
  get('open').onclick = open
  get('overview').onclick = () => {
    const compact = grid.classList.toggle('compact')
    get('overview').setAttribute('aria-pressed', String(compact))
    get('scroll').scrollTop = 0
  }
  get('close').onclick = () => dialog.close()
  imageProvider.onchange = reset
  title.oninput = reset
  idea.oninput = () => { brief.value = idea.value; reset() }
  brief.oninput = () => { idea.value = brief.value; reset() }
  method.onchange = () => { reset(); render() }
  function track(input: HTMLInputElement | HTMLTextAreaElement) {
    input.onfocus = () => input.addEventListener('beforeinput', remember, { once: true })
    input.onblur = () => input.removeEventListener('beforeinput', remember)
  }
  for (const input of [title, brief, idea]) track(input)
  get<HTMLInputElement>('zoom').oninput = () => dialog.style.setProperty('--card', get<HTMLInputElement>('zoom').value + 'px')
  async function run(job: (signal: AbortSignal) => Promise<void>) {
    if (pending) return
    pending = new AbortController()
    start.disabled = fields.disabled = title.disabled = method.disabled = true
    get('preview').disabled = get('generate').disabled = get('apply').disabled = true
    get('cancel').hidden = false
    try {
      await job(pending.signal)
    } catch (error) {
      status.textContent = pending.signal.aborted ? 'Cancelled. Your film is unchanged.' : (error as Error).message
    } finally {
      pending = undefined
      start.disabled = fields.disabled = title.disabled = method.disabled = false
      get('generate').disabled = get('apply').disabled = false
      get('cancel').hidden = true
      availability()
    }
  }
  get('cancel').onclick = () => pending?.abort()
  get('replan').onclick = get('plan').onclick = () => run(async signal => {
    if (!idea.value.trim()) throw Error('Describe a story first.')
    status.textContent = 'Planning the scenes…'
    const plan = imageStory.safeParse(await requestStudio({
      intent: 'storyboard', question: idea.value.trim(), attachment: 'none',
      history: [], scene: '{}', ...chosenModel(),
    }, signal))
    signal.throwIfAborted()
    if (!plan.success) throw Error('Invalid storyboard. Try a shorter idea.')
    remember()
    title.value = plan.data.title
    frames = plan.data.scenes.map(scene => ({ ...scene, x: 50, y: 50, zoom: 100 }))
    reset()
    render()
    open()
  })
  get('append').onclick = get('import').onclick = () => files.click()
  files.onchange = () => {
    const selected = Array.from(files.files ?? [])
    files.value = ''
    importFiles(selected)
  }
  function importFiles(selected: File[]) {
    if (!selected.length) return
    void run(async signal => {
      if (frames.length + selected.length > sceneLimit) throw Error('Up to ' + sceneLimit + ' scenes per board.')
      const imported = await Promise.all(selected.map(async (file, i) => ({
        title: file.name.replace(/\.[^.]+$/, '').slice(0, 48) || 'Scene ' + (frames.length + i + 1),
        prompt: '', image: await decode(file), x: 50, y: 50, zoom: 100,
      })))
      signal.throwIfAborted()
      remember()
      frames.push(...imported)
      reset()
      render()
      open()
    })
  }
  for (const event of ['dragenter', 'dragover', 'dragleave', 'drop']) {
    dialog.addEventListener(event, e => {
      e.stopPropagation()
      e.preventDefault()
      if (event === 'drop' && !pending) importFiles(Array.from((e as DragEvent).dataTransfer?.files ?? []))
    })
  }
  function edit(change: () => void, focus?: number) {
    if (pending) return
    remember()
    change()
    reset()
    render()
    if (focus !== undefined) grid.children[focus]?.scrollIntoView({ block: 'nearest' })
  }
  get('new').onclick = () => edit(() => {
    frames = []
    directions.clear()
    title.value = 'My film'
    idea.value = brief.value = ''
    get<HTMLDetailsElement>('settings').open = true
  })
  get('add').onclick = () => edit(() => frames.push({
    title: 'Scene ' + (frames.length + 1), prompt: '', x: 50, y: 50, zoom: 100,
  }), frames.length)
  function move(from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= frames.length) return
    edit(() => frames.splice(to, 0, ...frames.splice(from, 1)), to)
  }
  let dragging = -1
  async function generate(index: number, signal: AbortSignal) {
    const frame = frames[index]
    if (!frame.prompt.trim()) throw Error('Write an image prompt for scene ' + (index + 1) + '.')
    if (index && !frames[index - 1].image) throw Error('Create the preceding image first.')
    status.textContent = 'Illustrating scene ' + (index + 1) + ' of ' + frames.length + '…'
    const result = await requestStudio({
      imageProvider: imageProvider.value === 'gemini' ? 'gemini' : 'openai',
      intent: 'illustrate', question: frame.prompt, provider: chosenModel().provider, history: [], scene: '{}',
      attachment: index ? 'photo' : 'none', image: index ? thumbnail(fitFrame(frames[index - 1])) : undefined,
    }, signal)
    if (!/^data:image\/(jpeg|png|webp);base64,/.test(result.image)) throw Error('Invalid image response.')
    const image = await decode(result.image)
    signal.throwIfAborted()
    replace(frame, image)
  }
  function replace(frame: Frame, image: HTMLImageElement) {
    remember()
    Object.assign(frame, { image, x: 50, y: 50, zoom: 100 })
    reset()
    render()
  }
  get('generate').onclick = () => run(async signal => {
    for (const [i, frame] of frames.entries()) if (!frame.image) await generate(i, signal)
  })
  function availability() {
    get('generate').hidden = frames.every(f => f.image)
    get('preview').disabled = !!pending || frames.length < 2 || !get('generate').hidden
  }
  function privacy() {
    get('privacy').textContent = method.value === 'director'
      ? 'Director sends the brief, scene notes, neighbouring images and simulated tray to the selected Studio model for each scene.'
      : 'Preview locally with at least two images. Apply replaces the film in one undoable edit.'
  }
  function render() {
    availability()
    get('empty').hidden = !!frames.length
    get('undo').disabled = !undo.length
    get('redo').disabled = !redo.length
    get('add').disabled = frames.length >= sceneLimit
    get('count').textContent = frames.length + ' / ' + sceneLimit + ' scenes'
    get('open').textContent = frames.length ? 'Open storyboard · ' + frames.length + ' scenes' : 'Open storyboard'
    privacy()
    if (!frames.length) {
      grid.classList.remove('compact')
      get('overview').setAttribute('aria-pressed', 'false')
    }
    grid.replaceChildren(...frames.map((frame, i) => {
      const card = document.createElement('section')
      card.innerHTML = `
        <div class="board-name"><span draggable="true" title="Drag to reorder">⠿ ${String(i + 1).padStart(2,'0')}</span>
        <input maxlength="48" aria-label="Scene ${i + 1} title"></div>
        <div class="picture"></div>
        <div class="board-links"><button class="link">${frame.image ? 'Regenerate' : 'Generate'}</button>
        <button class="link">Replace locally</button></div>
        <input type="file" hidden accept="image/*">
        <textarea rows="3" maxlength="1200" aria-label="Scene ${i + 1} image prompt" placeholder="Describe the picture to generate…"></textarea>`
      const handle = card.querySelector('span')!
      card.querySelector<HTMLElement>('.picture')!.onclick = () => {
        if (!grid.classList.contains('compact')) return
        get('overview').click()
        card.scrollIntoView({ block: 'nearest' })
      }
      handle.ondragstart = e => {
        if (pending) { e.preventDefault(); return }
        dragging = i
        e.dataTransfer!.setData('text/plain', frame.title)
        e.dataTransfer!.effectAllowed = 'move'
      }
      handle.ondragend = () => { dragging = -1 }
      card.ondragover = e => {
        if (dragging < 0) return
        e.preventDefault()
        card.classList.add('over')
      }
      card.ondragleave = () => card.classList.remove('over')
      card.ondrop = e => {
        if (dragging < 0) return
        e.preventDefault()
        card.classList.remove('over')
        move(dragging, i)
        dragging = -1
      }
      const name = card.querySelector('input')!
      name.value = frame.title
      name.oninput = () => { frame.title = name.value; reset() }
      const prompt = card.querySelector('textarea')!
      prompt.value = frame.prompt
      track(name)
      track(prompt)
      prompt.oninput = () => { frame.prompt = prompt.value; reset() }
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
      actions.className = 'board-links'
      function action(text: string, click: () => void) {
        const button = document.createElement('button')
        button.className = 'link'
        button.textContent = text
        button.onclick = click
        actions.append(button)
      }
      if (i) action('Move earlier', () => move(i, i - 1))
      if (i < frames.length - 1) action('Move later', () => move(i, i + 1))
      action('Remove', () => edit(() => frames.splice(i, 1)))
      const controls = document.createElement('div')
      controls.className = 'board-controls'
      controls.innerHTML = `
        <label>Entrance<select>
          <option value="auto">Auto</option><option value="carry">Carry forward</option>
          <option value="isolate">Clear around</option><option value="clear">Clear tray</option>
        </select></label>
        <label>Hold<select><option value="">Auto</option>${Array.from({length:12}, (_,n) => '<option value="'+(n+1)+'">'+(n+1)+'s</option>').join('')}</select></label>`
      const [entrance, hold] = controls.querySelectorAll('select')
      entrance.parentElement!.hidden = !i
      entrance.value = frame.entrance ?? 'auto'
      hold.value = frame.hold?.toString() ?? ''
      hold.onchange = () => { remember(); frame.hold = Number(hold.value) || undefined; reset() }
      entrance.onchange = () => edit(() => { frame.entrance = entrance.value as Frame['entrance'] }, i)
      card.append(controls)
      if (i && frame.entrance === 'isolate') {
        const subject = frame.subject ?? { x: 50, y: 50, radius: 15 }
        const previous = frames[i - 1]
        const overlay = document.createElement('canvas')
        overlay.width = 340
        overlay.height = 231
        const ctx = overlay.getContext('2d')!
        const base = previous.image && fitFrame(previous, 340, 231)
        const paint = () => {
          ctx.clearRect(0,0,340,231)
          if (base) ctx.drawImage(base,0,0)
          const {x,y,radius} = frame.subject ?? subject
          ctx.beginPath()
          ctx.arc(3.4*x,2.31*y,3.4*radius,0,2*Math.PI)
          ctx.strokeStyle = '#db4610'
          ctx.lineWidth = 2
          ctx.stroke()
        }
        const hint = document.createElement('small')
        hint.textContent = 'Keep this area during clearing. The next drawing can change it.'
        card.append(hint, overlay)
        paint()
        for (const key of ['x','y','radius'] as const) {
          const label = document.createElement('label')
          label.textContent = key === 'radius' ? 'Radius' : key.toUpperCase()
          const slider = document.createElement('input')
          slider.type = 'range'
          slider.min = key === 'radius' ? '3' : '0'
          slider.max = key === 'radius' ? '50' : '100'
          slider.value = String(subject[key])
          slider.onpointerdown = remember
          slider.oninput = () => { frame.subject = { ...(frame.subject ?? subject), [key]: slider.valueAsNumber }; reset(); paint() }
          label.append(slider)
          card.append(label)
        }
      }
      if (method.value === 'director') {
        const note = document.createElement('textarea')
        note.placeholder = 'Director notes · what to keep or reveal last…'
        note.setAttribute('aria-label', 'Scene ' + (i + 1) + ' direction')
        note.maxLength = 500
        note.value = frame.direction ?? ''
        track(note)
        note.oninput = () => { frame.direction = note.value; reset() }
        card.append(note)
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
          slider.onpointerdown = remember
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
    invalidatePreview()
    proposal = await planFilm(title.value.trim() || 'My film', frames, {
      method: method.value as Rehearsal['method'], brief: brief.value, directions,
      progress: i => { status.textContent = 'Planning scene ' + (i + 1) + ' of ' + frames.length + '…' },
      reveal(i, stills, note) {
        const figure = document.createElement('figure')
        const caption = document.createElement('figcaption')
        caption.textContent = (i + 1) + ' · ' + frames[i].title + ' — ' + note
        const canvas = document.createElement('canvas')
        canvas.width = 680
        canvas.height = 462
        const slider = document.createElement('input')
        slider.type = 'range'
        slider.min = '0'
        slider.max = String(stills.length - 1)
        slider.value = slider.max
        slider.setAttribute('aria-label', 'Scene ' + (i+1) + ' transition stages')
        const paint = () => canvas.getContext('2d')!.drawImage(stills[slider.valueAsNumber], 0, 0)
        slider.oninput = paint
        paint()
        const edit = document.createElement('button')
        edit.className = 'link'
        edit.textContent = 'Edit scene ' + (i + 1)
        edit.onclick = () => {
          if (grid.classList.contains('compact')) get('overview').click()
          grid.children[i].scrollIntoView({ block: 'start' })
          grid.children[i].querySelector('textarea')?.focus({ preventScroll: true })
        }
        figure.append(canvas, slider, caption, edit)
        get('sand').append(figure)
      },
    }, signal)
    get('apply').hidden = false
    get('sand').scrollIntoView({ block: 'start' })
    status.textContent = frames.length + ' scenes · ' + proposal.strokes.length + ' strokes · Scrub to review. Apply replaces the film in one undoable edit.'
  })
  get('apply').onclick = () => {
    if (!proposal) return
    apply(proposal.strokes, proposal.shots)
    dialog.close()
    invalidatePreview()
    document.getElementById('board')!.removeAttribute('open')
    document.getElementById('scene-list')!.scrollIntoView({ block: 'nearest' })
  }
}

import { requestStudio, thumbnail } from './client.ts'
import type { Answer, Brief, PhotoPalette } from './contract.ts'
import { respectPalette } from './direction.ts'

export const chatPanel = `
<details class="chat" id="photo-chat">
    <summary>Chat <button id="chat-clear" class="link" type="button">Clear</button></summary>
    <div id="chat-log" role="log" aria-label="Studio conversation"></div>
    <div id="chat-ideas">
      <button class="idea">Plan a drawing from this photo</button>
      <button class="idea">Give this story a stronger opening</button>
      <button class="idea">Give Mica a curious tilt in the opening shot</button>
      <button class="idea">Critique the current frame</button>
      <button class="idea">Change the table light at the reveal</button>
    </div>
    <section id="chat-proposal" hidden>
      <div class="group-head"><h2>Proposed edit</h2></div>
      <div id="chat-changes"></div>
      <div class="row"><button id="chat-apply" class="primary">Apply</button><button id="chat-dismiss" class="bordered">Dismiss</button></div>
    </section>
    <p class="note" id="chat-state" role="status"></p>
    <form id="chat-form">
      <textarea id="chat-question" rows="3" maxlength="2000" aria-label="Message Studio" required placeholder="Ask for drawing, lighting, camera, sound or export edits…"></textarea>
      <div class="row"><select id="chat-attach" aria-label="Attach an image">
        <option value="none">No image</option><option value="photo">Attach photo</option><option value="frame">Attach frame</option>
      </select><button class="primary" id="chat-send">Send</button></div>
    </form>
    <p class="note fine">Send shares recent messages, scene settings, tool positions and the attached image (with a photo's saved plan) with your CLI provider. Usage limits may apply. Shift + Enter adds a line.</p>
</details>`

type Session = {
  scene: { photoPalette: PhotoPalette; userChoseSand: boolean }
  photo?: HTMLCanvasElement
  photoPlan?: Omit<Answer, 'message'>
  direction?: string
  frame: HTMLCanvasElement
  apply: (answer: Answer) => void
}

// Plain-language lines for a proposed edit, shown before it is applied.
export function proposalLines(answer: Answer) {
  const { artist, shots, changes: settings = [], marks = [] } = answer
  const lines: string[] = []
  const line = (text: string) => lines.push(text)
  for (const { control, value } of settings) line(control.replaceAll('-', ' ') + ' → ' + value)
  if (artist) {
    line('Replace drawing · ' + artist.passes + ' refinements')
    line(
      'Detail ' +
        artist.detail +
        '% · Contrast ' +
        artist.contrast +
        '% · Texture ' +
        artist.texture +
        '% · Relief ' +
        artist.relief +
        '%',
    )
    for (const region of artist.regions)
      line(region.label + ' · ' + region.order + ' · ' + region.x + '%, ' + region.y + '%')
  }
  for (const mark of marks) {
    const start = mark.points[0]
    line('Add ' + mark.tool + ' · ' + mark.width + ' px · ' + mark.pressure + '% · starts at ' +
      start.x + '%, ' + start.y + '% · ' + mark.points.length + ' points')
  }
  if (shots.length) line('Story direction')
  for (const s of shots) {
    const acting = () => {
      if (s.acting?.length === 0) line('Clear Mica beats')
      for (const b of s.acting ?? [])
        line('Mica at ' + b.at + '% of shot · ' + b.seconds + 's · ' + b.reaction + ' · ' + b.gesture +
          ' · gaze ' + b.gaze + ' · ears ' + b.ears + (b.pause ? ' · pause ' + b.pause + 's' : '') +
          (b.chirp === 'none' ? '' : ' · ' + b.chirp + ' chirp'))
    }
    const where = (s.phase && s.phase !== 'drawing' ? s.phase + ' ' : '') + s.at
    if (s.angle === 'Keep') {
      line(where + '% · Mica · ' + (s.pip ?? 'acting') + ' · keep existing shot')
      acting()
      continue
    }
    line(
      where +
        '% · ' +
        s.angle +
        ' · ' +
        s.seconds +
        's · ' +
        s.motion +
        ' · ' +
        s.zoom +
        '% · ' +
        s.speed +
        ' · ' +
        s.light + (s.pip ? ' · Mica · ' + s.pip : '') + (['brightness', 'volume', 'orbit', 'stop', 'blend'] as const).map(key => {
          const value = s[key]
          return value == null ? '' : ' · ' + key + ' ' + value
        }).join(''),
    )
    acting()
  }
  return lines
}

export function studioChat(open: () => void, session: () => Session) {
  const get = (id: string) => document.getElementById('chat-' + id)!
  const form = get('form') as HTMLFormElement
  const question = get('question') as HTMLTextAreaElement
  const provider = document.getElementById('image-provider') as HTMLSelectElement
  const model = document.getElementById('image-model') as HTMLSelectElement
  const attach = get('attach') as HTMLSelectElement
  const log = get('log')
  const send = get('send') as HTMLButtonElement
  const state = get('state')
  const proposal = get('proposal')
  const ideas = get('ideas')
  let history: Brief['history'] = []
  let pending: AbortController | undefined
  function clear() {
    history = []
    log.replaceChildren()
    state.textContent = ''
    proposal.hidden = true
    get('apply').onclick = null
    ideas.hidden = false
    attach.value = 'none'
    question.value = ''
  }
  provider.onchange = clear
  // Clear sits in the summary, so it must not also fold the chat.
  get('clear').onclick = (event) => {
    event.preventDefault()
    clear()
  }
  get('dismiss').onclick = () => {
    proposal.hidden = true
    get('apply').onclick = null
  }
  function message(role: 'user' | 'assistant', text: string) {
    const item = document.createElement('p')
    item.className = role
    item.textContent = text
    log.append(item)
    log.scrollTop = log.scrollHeight
  }
  function review(answer: Answer, apply: () => void) {
    const { artist, shots, changes: settings = [], marks = [] } = answer
    if (!artist && !shots.length && !settings.length && !marks.length) return
    const changes = get('changes')
    changes.replaceChildren(...proposalLines(answer).map(text => {
      const p = document.createElement('p')
      p.textContent = text
      return p
    }))
    proposal.hidden = false
    get('apply').textContent = settings.length || marks.length
      ? 'Apply edits'
      : artist ? 'Apply drawing' + (shots.length ? ' & story' : '') : 'Apply story'
    get('apply').onclick = () => {
      try {
        apply()
        proposal.hidden = true
        get('apply').onclick = null
        state.textContent = artist ? 'See Photo for the drawing result.' : 'Edits applied. Undo is available.'
      } catch (error) {
        state.textContent = (error as Error).message
      }
    }
  }
  function draft(text: string, attachment: Brief['attachment']) {
    open()
    if (pending) return
    question.value = text
    attach.value = attachment
    question.focus()
  }
  const prompts = [
    'Propose a drawing and camera story from this photo. Preserve the distinctive features and build anticipation.',
    'Propose camera edits that make the opening more engaging and keep the final reveal clear.',
    'Critique this frame. What would make the action easier to follow?',
    'Start in warm white and dial in a soft blue table light at the reveal. Keep my drawing and camera cuts.',
  ]
  const attachments = ['photo', 'none', 'frame', 'none'] as const
  ideas.querySelectorAll('button').forEach((button, i) => {
    button.onclick = () => draft(prompts[i], attachments[i])
  })
  document.getElementById('discuss-photo')!.onclick = () => {
    const { photoPlan, direction } = session()
    const prompt = photoPlan ? 'Refine the saved drawing and camera plan for this photo.' : prompts[0]
    draft([prompt, direction].filter(Boolean).join(' '), 'photo')
  }
  document.getElementById('discuss-story')!.onclick = () => draft(prompts[1], 'none')
  question.onkeydown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault()
      form.requestSubmit()
    }
  }
  form.onsubmit = async (event) => {
    event.preventDefault()
    if (pending) return pending.abort()
    if (send.disabled) return
    const text = question.value.trim()
    if (!text) return
    const current = session()
    const attachment = attach.value as Brief['attachment']
    const source = attachment === 'photo' ? current.photo : attachment === 'frame' ? current.frame : undefined
    if (attachment === 'photo' && !source) {
      state.textContent = 'Load an image in Photo first, then choose Ask Studio.'
      return
    }
    const image = source && thumbnail(source)
    const request: Brief = {
      question: text,
      scene: JSON.stringify({
        ...current.scene,
        savedPhotoPlan: attachment === 'photo' ? current.photoPlan : undefined,
      }),
      provider: provider.value as Brief['provider'],
      model: model.value || undefined,
      history: history.slice(-10),
      attachment,
      image,
    }
    const controller = new AbortController()
    pending = controller
    question.disabled = provider.disabled = model.disabled = attach.disabled = (get('clear') as HTMLButtonElement).disabled = true
    send.textContent = 'Cancel'
    ideas.hidden = true
    proposal.hidden = true
    state.textContent =
      'Waiting for ' + provider.selectedOptions[0].text + (model.value ? ' · ' + model.selectedOptions[0].text : '') + '…'
    try {
      const answer = respectPalette(await requestStudio(request, controller.signal), current.scene.photoPalette, current.scene.userChoseSand)
      message('user', text + (image ? ' · ' + attach.selectedOptions[0].text : ''))
      message('assistant', answer.message)
      history.push({ role: 'user', text }, { role: 'assistant', text: JSON.stringify(answer).slice(0, 3000) })
      review(answer, () => {
        if (answer.artist && (!session().photo || !current.photo || thumbnail(current.photo) !== image))
          throw Error('The fitted photo changed. Send a new request.')
        current.apply(answer)
      })
      question.value = ''
      attach.value = 'none'
      state.textContent = ''
      if (!get('log').closest('[hidden]')) get('log').scrollIntoView({ block: 'nearest' })
    } catch (error) {
      state.textContent = controller.signal.aborted ? 'Request cancelled.' : (error as Error).message
    } finally {
      pending = undefined
      question.disabled =
        provider.disabled =
        model.disabled =
        attach.disabled =
        (get('clear') as HTMLButtonElement).disabled =
          false
      send.textContent = 'Send'
    }
  }
}

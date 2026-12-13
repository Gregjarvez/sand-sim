import { requestStudio, thumbnail } from './client.ts'
import type { Answer, Brief } from './contract.ts'

export const chatPanel = `
<details class="group" id="photo-chat">
    <summary>Studio chat</summary>
    <div class="row"><button id="chat-clear" class="link">Clear chat</button></div>
    <p class="note">Send shares recent messages, scene settings, tool positions and the selected attachment (including its saved plan for a fitted photo) with this provider using your CLI account. Usage limits may apply.</p>
    <div id="chat-log" role="log" aria-label="Studio conversation"></div>
    <div id="chat-ideas">
      <button class="bordered">Plan a drawing from this photo</button>
      <button class="bordered">Give this story a stronger opening</button>
      <button class="bordered">Critique the current frame</button>
    </div>
    <section id="chat-proposal" hidden>
      <div class="group-head"><h2>Proposed edit</h2></div>
      <div id="chat-changes"></div>
      <div class="row"><button id="chat-apply" class="primary">Apply</button><button id="chat-dismiss" class="bordered">Dismiss</button></div>
    </section>
    <p class="note" id="chat-state" role="status"></p>
    <form id="chat-form">
      <div class="field"><label for="chat-attach">Attach</label><select id="chat-attach">
        <option value="none">No image</option><option value="photo">Fitted photo</option><option value="frame">Current frame</option>
      </select></div>
      <textarea id="chat-question" rows="4" maxlength="2000" aria-label="Message Studio" required placeholder="Ask about the drawing, camera or lighting…"></textarea>
      <div class="row"><span class="note">Shift + Enter for a new line</span><button class="primary" id="chat-send">Send</button></div>
    </form>
</details>`

type Session = {
  scene: object
  photo?: HTMLCanvasElement
  photoPlan?: Pick<Answer, 'artist' | 'shots'>
  direction?: string
  frame: HTMLCanvasElement
  apply: (answer: Answer) => void
}

export function studioChat(open: () => void, session: () => Session) {
  const get = (id: string) => document.getElementById('chat-' + id)!
  const form = get('form') as HTMLFormElement
  const question = get('question') as HTMLTextAreaElement
  const provider = document.getElementById('image-provider') as HTMLSelectElement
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
  get('clear').onclick = clear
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
    const { artist, shots } = answer
    if (!artist && !shots.length) return
    const changes = get('changes')
    changes.replaceChildren()
    function line(text: string) {
      const p = document.createElement('p')
      p.textContent = text
      changes.append(p)
    }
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
    if (shots.length) line('Story inserts · timed to the drawing')
    for (const s of shots)
      line(
        s.at +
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
          s.light,
      )
    proposal.hidden = false
    get('apply').textContent = artist ? 'Apply drawing' + (shots.length ? ' & story' : '') : 'Apply story'
    get('apply').onclick = () => {
      try {
        apply()
        proposal.hidden = true
        get('apply').onclick = null
        state.textContent = artist ? 'See Photo for the drawing result.' : 'Story applied. Undo is available.'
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
  ]
  const attachments = ['photo', 'none', 'frame'] as const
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
      history: history.slice(-10),
      attachment,
      image,
    }
    const controller = new AbortController()
    pending = controller
    question.disabled = provider.disabled = attach.disabled = (get('clear') as HTMLButtonElement).disabled = true
    send.textContent = 'Cancel'
    ideas.hidden = true
    proposal.hidden = true
    state.textContent = 'Waiting for ' + provider.selectedOptions[0].text + '…'
    try {
      const answer = await requestStudio(request, controller.signal)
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
        attach.disabled =
        (get('clear') as HTMLButtonElement).disabled =
          false
      send.textContent = 'Send'
    }
  }
}

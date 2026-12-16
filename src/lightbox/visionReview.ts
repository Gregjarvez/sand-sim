import { automaticRead, directorOpinion } from '../studio/autoReview.ts'
import { readFrame } from '../studio/client.ts'
import { chosenModel } from '../studio/models.ts'
import type { Film } from '../studio/review.ts'
import {
  blindTimes, commonSubjects, drawingLabel, expectedSubject, revealReadings, scenePass, subjectsFor,
  type FrameAnswer, type FrameQuestion, type SceneTarget,
} from '../studio/vision.ts'

type Player = { current(): number; move(time: number): void; capture(time: number): string }
type Mode = 'local' | 'scene' | 'blind'
type Reading = {
  time: number
  answer: FrameAnswer
  scene?: number
  guess?: string
  opinion?: string
}
const sec = (t: number) => t.toFixed(2) + 's'
const percent = (n: number) => Math.round(n * 100) + '%'
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const button = (name: string) => get<HTMLButtonElement>('vision-' + name)
const select = (name: string) => get<HTMLSelectElement>('vision-' + name)
const field = (name: string) => get<HTMLTextAreaElement>('vision-' + name)

// Keep the automatic and manual results together in one private replay.
// Only explicit navigation may seek the player.
export function visionReview(film: Film, targets: SceneTarget[], signal: AbortSignal, player: Player) {
  const root = get('timeline-vision')
  root.innerHTML = `
    <p><strong>Jev · Beta</strong> · <span id="vision-privacy"></span></p>
    <fieldset id="vision-fields">
      <div id="vision-scene">
        <label>Scene<select id="vision-target"></select></label>
        <label>Must show<textarea id="vision-required" rows="2" maxlength="1200" placeholder="Describe the visible subject"></textarea></label>
        <label>Keep out · optional<textarea id="vision-unwanted" rows="1" maxlength="500" placeholder="A spoiler or obstruction"></textarea></label>
        <div class="vision-row"><button id="vision-reveal" class="bordered">Go to reveal</button>
          <button id="vision-all" class="bordered"></button></div>
      </div>
      <div id="vision-blind">
        <label>Possible drawings · one per line<textarea id="vision-subjects" rows="3" placeholder="Add subjects to recognise"></textarea></label>
        <p>Also checks for a robot portrait, a tool or loose grains, and other or unclear.</p>
        <label>Your pick · optional<select id="vision-guess"></select></label>
      </div>
      <div class="vision-row">
        <button id="vision-frame" class="primary"></button>
        <button id="vision-sample" class="bordered"></button>
      </div>
    </fieldset>
    <button id="vision-cancel" class="bordered" hidden>Cancel</button>
    <label id="vision-threshold">Pass threshold<output for="vision-gate" id="vision-percent"></output>
      <input id="vision-gate" type="range" min="50" max="100" value="80" step="1">
    </label>
    <div id="vision-status" role="status"></div>
    <div id="vision-detail"></div>
    <div id="vision-summary" role="status"></div>
    <div id="vision-timing"></div>
    <div id="vision-results"></div>`
  const fields = get<HTMLFieldSetElement>('vision-fields'), status = get('vision-status')
  const required = field('required'), unwanted = field('unwanted'), subjects = field('subjects')
  const target = select('target'), guess = select('guess'), gate = get<HTMLInputElement>('vision-gate')
  const detail = get('vision-detail'), results = get('vision-results')
  const auto = get('timeline-auto'), progress = get('timeline-auto-status'), stop = get('timeline-auto-stop')
  const timing = get('vision-timing')
  auto.hidden = true
  let scanning = false
  let completed = false, skipped = false
  const times = blindTimes(film, targets)
  // The blind test stays independent of edits to the scene check.
  const authored = targets.map(t => ({ ...t }))
  const tabs: Mode[] = ['local', 'scene', 'blind']
  let mode: Mode = 'local', request: AbortController | undefined
  let readings: Reading[] = [], displayed: Reading | undefined
  let previous = player.current()
  const scene = () => targets[target.selectedIndex]
  const options = () => [...commonSubjects, ...subjectsFor(subjects.value)]
  const pass = (a: FrameAnswer) => a.kind === 'scene' && scenePass(a, gate.valueAsNumber)
  function intended(r: Reading, labels: string[]) {
    const subject = expectedSubject(film, authored, r.time)
    return subject && labels.includes(subject) ? subject : undefined
  }
  function mismatch(r: Reading, labels: string[]) {
    if (r.answer.kind === 'scene') return !pass(r.answer)
    const expected = intended(r, labels)
    return !!expected && labels[r.answer.choice] !== expected
  }
  const local = () => mode === 'local'
  targets.forEach((s, i) => target.add(new Option((i + 1) + ' · ' + s.title, String(i))))
  subjects.value = authored.flatMap(t => [drawingLabel(t), t.outline])
    .filter(Boolean).slice(0, 24).join('\n')
  button('sample').textContent = 'Sample ' + times.length + ' frames'
  button('all').hidden = targets.length < 2
  button('all').textContent = 'Check all ' + targets.length
  function guesses() {
    guess.replaceChildren(new Option('No pick', ''), ...options().map(name => new Option(name, name)))
  }
  function showTarget() {
    required.value = scene().required
    unwanted.value = scene().unwanted
    button('reveal').textContent = 'Reveal · ' + sec(scene().time)
  }
  function current() {
    return readings.find(r => r.answer.kind === mode && Math.abs(r.time - player.current()) < 0.001 &&
      (mode === 'blind' || r.scene === target.selectedIndex))
  }
  function sync() {
    if (guess.value && player.current() !== previous) guess.value = ''
    previous = player.current()
    if (!local() && displayed !== current()) update()
  }
  function switchMode(next: Mode) {
    if (next === mode && !local()) return
    if (!scanning) request?.abort()
    status.textContent = ''
    mode = next
    for (const id of tabs) get('timeline-' + id + '-tab').setAttribute('aria-pressed', String(next === id))
    root.hidden = local()
    get('timeline-local').hidden = !local()
    get('timeline-pins').hidden = !local()
    const check = mode === 'scene'
    get('vision-scene').hidden = get('vision-threshold').hidden = !check
    get('vision-blind').hidden = button('sample').hidden = check
    get('vision-privacy').textContent = check
      ? 'Sends each selected frame and its requirements to TypeSafe.'
      : 'Sends one frame and these choices to TypeSafe per read. Your pick stays here.'
    button('frame').textContent = check ? 'Check current frame' : 'Read frame'
    if (check) player.move(scene().time)
    else if (!local()) player.move(player.current())
    update()
  }
  function inspect(row: Reading) {
    if (row.scene !== undefined) {
      target.selectedIndex = row.scene
      showTarget()
    }
    player.move(row.time)
    update()
  }
  function update() {
    const list = readings.filter(r => r.answer.kind === mode)
    get('vision-percent').textContent = gate.value + '%'
    gate.style.setProperty('--v', (gate.valueAsNumber - 50) * 2 + '%')
    const summary = get('vision-summary')
    summary.textContent = ''
    const row = current()
    displayed = row
    timing.replaceChildren()
    results.replaceChildren()
    detail.replaceChildren()
    detail.hidden = true
    const labels = options()
    if (completed) {
      const flagged = readings.filter(r => mismatch(r, labels)).length
      progress.textContent = 'Jev · ' + readings.length + ' checks · ' + flagged + ' flagged' +
        (skipped ? ' · Some frames skipped' : '')
    }
    if (!list.length) return
    const name = (row: Reading) => row.answer.kind === 'blind' ? labels[row.answer.choice]
      : (pass(row.answer) ? 'Pass' : 'Review') + ' · ' + targets[row.scene!].title
    if (mode === 'scene') {
      summary.textContent = list.filter(r => !pass(r.answer)).length + ' of ' + list.length + ' to review'
    } else {
      const known = list.filter(r => intended(r, labels))
      summary.textContent = known.length
        ? 'Intended subject matched · ' + known.filter(r => !mismatch(r, labels)).length + ' / ' + known.length
        : list.length + ' read'
      for (const cue of revealReadings(authored, labels, list)) {
        const jump = document.createElement('button')
        const result = !cue.matched ? 'Unclear at reveal' : cue.lead > 0.05
          ? 'Recognised ' + sec(cue.lead) + ' before reveal' : 'Recognised at reveal'
        jump.textContent = cue.title + ' · ' + result
        jump.onclick = () => player.move(cue.time)
        timing.append(jump)
      }
    }
    for (const r of list) {
      const b = document.createElement('button'), stamp = document.createElement('time')
      stamp.textContent = sec(r.time)
      const flag = mismatch(r, labels)
      if (flag) b.className = 'flag'
      b.append((flag && mode === 'blind' ? 'Mismatch · ' : '') + name(r), stamp)
      b.setAttribute('aria-pressed', String(row === r))
      b.disabled = !!request && !scanning
      b.onclick = () => inspect(r)
      results.append(b)
    }
    if (!row) return
    const a = row.answer
    const heading = document.createElement('strong')
    heading.textContent = name(row) + ' · ' + sec(row.time)
    detail.hidden = false
    detail.append(heading)
    function reading(label: string, value: string) {
      const line = document.createElement('div'), number = document.createElement('b')
      line.className = 'reading'
      number.textContent = value
      if (value.endsWith('%')) number.className = 'probability'
      line.append(label, number)
      detail.append(line)
    }
    if (a.kind === 'blind') {
      const expected = intended(row, labels)
      if (expected) reading('Intended', expected)
      if (mismatch(row, labels)) heading.className = 'flag'
      if (row.guess) reading('Your pick', row.guess)
      a.probabilities.map((p, i) => ({ p, i })).sort((a, b) => b.p - a.p)
        .forEach(({ p, i }) => reading(labels[i], percent(p)))
    } else {
      heading.className = pass(a) ? 'pass' : 'flag'
      reading('Required ≥ ' + gate.value + '%', percent(a.subject))
      if (a.spoiler !== undefined) reading('Unwanted ≤ ' + (100 - gate.valueAsNumber) + '%', percent(a.spoiler))
      if (row.opinion) {
        const note = document.createElement('p')
        note.textContent = 'Director · ' + row.opinion
        detail.append(note)
      } else if (!pass(a)) {
        const ask = document.createElement('button')
        ask.className = 'bordered vision-ask'
        ask.textContent = 'Ask ' + (chosenModel().provider === 'claude' ? 'Claude' : 'Codex') + ' about this frame'
        ask.title = 'Send this frame and its requirements to the Director for a second opinion'
        ask.disabled = !!request
        ask.onclick = () => void opinion(row)
        detail.append(ask)
      }
    }
  }
  async function run(work: (signal: AbortSignal) => Promise<void>) {
    if (request) return
    const started = mode
    const controller = new AbortController()
    request = controller
    const cancel = () => controller.abort()
    signal.addEventListener('abort', cancel, { once: true })
    fields.disabled = true
    button('cancel').hidden = scanning
    update()
    try {
      await work(controller.signal)
      status.textContent = ''
    } catch (e) {
      if (signal.aborted) return
      const message = controller.signal.aborted ? 'Cancelled.' : (e as Error).message
      if (scanning) progress.textContent = 'Jev · ' + message + ' Local review is ready.'
      else if (mode === started) status.textContent = message
    } finally {
      signal.removeEventListener('abort', cancel)
      request = undefined
      if (!signal.aborted) {
        scanning = false
        stop.hidden = true
        fields.disabled = false
        button('cancel').hidden = true
        update()
      }
    }
  }
  async function opinion(row: Reading) {
    await run(async signal => {
      status.textContent = 'Asking the Director…'
      const { required, unwanted } = targets[row.scene!]
      row.opinion = await directorOpinion(player.capture(row.time), required, unwanted, signal, row.time)
    })
  }
  function scan(images: Map<number, string>) {
    scanning = true
    auto.hidden = stop.hidden = false
    const jobs: { time: number; scene?: number; question: FrameQuestion }[] = []
    for (const [scene, { time, required, unwanted }] of authored.entries()) {
      if (required.trim()) jobs.push({ time, scene, question: { kind: 'scene', required, unwanted } })
    }
    const choices = subjectsFor(subjects.value)
    for (const time of times) jobs.push({ time, question: { kind: 'blind', subjects: choices } })
    void run(async signal => {
      for (const [i, job] of jobs.entries()) {
        signal.throwIfAborted()
        const image = images.get(job.time)
        if (!image) continue
        progress.textContent = 'Jev · Checking ' + (i + 1) + ' / ' + jobs.length
        const answer = await automaticRead(job.question, image, signal)
        signal.throwIfAborted()
        readings.push({ time: job.time, scene: job.scene, answer })
        update()
      }
      skipped = readings.length < jobs.length
      completed = true
    }).finally(() => images.clear())
  }
  function check(batch: boolean) {
    const isScene = mode === 'scene'
    const labels = subjectsFor(subjects.value)
    const index = target.selectedIndex
    if (isScene && (batch ? targets : [scene()]).some(t => !t.required.trim())) {
      status.textContent = 'Describe what each selected scene must show.'
      return
    }
    if (!isScene && (labels.length > 24 || labels.some(l => l.length > 160))) {
      status.textContent = 'Use up to 24 drawings, each up to 160 characters.'
      return
    }
    const frames = batch ? (isScene ? targets.map(t => t.time) : times) : [player.current()]
    const pick = !batch && !isScene ? guess.value : undefined
    void run(async signal => {
      for (const [i, time] of frames.entries()) {
        signal.throwIfAborted()
        const n = batch ? i : index
        const q: FrameQuestion = isScene
          ? { kind: 'scene', required: targets[n].required, unwanted: targets[n].unwanted }
          : { kind: 'blind', subjects: labels }
        const existing = readings.find(r => r.answer.kind === q.kind && r.time === time && r.scene === (isScene ? n : undefined))
        if (existing) {
          if (pick) existing.guess = pick
          inspect(existing)
          continue
        }
        status.textContent = 'Reading frame ' + (i + 1) + ' of ' + frames.length + '…'
        const answer = await readFrame(q, player.capture(time), signal)
        signal.throwIfAborted()
        if (answer.kind !== q.kind) throw Error('Unexpected Jev reply.')
        readings.push({ time, answer, scene: isScene ? n : undefined, guess: pick })
        readings.sort((a, b) => a.time - b.time)
        if (isScene) {
          target.selectedIndex = n
          showTarget()
        }
        update()
      }
      if (batch) {
        const choices = options()
        const first = readings.find(r => r.answer.kind === mode && mismatch(r, choices) &&
          (isScene ? r.time === targets[r.scene!].time : times.includes(r.time)))
        if (first) inspect(first)
      }
    })
  }
  for (const tab of tabs) get('timeline-' + tab + '-tab').addEventListener('click', () => switchMode(tab), { signal })
  target.onchange = () => {
    showTarget()
    player.move(scene().time)
    update()
  }
  required.oninput = unwanted.oninput = () => {
    scene().required = required.value
    scene().unwanted = unwanted.value
    readings = readings.filter(r => r.scene !== target.selectedIndex)
    update()
  }
  subjects.oninput = () => {
    guesses()
    readings = readings.filter(r => r.answer.kind !== 'blind')
    update()
  }
  gate.oninput = update
  button('reveal').onclick = () => player.move(scene().time)
  button('frame').onclick = () => check(false)
  button('all').onclick = button('sample').onclick = () => check(true)
  button('cancel').onclick = () => request?.abort()
  stop.addEventListener('click', () => request?.abort(), { signal })
  guesses()
  showTarget()
  switchMode('local')
  return { local, sync, scan }
}

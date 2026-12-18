import { readFrame, requestStudio, thumbnail } from './client.ts'
import type { Brief } from './contract.ts'
import { sceneDescription, scenePass, type FrameAnswer, type FrameQuestion } from './vision.ts'

// The local bridge is authoritative. Static builds and offline sessions
// neither upload frames nor need a TypeSafe credential.
let jevStatusInFlight: Promise<boolean> | undefined
export async function automaticJev(signal?: AbortSignal) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol !== 'http:') return false
  if (signal) {
    try {
      const response = await fetch('/api/studio/jev/status', {
        headers: { 'X-Sand-Studio': 'chat' }, signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
      })
      return response.ok && (await response.json()).automatic === true
    } catch {
      return false
    }
  }
  return (jevStatusInFlight ??= fetch('/api/studio/jev/status', {
    headers: { 'X-Sand-Studio': 'chat' }, signal: AbortSignal.timeout(2000),
  })
    .then(async (response) => response.ok && (await response.json()).automatic === true)
    .catch(() => false)
    .finally(() => { jevStatusInFlight = undefined }))
}

// Reopening the same cut or resuming a rehearsal should not bill twice.
// Retain only successful answers and hashes in this tab, never the JPEG.
const recent = new Map<string, FrameAnswer>()
type Advice = { message: string; revision?: unknown }
const opinions = new WeakMap<FrameAnswer, { key: string; advice: Advice }>()
async function hash(value: string) {
  const bytes = new TextEncoder().encode(value)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest)).join('.')
}
export async function automaticRead(q: FrameQuestion, image: string, signal: AbortSignal) {
  const key = await hash(JSON.stringify(q) + image)
  signal.throwIfAborted()
  const cached = recent.get(key)
  if (cached) return cached
  const answer = await readFrame(q, image, signal)
  signal.throwIfAborted()
  if (answer.kind !== q.kind || (answer.kind === 'scene' &&
    ![answer.subject, answer.spoiler ?? 0].every(n => Number.isFinite(n) && n >= 0 && n <= 1)))
    throw Error('Unexpected Jev reply.')
  if (recent.size >= 64) recent.delete(recent.keys().next().value!)
  recent.set(key, answer)
  return answer
}

// The provider and model chosen on the page, read when a request is made.
type Model = Pick<Brief, 'provider' | 'model'>

export async function directorOpinion(model: Model, image: string, required: string, unwanted: string, signal: AbortSignal, seconds?: number) {
  const reply = await requestStudio({
    ...model, attachment: 'review', frameOnly: true, history: [], image,
    scene: JSON.stringify({ review: { sheet: 'One rendered frame', seconds, required, unwanted } }),
    question: 'Independently check the visible subject and unwanted details in this one frame. Give a brief second opinion in message. Propose no edits.',
  }, signal)
  signal.throwIfAborted()
  return reply.message
}

type Reading = Extract<FrameAnswer, { kind: 'scene' }>
const score = (r: Reading) => Math.round(r.subject * 100) + '%'
const verdict = (r: Reading) => scenePass(r, 80) ? 'Jev passed' : 'Jev flagged'
type Decision<T> = { winner: T; note: string; incomplete?: boolean }
type Repair<T> = {
  kind: NonNullable<Brief['repair']>
  drawing: object
  // Only AI Director has permission to see the target picture.
  target?: HTMLCanvasElement
  redraw: (revision: unknown) => Promise<T>
}

function comparison(target: HTMLCanvasElement, tray: HTMLCanvasElement) {
  const sheet = document.createElement('canvas')
  sheet.width = 768
  sheet.height = 261
  const ctx = sheet.getContext('2d')!
  ctx.drawImage(target, 0, 0, 384, 261)
  ctx.drawImage(tray, 384, 0, 384, 261)
  return thumbnail(sheet)
}

// Each production gets its own failure state. If Jev goes offline, keep
// drawing without waiting for a timeout on every remaining scene.
export async function rehearsalChecks(model: Model, signal: AbortSignal, progress: (index: number, stage: string) => void) {
  if (!await automaticJev(signal)) return
  let offline = false
  async function read(q: FrameQuestion, image: string) {
    try {
      const answer = await automaticRead(q, image, signal)
      if (answer.kind === 'scene') return answer
    } catch {
      signal.throwIfAborted()
      offline = true
    }
  }
  return async function check<T extends { tray: HTMLCanvasElement }>(
    index: number, original: T, description: string, repair: Repair<T>,
  ): Promise<Decision<T>> {
    signal.throwIfAborted()
    const keep = (note: string, incomplete = false) => ({ winner: original, note, incomplete })
    if (offline) return keep('Jev unavailable', true)
    const required = sceneDescription(description)
    const question = { kind: 'scene' as const, required, unwanted: '' }
    progress(index, 'Checking with Jev')
    const image = thumbnail(original.tray)
    const first = await read(question, image)
    if (!first) return keep('Jev unavailable', true)
    const initial = verdict(first) + ' · ' + score(first)
    if (scenePass(first, 80)) return keep(initial)

    let advice: Advice
    try {
      const { kind, target, drawing } = repair
      const sheet = target ? 'Left: fitted target. Right: rendered sand.' : 'One rendered sand drawing'
      const scene = JSON.stringify({ review: { sheet, required, subjectScore: first.subject, drawing } })
      const preview = target ? comparison(target, original.tray) : image
      const key = await hash(JSON.stringify({ model, kind, scene }) + preview)
      signal.throwIfAborted()
      const cached = opinions.get(first)
      if (cached?.key === key) advice = cached.advice
      else {
        progress(index, 'Asking the Director')
        advice = await requestStudio({
          ...model, attachment: 'review', frameOnly: true, repair: kind, history: [], image: preview, scene,
          question: 'Review this flagged drawing and propose one faithful revision if needed.',
        }, signal)
        signal.throwIfAborted()
        if (!advice.message?.trim()) throw Error('Missing opinion.')
        opinions.set(first, { key, advice })
      }
    } catch {
      signal.throwIfAborted()
      return keep(initial + ' · Director · Second opinion unavailable', true)
    }
    const opinion = ' · Director · ' + advice.message
    if (advice.revision == null) return keep(initial + opinion)

    // One redraw only. A proposal is never committed without an independent
    // reading of the resulting sand against the exact same requirements.
    let trial: T
    try {
      progress(index, 'Redrawing')
      trial = await repair.redraw(advice.revision)
      signal.throwIfAborted()
    } catch {
      signal.throwIfAborted()
      opinions.delete(first)
      return keep(initial + ' · Kept original, redraw unavailable' + opinion, true)
    }
    const revised = thumbnail(trial.tray)
    if (image === revised) return keep(initial + ' · Drawing unchanged' + opinion)
    progress(index, 'Checking the redraw')
    const second = await read(question, revised)
    if (!second) return keep(initial + ' · Kept original, recheck unavailable' + opinion, true)
    if (second.subject <= first.subject || (second.spoiler ?? 0) > (first.spoiler ?? 0))
      return keep(initial + ' · Kept original (redraw ' + score(second) + ')' + opinion)
    const result = verdict(second) + ' · ' + score(first) + ' → ' + score(second) + ' · Redrawn'
    return { winner: trial, note: result + ' · Director on the first drawing · ' + advice.message }
  }
}

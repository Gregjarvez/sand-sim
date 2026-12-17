import { readFrame, requestStudio, thumbnail } from './client.ts'
import type { Brief } from './contract.ts'
import { sceneDescription, scenePass, type FrameAnswer, type FrameQuestion } from './vision.ts'

// The local bridge is authoritative. Static builds and offline sessions
// neither upload frames nor need a TypeSafe credential.
export async function automaticJev(signal: AbortSignal) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol !== 'http:') return false
  try {
    const response = await fetch('/api/studio/jev/status', {
      headers: { 'X-Sand-Studio': 'chat' }, signal: AbortSignal.any([signal, AbortSignal.timeout(2000)]),
    })
    return response.ok && (await response.json()).automatic === true
  } catch {
    return false
  }
}

// Reopening the same cut or resuming a rehearsal should not bill twice.
// Retain only successful answers and hashes in this tab, never the JPEG.
const recent = new Map<string, FrameAnswer>()
// A cached reading also identifies the exact frame and requirements reviewed.
const opinions = new WeakMap<FrameAnswer, { model: string; message: string }>()
export async function automaticRead(q: FrameQuestion, image: string, signal: AbortSignal) {
  const bytes = new TextEncoder().encode(JSON.stringify(q) + image)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const key = Array.from(new Uint8Array(digest)).join('.')
  signal.throwIfAborted()
  const cached = recent.get(key)
  if (cached) return cached
  const answer = await readFrame(q, image, signal)
  signal.throwIfAborted()
  if (answer.kind !== q.kind) throw Error('Unexpected Jev reply.')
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

// Each production gets its own failure state. If Jev goes offline, keep
// drawing without waiting for a timeout on every remaining scene.
export async function rehearsalChecks(chosenModel: () => Model, signal: AbortSignal, progress: (index: number, stage: string) => void) {
  if (!await automaticJev(signal)) return
  let offline = false
  return async (index: number, tray: HTMLCanvasElement, description: string) => {
    signal.throwIfAborted()
    if (offline) return 'Jev unavailable'
    const required = sceneDescription(description)
    progress(index, 'Checking with Jev')
    try {
      const image = thumbnail(tray)
      const result = await automaticRead({ kind: 'scene', required, unwanted: '' }, image, signal)
      if (result.kind !== 'scene') throw Error('Unexpected Jev reply.')
      const value = Math.round(result.subject * 100) + '%'
      if (scenePass(result, 80)) return 'Jev passed · ' + value
      const model = JSON.stringify(chosenModel())
      const previous = opinions.get(result)
      const flag = 'Jev flagged · ' + value + ' · Director · '
      if (previous?.model === model) return flag + previous.message
      progress(index, 'Asking the Director')
      try {
        const message = await directorOpinion(chosenModel(), image, required, '', signal)
        opinions.set(result, { model, message })
        return flag + message
      } catch {
        signal.throwIfAborted()
        return flag + 'Second opinion unavailable'
      }
    } catch {
      signal.throwIfAborted()
      offline = true
      return 'Jev unavailable'
    }
  }
}

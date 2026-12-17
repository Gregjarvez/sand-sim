import type { FrameQuestion, FrameAnswer } from './vision.ts'
import type { BoardReply, SceneDirection } from './storyboard.ts'
import type { SequencePlan } from './sequence.ts'
import type { Answer, Brief, ModelChoice, Review } from './contract.ts'

export function thumbnail(source: HTMLCanvasElement) {
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 768 / Math.max(source.width, source.height))
  canvas.width = Math.round(source.width * scale)
  canvas.height = Math.round(source.height * scale)
  canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.85)
}

export function requestStudio(request: Brief & { intent: 'direct' }, signal: AbortSignal): Promise<SceneDirection>
export function requestStudio(request: Brief & { intent: 'illustrate' }, signal: AbortSignal): Promise<{ image: string }>
export function requestStudio(request: Brief & { intent: 'board' }, signal: AbortSignal): Promise<BoardReply>
export function requestStudio(request: Brief & { intent: 'compose' }, signal: AbortSignal): Promise<SequencePlan>
export function requestStudio(request: Brief & { attachment: 'review'; frameOnly: true }, signal: AbortSignal): Promise<{ message: string; revision?: unknown }>
export function requestStudio(request: Brief & { attachment: 'review' }, signal: AbortSignal): Promise<Review>
export function requestStudio(request: Brief & { intent: 'generate' }, signal: AbortSignal): Promise<Answer>
export async function requestStudio(request: Brief, signal: AbortSignal): Promise<{ message: string } | Answer | SceneDirection | Review | SequencePlan | BoardReply | { image: string }> {
  return post('/api/studio', request, signal)
}

export async function readFrame(question: FrameQuestion, image: string, signal: AbortSignal): Promise<FrameAnswer> {
  return post('/api/studio/jev', { ...question, image }, signal)
}

async function post(path: string, request: unknown, signal: AbortSignal) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol !== 'http:')
    throw Error('This needs the local server. Run npm run dev and open its localhost address.')
  const response = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Sand-Studio': 'chat' },
    body: JSON.stringify(request),
    signal,
  })
  if (!response.headers.get('content-type')?.includes('application/json'))
    throw Error('The local server is not running. Start it with npm run dev.')
  const reply = await response.json()
  if (!response.ok) throw Error(reply.error || 'No answer from the server. Try again.')
  return reply
}

export type ModelList = Record<Brief['provider'], ModelChoice[]>

// The models each CLI offers, from the local Studio server. Without it
// (a static build), each CLI keeps its own default.
export async function studioModels(): Promise<ModelList | undefined> {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname) || location.protocol !== 'http:') return
  try {
    const response = await fetch('/api/studio/models', { headers: { 'X-Sand-Studio': 'chat' } })
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) return
    return await response.json()
  } catch {
    return
  }
}

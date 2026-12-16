import { APIError, APITimeoutError, Image, TypeSafeClient, choice, noul } from '@typesafe-ai/sdk'
import { z } from 'zod'
import type { FrameAnswer } from '../src/studio/vision.ts'

const image = z.string().max(900000).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]*={0,2}$/)
const question = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('scene'), image, required: z.string().trim().min(1).max(1200), unwanted: z.string().trim().max(500) }),
  z.strictObject({ kind: z.literal('blind'), image, subjects: z.array(z.string().trim().min(1).max(160)).max(24) }),
])
const probability = z.number().min(0).max(1)

async function evaluate(client: TypeSafeClient, q: z.infer<typeof question>, signal: AbortSignal): Promise<FrameAnswer> {
  const state = { photo: Image.fromBase64(q.image.split(',')[1]) }
  if (q.kind === 'scene') {
    const { answers } = await client.systemOne({
      state,
      questions: {
        subject: noul('Does the sand drawing clearly show all of the following visible details? ' + q.required),
        ...(q.unwanted && { spoiler: noul('Is any of the following visible in this frame? ' + q.unwanted) }),
      },
    }, { signal })
    return {
      kind: 'scene',
      subject: probability.parse(answers.subject.noul),
      spoiler: q.unwanted ? probability.parse(answers.spoiler?.noul) : undefined,
    }
  }

  const criteria: Record<string, string> = {
    face: 'A robot face with a prominent expressive visor is the main subject',
    tool: 'A close view of a working nozzle, drawing tool or loose grains without a clear whole picture',
    other: 'Another subject or too little evidence',
    ...Object.fromEntries(q.subjects.map((s, i) => ['drawing' + i, s])),
  }
  const { answers } = await client.systemOne({
    state,
    questions: {
      read: choice(
        'What is the most immediately recognisable subject of this frame? A machine at the edge is not a portrait. Prefer the most specific option whose details are visible. Otherwise use other.',
        criteria,
      ),
    },
  }, { signal })
  const keys = Object.keys(criteria)
  const index = keys.indexOf(answers.read.choice)
  if (index < 0) throw Error('Unrecognised Jev choice.')
  const probabilities = keys.map(k => probability.parse(answers.read.probabilities[k]))
  return { kind: 'blind', choice: index, probabilities }
}

// Only the validated numbers and option index cross back to the browser.
export async function jev(body: unknown, signal: AbortSignal, key: string | undefined,
  send: (status: number, data: { error: string } | FrameAnswer) => void) {
  const q = question.safeParse(body).data
  if (!q) return send(400, { error: 'Check the frame and the description.' })
  if (!key) return send(503, { error: 'Set TYPESAFE_API_KEY in .env.local and restart Sand Studio.' })
  try {
    const client = new TypeSafeClient({
      apiKey: key,
      baseURL: 'https://api.typesafe.ai',
      defaultModel: 'jev-1.14.0',
      defaultHeaders: { 'TypeSafe-Danger-Zone-Images': 'true' },
      timeout: 20000,
      retry: { maxRetries: 0 }, // One potentially billable request per reading.
      compression: false, // JPEGs are already compressed.
      logLevel: 'off',
      fetch: (url, init) => fetch(url, { ...init, redirect: 'error' }),
    })
    const answer = await evaluate(client, q, signal)
    if (!signal.aborted) send(200, answer)
  } catch (error) {
    if (signal.aborted) return
    if (error instanceof APITimeoutError) return send(502, { error: 'Jev timed out. Try again.' })
    if (error instanceof APIError) {
      if (error.status === 429) return send(429, { error: 'Jev is rate limited. Try again later.' })
      if ([401, 403].includes(error.status)) return send(502, { error: 'Check the TypeSafe key and image access.' })
      return send(502, { error: 'Jev could not read this frame. Try again later.' })
    }
    send(502, { error: 'No valid frame reading from Jev. Try again.' })
  }
}

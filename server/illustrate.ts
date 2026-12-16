import { ApiError, fal, type FalClient } from '@fal-ai/client'
import type { Brief } from '../src/studio/contract.ts'
import { pictureModels, type PictureModel } from '../src/studio/pictureModels.ts'

// Each model's endpoints, and how it is asked for a 3:2 picture of about
// 1.5 megapixels. Scenes after the first edit the previous picture.
const size = { image_size: { width: 1536, height: 1024 } }
const gpt = { ...size, quality: 'medium' }
const endpoints: Record<PictureModel, { create: string; edit: string; input: object }> = {
  'nano-banana-3': {
    create: 'google/nano-banana-3', edit: 'google/nano-banana-3/edit',
    input: { aspect_ratio: '3:2', resolution: '1K' },
  },
  'flux-klein': {
    create: 'blackforestlabs/flux-3/klein/text-to-image', edit: 'blackforestlabs/flux-3/klein/edit-image', input: size,
  },
  'gpt-image-sunburst': {
    create: 'openai/gpt-image-2.6/sunburst/text-to-image', edit: 'openai/gpt-image-2.6/sunburst/edit', input: gpt,
  },
  'gpt-image-flare': {
    create: 'openai/gpt-image-2.6/flare/text-to-image', edit: 'openai/gpt-image-2.6/flare/edit', input: gpt,
  },
  'seedream-5.5': {
    create: 'bytedance/seedream/v5.5/text-to-image', edit: 'bytedance/seedream/v5.5/edit',
    input: size,
  },
}

// The queue lets a picture be cancelled, and never repeats a slow paid one
// because its connection dropped.
export async function illustrate({ question, image, pictureModel = 'nano-banana-3' }: Pick<Brief, 'question' | 'image' | 'pictureModel'>,
  signal: AbortSignal, key = process.env.FAL_KEY, client: Pick<FalClient, 'subscribe' | 'queue'> = fal) {
  if (!key) throw Error('Set FAL_KEY in .env.local and restart Studio, or import your own pictures.')
  const { create, edit, input } = endpoints[pictureModel]
  const { name } = pictureModels[pictureModel]
  const prompt = [
    'Produce one full-bleed landscape illustration of a single instant with bold silhouettes, clear greyscale values and luminous negative space.',
    'Where the composition allows, place a broad connected shadow beside an opening of light. Use both to shape the subject and save small contrasting marks for the focal detail.',
    'Preserve any deliberate ambiguity or impossible scale. Leave suggestive shapes incomplete where described.',
    'No sand texture, tray, drawing tools, text, panels or borders.',
    image && 'Edit the previous illustration in place. Keep the style and the identity of returning characters. ' +
      'Align only the features explicitly retained for this step. Match their position, scale, angle and light-dark edges exactly. ' +
      'Change the surroundings without reframing or centring the subject unless asked. ' +
      'Fully redraw replaced areas, including any old outlines, shadows and highlights within them. ' +
      'The new description takes priority over the reference.',
    question,
  ].filter(Boolean).join(' ')
  const endpoint = image ? edit : create
  let requestId: string | undefined
  const { data } = await client.subscribe(endpoint, {
    // sync_mode returns the picture itself and keeps it out of fal.ai's request history.
    input: { ...input, prompt, num_images: 1, output_format: 'jpeg', sync_mode: true, ...(image && { image_urls: [image] }) },
    abortSignal: signal,
    onEnqueue: id => { requestId = id },
  }).catch((error: unknown) => {
    // Aborting only stops the client waiting. Too late to cancel is fine.
    if (signal.aborted && requestId) void client.queue.cancel(endpoint, { requestId }).catch(() => {})
    throw error instanceof ApiError ? Error(failure(error, name)) : error
  })
  const picture: unknown = data?.images?.[0]?.url
  if (typeof picture !== 'string' || !/^data:image\/(jpeg|png|webp);base64,/.test(picture))
    throw Error(name + ' returned no usable picture. Revise the description or add your own picture.')
  return { image: picture }
}

function failure({ status, body }: ApiError<unknown>, name: string) {
  if (status === 401) return 'fal.ai did not accept FAL_KEY. Check the key in .env.local and restart Studio.'
  if (status === 403) return 'fal.ai refused the request. Check the key’s access and your fal.ai balance.'
  if (status === 422) {
    // Usually the model's content filter, which says why.
    const reason = (body as { detail?: { msg?: unknown }[] } | undefined)?.detail?.[0]?.msg
    return name + ' could not make this picture' + (typeof reason === 'string' ? ': ' + reason.slice(0, 200) : '. Revise the description.')
  }
  return name + ' request failed at fal.ai (' + status + '). Try again or choose another picture model.'
}

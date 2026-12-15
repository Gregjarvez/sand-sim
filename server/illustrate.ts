import type { Brief } from '../src/studio/contract.ts'

export async function illustrate({ question, image }: Pick<Brief, 'question' | 'image'>, signal: AbortSignal,
  key = process.env.OPENAI_API_KEY, request = fetch) {
  if (!key) throw Error('Set OPENAI_API_KEY in .env.local and restart Studio, or import scene images.')
  const fields = {
    model: process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2.5-sunburst',
    size: '1536x1024', quality: 'medium', output_format: 'jpeg',
    prompt: [
      'Produce one full-bleed landscape illustration with physically recognisable subjects, bold silhouettes, clear greyscale values and a quiet background. No sand texture, tray, drawing tools, text, panels or borders.',
      image ? 'Edit the previous illustration. Keep the framing, style and unchanged subjects in exactly the same positions.' : '',
      question,
    ].join(' '),
  }
  const headers = new Headers({ Authorization: 'Bearer ' + key })
  let body: FormData | string
  if (image) {
    body = new FormData()
    for (const [name, value] of Object.entries(fields)) body.append(name, value)
    body.append('image[]', new Blob([Buffer.from(image.split(',')[1], 'base64')], { type: 'image/jpeg' }), 'previous.jpg')
  } else {
    headers.set('Content-Type', 'application/json')
    body = JSON.stringify(fields)
  }
  const response = await request('https://api.openai.com/v1/images/' + (image ? 'edits' : 'generations'), {
    method: 'POST', body, headers, signal,
  })
  if (!response.ok) throw Error('Image request failed (' + response.status + '). Check API access, model and billing or replace this frame locally.')
  const jpeg = (await response.json()).data?.[0]?.b64_json
  if (typeof jpeg !== 'string' || !jpeg.startsWith('/9j/')) throw Error('No JPEG returned. Retry this scene or import an image.')
  return { image: 'data:image/jpeg;base64,' + jpeg }
}

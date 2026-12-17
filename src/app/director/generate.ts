import { requestStudio, thumbnail } from '../../ai/client.ts'
import { automaticStory, dialFirst, keepPip, respectPalette } from '../../ai/direction.ts'
import { generationScene } from '../../ai/generation.ts'
import { chosenModel } from '../../ui/modelMenus.ts'
import { input, select } from '../dom.ts'
import type { Editor } from '../editor.ts'
import { studioScene } from './scene.ts'

// Ask the AI Director to plan the drawing, its light and its shots.
export async function generateDrawing(
  editor: Parameters<typeof studioScene>[0] & Pick<Editor, 'pen' | 'exporter'>,
) {
  const { drawing, choices, photo, pen, exporter } = editor
  const { job } = photo
  if (!photo.image || exporter.running || job.running || pen.pointer !== undefined) return
  const { strokes, story } = drawing
  const scene = studioScene(editor)
  const plan = {
    direction: photo.brief,
    ...chosenModel(),
    crop: input('image-crop').valueAsNumber,
    // The director places regions on the photo as it is shown, upright.
    axis: choices.axis,
  }
  const request = new AbortController()
  const running = job.start(() => request.abort())
  photo.report(
    select('image-provider').selectedOptions[0].text +
    (plan.model ? ' · ' + photo.modelLabel(plan.provider, plan.model) : '') +
    ' is planning the drawing and performance…',
  )
  try {
    const proposal = await requestStudio({
      provider: plan.provider,
      model: plan.model,
      intent: 'generate',
      question: 'Direct a new sand film of this fitted photo. Return the artist plan, optional Mica performance, marks and setting changes. Story cut handles the camera. ' +
        'Use the ' + scene.photoPalette + ' palette. ' +
        (scene.photoPalette !== 'mono' && scene.photoPalette !== 'auto' ? 'Set the table light to suit the sands. '
          : scene.userChoseSand ? 'Keep the Look sand the user chose and set the table light to suit it. '
            : 'Choose the one sand whose colour this subject is known by and set the table light to suit it. ') +
        'Build shadows with depth and carve out the light. ' +
        (plan.direction ? 'The user\'s brief: ' + plan.direction : 'There is no brief beyond the photo.'),
      scene: generationScene(scene),
      history: [],
      attachment: 'photo',
      image: thumbnail(photo.shown),
    }, request.signal)
    if (!job.is(running)) return
    if (strokes !== drawing.strokes || story !== drawing.story || exporter.running || pen.pointer !== undefined ||
      JSON.stringify(scene) !== JSON.stringify(studioScene(editor)))
      throw Error('The scene changed. Generate again when ready.')
    if (!proposal.artist) throw Error('The provider returned no drawing plan.')
    const answer = automaticStory(respectPalette(proposal, scene.photoPalette, scene.userChoseSand), scene.cameraAvailable)
    answer.changes = dialFirst(keepPip(answer.changes, scene.controls), scene.controls)
    job.end()
    photo.create({ proposal: answer, plan: { ...plan, answer } })
  } catch (error) {
    if (!job.is(running)) return
    job.end()
    photo.report((error as Error).message + ' Retry or choose Local AI.')
  }
}

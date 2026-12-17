import { automaticJev } from '../../ai/autoReview.ts'
import { requestStudio } from '../../ai/client.ts'
import type { Review } from '../../ai/contract.ts'
import { chosenModel } from '../../ui/modelMenus.ts'
import { proposalLines } from '../../ai/review.ts'
import { sceneDescription, type SceneTarget } from '../../ai/vision.ts'
import { reviewTimeline } from '../../review/filmReview.ts'
import { drawingTitle } from '../document/title.ts'
import { button, get, select } from '../dom.ts'
import type { Editor } from '../editor.ts'
import { applyRevision } from './edits.ts'
import { reviewSource, shootRushes, type Rushes } from './rushes.ts'
import { studioSession, type StudioSession } from './scene.ts'

type Parts = Parameters<typeof applyRevision>[0] & Parameters<typeof studioSession>[0] &
  Parameters<typeof shootRushes>[0] & Pick<Editor, 'tabs'>

// What the finished pictures should show, for the frame checks.
function sceneTargets({ art, drawing, pen, photo, playback }: Parts, film: { runtime: number; reveal: number }): SceneTarget[] {
  const { screenTime } = playback
  if (art.scenes.length)
    return art.scenes.map(({ title, reveal, from, brief }) => ({
      title, time: screenTime(reveal), revealStart: screenTime(from), required: sceneDescription(brief?.required ?? title), unwanted: brief?.unwanted ?? '',
    }))
  const title = drawingTitle({ drawing, pen, photo })
  const crescent = drawing.study === 'crescent'
  return [{
    title, time: Math.max(0, film.runtime - 0.05), revealStart: film.reveal,
    required: crescent ? 'A crescent moon with two stars' : sceneDescription(drawing.recipe || drawing.study ? title : ''),
    unwanted: 'A drawing tool covering the artwork',
    outline: crescent ? 'A crescent moon without stars' : undefined,
  }]
}

// Scan the whole film on this device, frame by frame.
async function reviewFilm(editor: Parts) {
  const { art, drawing, playback, arm, pen } = editor
  if (!drawing.strokes.length || art.measuring || pen.inking || editor.exporter.running || editor.photo.job.running || pen.pointer !== undefined) return
  playback.stop()
  if (arm.inspecting) {
    arm.inspect(false)
    playback.draw(playback.position)
  }
  const { format, film, measure } = reviewSource(editor)
  button('film-review').disabled = true
  try {
    const time = await reviewTimeline({
      film, targets: sceneTargets(editor, film), format, measure, setup: editor.settings.read(),
      strokes: drawing.strokes, timing: playback.timing, art, playhead: playback.playhead,
    })
    if (time !== undefined) playback.seekScreen(time)
  } finally {
    button('film-review').disabled = false
  }
}

// Send rushes of the current cut to the director, who may propose a revision.
async function reviewCut(editor: Parts) {
  const { drawing, photo, pen } = editor
  const { job } = photo
  if (!drawing.strokes.length || editor.exporter.running || job.running || pen.pointer !== undefined) return
  const request = new AbortController()
  const running = job.start(() => request.abort())
  get('image-review').hidden = true
  try {
    const rushes = await shootRushes(editor, request.signal)
    const session = studioSession(editor)
    const chosen = chosenModel()
    photo.report(select('image-provider').selectedOptions[0].text +
      (chosen.model ? ' · ' + photo.modelLabel(chosen.provider, chosen.model) : '') + ' is reviewing…')
    const answer = await requestStudio({
      ...chosen,
      question: 'Review the rendered rushes of this film and decide whether to keep it or revise the story and Mica. ' +
        (photo.brief ? 'The creative brief was: ' + photo.brief : ''),
      scene: JSON.stringify({
        ...session.scene,
        review: rushes.manifest,
        directorPlan: photo.plan?.answer.message,
      }),
      history: [],
      attachment: 'review',
      image: rushes.image,
    }, request.signal)
    if (!job.is(running)) return
    showReview(editor, answer, rushes, session)
    photo.report(get('review-actions').hidden ? 'Keep this film as it is.' : 'A revision is proposed below.')
  } catch (error) {
    if (!job.is(running)) return
    photo.report(request.signal.aborted ? 'Cancelled' : 'Review failed: ' + (error as Error).message)
  } finally {
    if (job.is(running)) job.end()
  }
}

const textItems = (tag: string, items: string[]) =>
  items.map(text => Object.assign(document.createElement(tag), { textContent: text }))

function showReview(editor: Parts, answer: Review, rushes: Rushes, session: StudioSession) {
  const edits = answer.verdict === 'revise' && (answer.shots.length > 0 || answer.changes.length > 0)
  get('review-verdict').textContent = edits ? 'Revise' : 'Keep'
  get('review-message').textContent = answer.message
  get('review-notes').replaceChildren(...textItems('li', answer.notes.map(n => (n.frame ? '#' + n.frame + ' · ' : '') + n.note)))
  get('review-checks').replaceChildren(...textItems('li', rushes.checks))
  get('review-changes').replaceChildren(...textItems('p', edits ? proposalLines(answer) : []))
  get<HTMLImageElement>('review-sheet').src = rushes.image
  get('review-actions').hidden = !edits
  button('review-apply').onclick = () => {
    try {
      applyRevision(editor, answer, session)
      get('review-actions').hidden = true
      get('review-changes').replaceChildren()
      get('review-verdict').textContent = 'Revised'
      editor.tabs.show('photo')
      editor.photo.report('Revision applied. Undo brings the old cut back.')
    } catch (error) {
      editor.photo.report((error as Error).message)
    }
  }
  get('image-review').hidden = false
  get('image-review').scrollIntoView({ block: 'nearest' })
}

export function filmReviews(editor: Parts) {
  button('film-review').onclick = () => reviewFilm(editor)
  // With automatic checks on, opening the review already sends frames.
  void automaticJev(AbortSignal.timeout(3000)).then(on => {
    if (on) button('film-review').title = 'Film review. Jev sends film frames to TypeSafe, which may use credits.'
  })
  button('review-cut').onclick = () => void reviewCut(editor)
  button('review-dismiss').onclick = () => {
    get('review-actions').hidden = true
    get('review-changes').replaceChildren()
    editor.photo.report('Kept as is')
  }
}

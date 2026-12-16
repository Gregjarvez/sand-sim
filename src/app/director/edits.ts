import { validateChanges } from '../../ai/controls.ts'
import { directShots, drawMarks, onGlass } from '../../ai/direction.ts'
import type { Answer } from '../../ai/contract.ts'
import type { Axis } from '../../camera/camera.ts'
import { fits, formats, type Format, type Orientation } from '../../camera/delivery.ts'
import { validBeats } from '../../robot/acting.ts'
import { select } from '../dom.ts'
import type { Editor } from '../editor.ts'
import { studioScene, type StudioScene, type StudioSession } from './scene.ts'

// Check a proposal against the scene before anything changes. seen is the
// axis of the picture its positions refer to.
export function prepareEdits(
  { drawing, photo }: Pick<Editor, 'drawing' | 'photo'>, answer: Answer, scene: StudioScene, seen: Axis,
) {
  const changes = validateChanges(scene.controls, answer.changes)
  const lie = (changes['drawing-axis'] as Axis | undefined) ?? (scene.controls['drawing-axis'].value as Axis)
  answer = onGlass(answer, seen, lie, photo.aspect())
  if (answer.shots.some(s => s.acting && !validBeats(s.acting)))
    throw Error('Mica needs up to four valid beats in increasing time order per shot.')
  if (answer.shots.some(s => s.angle === 'Keep' && !s.pip && !s.acting))
    throw Error('A Mica-only edit needs a reaction.')
  if (answer.shots.some(s => s.acting?.length || (s.pip && s.pip !== 'auto')) &&
    (['machine', 'scout', 'mechanism'] as const).some(id =>
      (changes[id] ?? scene.controls[id].value) !== (id === 'mechanism' ? 'pivot' : 'true')))
    throw Error('Mica reactions need the visible pivot arm and Scout enabled under Machine.')
  const layered = !!answer.artist || drawing.bare
  const marks = drawMarks(answer.marks, layered)
  const manual = Object.keys(changes).some(id => id.startsWith('view-'))
  if (layered && (changes.pour === 'true' || changes.feed))
    throw Error('The opening pour is only available on prepared sand.')
  if (manual && (changes.camera || answer.shots.length))
    throw Error('Choose manual camera settings or a camera mode in one edit.')
  if (answer.shots.length && changes.camera && changes.camera !== 'story')
    throw Error('Story inserts require the Story camera.')
  if (!scene.cameraAvailable && (changes.camera || manual || (answer.shots.length && !answer.artist)))
    throw Error('This edit requires a 3D camera.')
  if (scene.cameraAvailable && answer.shots.length) changes.camera = 'story'
  if (changes.format && changes.orientation && !fits(changes.format as Format, changes.orientation as Orientation))
    throw Error(formats[changes.format as Format].name + ' is not cut from a ' + changes.orientation + ' film.')
  return { changes, marks, regions: answer.artist?.regions }
}
export type PreparedEdits = ReturnType<typeof prepareEdits>

type DirectingParts = Pick<Editor, 'art' | 'drawing' | 'settings' | 'store' | 'playback' | 'camera' | 'arm' | 'choices'>

// Cut the film to the proposed shots. False when none of them match.
export function directStory(editor: DirectingParts, answer: Pick<Answer, 'shots'>) {
  const { art, drawing, settings, playback, camera } = editor
  if (!drawing.strokes.length || select('camera').disabled) return false
  playback.stop()
  if (editor.choices.tracking !== 'story' || editor.arm.inspecting) camera.move(camera.presets().crane, true, 'story')
  const markers = directShots(art.score, art.shots ?? [], answer.shots)
  if (!markers) return false
  drawing.story = { ...drawing.story, markers }
  art.configure(settings.read())
  playback.draw(playback.position)
  editor.store.save()
  settings.save()
  return true
}

// Apply a revision of the film under review as one undoable edit. A review
// never carries a drawing or marks.
export function applyRevision(
  editor: DirectingParts & Parameters<typeof studioScene>[0] & Pick<Editor, 'controls' | 'history' | 'pen' | 'exporter'>,
  answer: Answer,
  { strokes, story, score, context }: StudioSession,
) {
  const { art, drawing, choices, settings, playback, photo, pen } = editor
  if (editor.exporter.running || photo.job.running || pen.inking || pen.pointer !== undefined)
    throw Error('Finish editing or exporting first.')
  if (strokes !== drawing.strokes || story !== drawing.story || score.samples !== art.score.samples)
    throw Error('The drawing or story changed. Ask the director to review this cut again.')
  if (JSON.stringify(context) !== JSON.stringify(studioScene(editor)))
    throw Error('Scene settings changed. Ask the director to review this cut again.')
  const { changes } = prepareEdits(editor, answer, context, choices.axis)
  playback.stop()
  editor.arm.inspect(false)
  editor.history.remember(changes)
  editor.controls.set(changes)
  settings.apply('camera')
  if (photo.drawn && playback.position === 1) photo.showSand()
  if (answer.shots.length && !directStory(editor, answer))
    throw Error('Settings applied. No matching camera interval. Undo is available.')
}

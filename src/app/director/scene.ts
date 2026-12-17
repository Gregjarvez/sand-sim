import { panel } from '../../ai/controls.ts'
import { describe } from '../../ai/direction.ts'
import { sandGuide } from '../../sand/mineral.ts'
import { tools } from '../../tools/changer.ts'
import { input, select } from '../dom.ts'
import type { Editor } from '../editor.ts'

// What the AI Director is told about the editor. A plan only applies while
// this is unchanged, so it also tells when the user moved on.
export function studioScene(
  { drawing, choices, frame, table, tool, photo }: Pick<Editor, 'drawing' | 'choices' | 'frame' | 'table' | 'tool' | 'photo'>,
) {
  return {
    controls: panel(choices.elbow, frame.format()),
    tools,
    photoPalette: photo.palette,
    // Whether the user picked the Look sand by hand this session.
    userChoseSand: table.sandChosen,
    // Grain colours, so the director can choose sands by appearance.
    sands: sandGuide,
    drawingTool: {
      material: select('pour-material').value || null,
      contact: select('contact').value, tip: tool.tip, width: input('size').valueAsNumber,
      pressure: input('pressure').valueAsNumber, clump: input('clump').checked,
    },
    surface: drawing.bare ? 'layered glass' : 'prepared sand',
    // A tall photo can be laid along the tray for a vertical film.
    photoAspect: photo.image ? Math.round(photo.aspect() * 100) / 100 : null,
    cameraAvailable: !select('camera').disabled,
  }
}
export type StudioScene = ReturnType<typeof studioScene>

// The film under review, with the state a revision must still match when it
// is applied.
export function studioSession(
  editor: Parameters<typeof studioScene>[0] & Pick<Editor, 'art' | 'settings' | 'playback'>,
) {
  const { art, drawing, choices } = editor
  const score = art.score
  const context = studioScene(editor)
  const scene = {
    ...context,
    ...describe(score, art.shots, editor.playback.position, choices.axis),
    camera: select('camera').value, machine: input('machine').checked && select('mechanism').value,
    material: score.material, light: editor.settings.read().light, hasPhoto: !!editor.photo.image,
  }
  return { strokes: drawing.strokes, story: drawing.story, score, context, scene }
}
export type StudioSession = ReturnType<typeof studioSession>

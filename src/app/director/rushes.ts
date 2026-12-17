import { checks, contactSheet, manifest, moments, type Film, type Frame } from '../../ai/review.ts'
import { inFrame, visorInFrame } from '../../camera/camera.ts'
import { crop, formatTime, orientations } from '../../camera/delivery.ts'
import type { Box } from '../../review/timeline.ts'
import { height, width, type Stroke } from '../../sand/sand.ts'
import { followsStory } from '../../story/story.ts'
import { filmCanvas, input, select } from '../dom.ts'
import type { Art, Editor } from '../editor.ts'
import { upright } from '../photo/fitting.ts'

// Where sand was drawn, in glass pixels. Empty glass may leave the frame.
function drawnBounds(strokes: Stroke[]): [number, number, number, number] {
  let x0 = width, y0 = height, x1 = 0, y1 = 0
  for (const { points, radius } of strokes)
    for (const [x, y] of points) {
      x0 = Math.min(x0, x - radius)
      y0 = Math.min(y0, y - radius)
      x1 = Math.max(x1, x + radius)
      y1 = Math.max(y1, y + radius)
    }
  if (x1 <= x0) return [0, 0, width, height]
  return [Math.max(0, x0), Math.max(0, y0), Math.min(width, x1), Math.min(height, y1)]
}

// The local timeline and the optional director see the same delivery crop.
export function reviewSource(
  { art, drawing, choices, playback, frame }: Pick<Editor, 'art' | 'drawing' | 'choices' | 'playback' | 'frame'>,
) {
  const { orientation } = choices
  const { timing, screenTime } = playback
  const format = frame.format(), area = crop(format, orientation), picture = orientations[orientation]
  const score = art.score
  const cuts = art.shots ?? []
  const film: Film = {
    runtime: playback.runtime(),
    firstSand: screenTime(score.firstContact / art.duration),
    // The pulled-back Reveal shot, or the last contact without one.
    reveal: screenTime(art.shots?.find(c => c.name === 'Reveal')?.start ??
      Math.min(1, (score.firstContact + (score.samples.at(-1)?.t ?? 0)) / art.duration)),
    outlines: art.outlines,
    holds: art.scenes.slice(0, -1).map(s => ({ title: s.title, from: screenTime(s.from), to: screenTime(s.until) })),
    shots: cuts.map(c => ({ name: c.name, label: c.insert, continuous: followsStory(c), from: screenTime(c.start), to: screenTime(c.end), ...(c.pip && { pip: c.pip }) })),
    beats: timing?.beats ?? [],
  }
  const [left, top, right, bottom] = drawnBounds(drawing.strokes)

  function measure(player: Art) {
    const { camera, pivot } = player
    const frame: Pick<Frame, 'drawing' | 'pip'> & { eyes?: Box } = {}
    const local = (u: number, v: number) => ({
      x: (u * picture.width - area.x) / area.width,
      y: (v * picture.height - area.y) / area.height,
    })
    if (!camera) return frame
    if (pivot?.scout) {
      const visor = visorInFrame(camera, pivot, pivot.scout.lift)
      if (visor) {
        const span = (visor.width * picture.width) / area.width
        frame.pip = { ...local(visor.x, visor.y), width: span }
        const { x, y } = visor.eyes ? local(...visor.eyes) : frame.pip
        const w = span * 0.38, h = w * 0.45 * area.width / area.height
        frame.eyes = [x - w, y - h, x + w, y + h]
      }
    }
    let seen = 0, count = 0
    const box: [number, number, number, number] = [1, 1, 0, 0]
    for (let gx = 0; gx <= 6; gx++)
      for (let gy = 0; gy <= 4; gy++) {
        count++
        const at = inFrame(camera, left + ((right - left) * gx) / 6, top + ((bottom - top) * gy) / 4)
        if (!at) continue
        const p = local(...at)
        if (p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1) seen++
        box[0] = Math.min(box[0], p.x)
        box[1] = Math.min(box[1], p.y)
        box[2] = Math.max(box[2], p.x)
        box[3] = Math.max(box[3], p.y)
      }
    frame.drawing = { visible: seen / count, box }
    return frame
  }
  return { format, area, picture, film, cuts, measure }
}

// Render the moments the director should see. Each frame is measured in
// the delivered crop, then the editor returns to where it was.
export async function shootRushes(
  editor: Parameters<typeof reviewSource>[0] & Pick<Editor, 'pen' | 'arm' | 'photo'>, signal: AbortSignal,
) {
  const { art, choices, playback, pen, arm, photo } = editor
  const canvas = filmCanvas()
  playback.stop()
  if (pen.inking) pen.leave()
  if (arm.inspecting) arm.inspect(false)
  arm.resetLift()
  const back = playback.position, backTime = playback.playhead
  const { format, area, picture, film, cuts, measure } = reviewSource(editor)
  const kx = canvas.width / picture.width, ky = canvas.height / picture.height
  const frames: Frame[] = [], cells: Parameters<typeof contactSheet>[0] = [], faces: typeof cells = []
  try {
    for (const [i, moment] of moments(film).entries()) {
      if (signal.aborted) throw Error('Cancelled.')
      photo.report('Rendering rushes for the director · ' + (i + 1) + '…')
      playback.draw(playback.timing?.sourceAt(moment.time) ?? moment.time / art.duration, false, undefined, moment.time)
      const shot = cuts.findLast(c => c.start <= playback.position)?.name ?? ''
      const frame: Frame = { ...moment, n: i + 1, shot }
      const { camera, pivot } = art
      Object.assign(frame, measure(art))
      frames.push(frame)
      const still = document.createElement('canvas')
      still.width = 270
      still.height = Math.round((270 * area.height) / area.width)
      still.getContext('2d')!.drawImage(canvas, area.x * kx, area.y * ky, area.width * kx, area.height * ky, 0, 0, still.width, still.height)
      const label = '#' + frame.n + ' ' + formatTime(moment.time) + ' ' + (moment.kind === 'shot' ? shot : moment.label)
      cells.push({ image: still, width: still.width, height: still.height, label })
      if (moment.kind === 'pip' && frame.pip && camera && pivot?.scout) {
        const visor = visorInFrame(camera, pivot, pivot.scout.lift)!
        const side = Math.max(160, 3.2 * visor.width * picture.width) * kx
        const face = document.createElement('canvas')
        face.width = face.height = 240
        face.getContext('2d')!.drawImage(canvas, visor.x * canvas.width - side / 2, visor.y * canvas.height - side / 2, side, side, 0, 0, 240, 240)
        faces.push({ image: face, width: 240, height: 240, label: 'Mica #' + frame.n })
      }
      // Let the panel repaint between frames.
      await new Promise(resolve => setTimeout(resolve))
    }
  } finally {
    playback.draw(back, back === 1, undefined, backTime)
  }
  const glass = document.createElement('canvas')
  glass.width = 480
  glass.height = Math.round((480 * height) / width)
  art.copyDrawing(glass)
  const top = upright(glass, document.createElement('canvas'), choices.axis === 'along')
  const scout = input('machine').checked && input('scout').checked && select('mechanism').value === 'pivot'
  const found = checks(film, frames, { vertical: format === 'vertical', scout })
  const { shown } = photo
  const reference = photo.image && shown.width
    ? { image: shown, width: shown.width, height: shown.height, label: 'Reference photo' } : undefined
  return {
    image: contactSheet(cells, reference, { image: top, width: top.width, height: top.height, label: 'Finished sand · from above' }, faces),
    manifest: manifest(film, frames, found, !!reference),
    checks: found,
  }
}
export type Rushes = Awaited<ReturnType<typeof shootRushes>>

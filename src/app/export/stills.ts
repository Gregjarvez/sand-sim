import { crop, fileName, orientations, type Format } from '../../camera/delivery.ts'
import { download, filmCanvas, say, select } from '../dom.ts'
import { drawingTitle } from '../document/title.ts'
import type { Editor } from '../editor.ts'

type Parts = Pick<Editor, 'choices' | 'drawing' | 'frame' | 'playback' | 'pen' | 'arm' | 'photo'>

// Copy the visible picture, or the finished drawing, at full resolution.
export function takeStill({ choices, playback, pen, arm }: Parts, at: 'now' | 'end', format: Format, type: string) {
  const canvas = filmCanvas()
  playback.stop()
  const back = playback.position, backTime = playback.playhead
  if (at === 'end') {
    if (pen.inking) pen.leave()
    if (arm.inspecting) arm.inspect(false)
    arm.resetLift()
    playback.draw(1)
  }
  const picture = orientations[choices.orientation]
  const area = crop(format, choices.orientation)
  const out = document.createElement('canvas')
  out.width = area.width
  out.height = area.height
  const kx = canvas.width / picture.width,
    ky = canvas.height / picture.height
  out.getContext('2d')!.drawImage(canvas, area.x * kx, area.y * ky, area.width * kx, area.height * ky, 0, 0, out.width, out.height)
  if (at === 'end') playback.draw(back, back === 1, undefined, backTime)
  return new Promise<Blob>((resolve, reject) =>
    out.toBlob((blob) => (blob ? resolve(blob) : reject(Error('Could not encode the still.'))), 'image/' + type, 0.93),
  )
}

export async function saveStill(editor: Parts, at: 'now' | 'end') {
  const format = editor.frame.format()
  const type = select('still-type').value
  try {
    const name = fileName(drawingTitle(editor), format, type === 'png' ? 'png' : 'jpg', new Date(), at === 'end' ? 'final' : '')
    download(await takeStill(editor, at, format, type), name)
    say('Still saved · ' + name)
  } catch (error) {
    say(error instanceof Error ? error.message : 'Could not save the still.')
  }
}

export async function copyStill(editor: Parts, at: 'now' | 'end') {
  try {
    const image = takeStill(editor, at, editor.frame.format(), 'png')
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })])
    say('Still copied to the clipboard')
  } catch {
    say('The browser did not allow copying. Save the file instead.')
  }
}

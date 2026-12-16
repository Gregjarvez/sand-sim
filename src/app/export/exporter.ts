import {
  estimateBytes, fileName, formatBytes, formats, formatTime, frameSize, fullFormat, orientationOf, qualities,
  type Format, type Quality,
} from '../../camera/delivery.ts'
import { drawingTitle, showTitle } from '../document/title.ts'
import { button, download, get, input, mainArea, say, select } from '../dom.ts'
import type { Editor, Exporter } from '../editor.ts'
import { savedRenders, showRenders } from './savedRenders.ts'
import { copyStill, saveStill } from './stills.ts'
import { loudnessTarget, videoRender } from './video.ts'

// The export dialog, and one video render at a time.
export function filmExporter(
  editor: Parameters<typeof videoRender>[0] & Parameters<typeof saveStill>[0] & Pick<Editor, 'exporter' | 'refresh'>,
): Exporter {
  const { art, drawing, choices, settings } = editor
  const dialog = get<HTMLDialogElement>('export-dialog')
  let kind: 'video' | 'still' = 'video'
  let stillAt: 'now' | 'end' = 'now'
  let controller: AbortController | undefined
  let progress = ''

  function showKind(next = kind) {
    kind = next
    button('kind-video').setAttribute('aria-selected', String(next === 'video'))
    button('kind-still').setAttribute('aria-selected', String(next === 'still'))
    get('export-video').hidden = next !== 'video'
    get('export-still').hidden = next !== 'still'
    button('copy-still').hidden = next !== 'still' || typeof ClipboardItem === 'undefined'
    get('render-label').textContent = next === 'video' ? 'Export MP4' : 'Save ' + select('still-type').value.toUpperCase()
    summarize()
  }
  function summarize() {
    const { playback, frame } = editor
    const format = frame.format()
    const quality = select('quality').value as Quality
    const pace = Number(select('export-speed').value)
    const { width: w, height: h } = frameSize(format, quality)
    const { fps } = qualities[quality]
    const seconds = playback.runtime() / pace
    input('sound').disabled = pace !== 1
    const audio = pace === 1 && input('sound').checked
    input('loudness').disabled = !audio
    get('sound-option').title = pace === 1 ? '' : 'Time-lapse films are silent. Add music in your editor.'
    const long =
      seconds > 180 && choices.orientation === 'portrait'
        ? ' Over three minutes: a time-lapse suits short-form feeds better.'
        : ''
    get('export-summary').textContent =
      `${formatTime(seconds)} · ${w} × ${h} · ${fps} fps · ` +
      `${audio ? 'stereo sound' + (input('loudness').checked ? ` at ${loudnessTarget} LUFS` : '') : 'silent'} · about ` +
      formatBytes(estimateBytes(w, h, fps, seconds, audio)) +
      long
    const still = formats[format]
    get('still-summary').textContent =
      (stillAt === 'now' ? 'At ' + formatTime(playback.playhead) : 'The finished drawing') +
      ` · ${still.width} × ${still.height}` +
      (format === fullFormat[choices.orientation] ? '' : ' · centre crop')
    get('export-file').textContent = fileName(
      drawingTitle(editor),
      format,
      kind === 'video' ? 'mp4' : select('still-type').value === 'png' ? 'png' : 'jpg',
      new Date(),
      kind === 'video' && pace !== 1 ? pace + 'x' : '',
    )
    get('export-file').title = get('export-file').textContent
  }

  async function exportVideo() {
    if (controller || (!drawing.strokes.length && !art.lead) || editor.pen.pointer !== undefined) return
    editor.playback.stop()
    const render = videoRender(editor)
    const { size, frames } = render
    const name = get('export-file').textContent || fileName(drawingTitle(editor), editor.frame.format(), 'mp4')
    controller = new AbortController()
    const { signal } = controller
    const main = mainArea()
    main.inert = true
    const form = get<HTMLFieldSetElement>('export-form').querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
      'input, select, [role=tab], [role=radio]',
    )
    for (const control of form) control.disabled = true
    button('render').disabled = true
    button('export-cancel').textContent = 'Cancel export'
    get('export-progress').hidden = false
    get('export-error').textContent = ''
    const bar = get('export-progress').querySelector('progress')!
    bar.value = 0
    const started = performance.now()
    let percent = -1
    const headerLabel = button('export').querySelector('span')!
    function showProgress(fraction: number) {
      bar.value = fraction
      const done = Math.min(frames, Math.round(fraction * (frames + 1)))
      get('export-step').textContent = fraction ? `Frame ${done.toLocaleString()} of ${frames.toLocaleString()}` : 'Preparing…'
      const elapsed = (performance.now() - started) / 1000
      get('export-eta').textContent =
        fraction > 0.02 && elapsed > 3 ? 'about ' + formatTime(Math.max(1, (elapsed * (1 - fraction)) / fraction)) + ' left' : ''
      const next = Math.floor(100 * fraction)
      if (next === percent) return
      percent = next
      progress = percent + '%'
      headerLabel.textContent = 'Exporting ' + percent + '%'
      showTitle(editor)
    }
    try {
      const file = await render.encode(name, signal, showProgress, () => {
        get('export-step').textContent = 'Mixing the soundtrack…'
      })
      download(file, name)
      say(`MP4 ready · ${size.width} × ${size.height} · ${formatBytes(file.size)}` + (render.leveled ? ' · sound ' + render.leveled : ''))
      dialog.close()
    } catch (error) {
      const full = error instanceof DOMException && error.name === 'QuotaExceededError'
      const message = signal.aborted
        ? 'Export cancelled'
        : full
          ? 'Not enough browser storage for this film. Delete saved renders in Export and try again.'
          : error instanceof Error
            ? error.message
            : 'Export failed'
      say(message)
      if (!signal.aborted) get('export-error').textContent = message
    } finally {
      main.inert = false
      controller = undefined
      progress = ''
      for (const control of form) control.disabled = false
      button('render').disabled = false
      button('export-cancel').textContent = 'Cancel'
      get('export-progress').hidden = true
      headerLabel.textContent = 'Export'
      showKind()
      editor.refresh()
      void showRenders()
    }
  }

  button('kind-video').onclick = () => showKind('video')
  button('kind-still').onclick = () => showKind('still')
  for (const id of ['still-now', 'still-end'])
    button(id).onclick = () => {
      stillAt = id === 'still-now' ? 'now' : 'end'
      button('still-now').setAttribute('aria-checked', String(stillAt === 'now'))
      button('still-end').setAttribute('aria-checked', String(stillAt === 'end'))
      summarize()
    }
  for (const control of dialog.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select'))
    control.addEventListener('change', () => {
      // A landscape format reframes the film; feed 4:5 is cut from a vertical one.
      if (control.name === 'format') {
        const format = control.value as Format
        editor.frame.orient(orientationOf(format, choices.orientation))
        editor.frame.choose(format)
      }
      showKind()
      if (control.id === 'export-speed' && choices.tracking === 'story') {
        art.configure(settings.read())
        editor.playback.draw(editor.playback.position)
      }
      settings.save()
    })
  button('still').onclick = () => {
    if (editor.pen.pointer === undefined) void saveStill(editor, 'now')
  }
  button('copy-still').onclick = () => copyStill(editor, stillAt)
  button('export').onclick = () => {
    const { playback, pen, arm } = editor
    if (pen.pointer !== undefined) return
    if (!controller) {
      playback.stop()
      if (pen.inking) pen.leave()
      if (arm.inspecting) arm.inspect(false)
      playback.draw(playback.position, playback.position === 1)
      showKind()
    }
    if (!dialog.open) {
      dialog.showModal()
      void showRenders()
    }
  }
  button('export-close').onclick = () => dialog.close()
  button('export-cancel').onclick = () => {
    if (controller) controller.abort()
    else dialog.close()
  }
  button('render').onclick = () => {
    if (kind === 'still') {
      void saveStill(editor, stillAt).then(() => dialog.close())
      return
    }
    void exportVideo()
  }
  savedRenders()

  return {
    get running() { return !!controller },
    get progress() { return progress },
    get open() { return dialog.open },
    showKind: () => showKind(),
    summarize,
  }
}

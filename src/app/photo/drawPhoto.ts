import { attentionMap } from '../../story/story.ts'
import type { Axis } from '../../camera/camera.ts'
import { formatTime } from '../../camera/delivery.ts'
import type { Guidance } from '../../photo/guidance.ts'
import type { PhotoReply } from '../../photo/photo.worker.ts'
import { refineSandFit } from '../../photo/suitability.ts'
import { materials, type Material } from '../../sand/material.ts'
import type { Stroke } from '../../sand/sand.ts'
import { appendScene } from '../../story/composition.ts'
import type { PreparedEdits } from '../director/edits.ts'
import { get, input, select } from '../dom.ts'
import type { Editor, PhotoJob, PhotoToSand } from '../editor.ts'
import { sandPreview } from './fitting.ts'
import type { PhotoPlan } from './library.ts'

// The parts of the photo panel that planning a drawing reads and updates.
type Panel = {
  readonly job: PhotoJob
  readonly image?: HTMLImageElement
  // What the analysis found, once it has run on this fit.
  readonly guidance?: Guidance
  readonly fitted: HTMLCanvasElement
  readonly result: HTMLCanvasElement
  fit(target: HTMLCanvasElement, lie: Axis): void
  showGuidance(maps: Guidance, along: boolean): void
  showPlan(plan: PhotoPlan): void
  showSand(): void
  keep(strokes: Stroke[]): void
  report(text: string): void
}

const setting = (name: string) => input('image-' + name).valueAsNumber / 100

// Plan the strokes in a worker, then put them on the glass as one edit.
export function drawPhoto(
  editor: Pick<Editor, 'art' | 'drawing' | 'choices' | 'settings' | 'history' | 'playback' | 'pen' | 'guide' | 'photos' | 'director' | 'exporter'>,
  photo: Panel,
): PhotoToSand['create'] {
  const { art, drawing, choices, settings } = editor
  // During a sequence of photo transformations the last fitted picture
  // distinguishes a feature to keep from a feature still to be drawn.
  // Undo and redo restore the stroke array. No photo data goes into the film.
  const performed = new WeakMap<Stroke[], Uint8ClampedArray>()

  return ({ proposal, plan, seen = plan?.axis ?? choices.axis, append = false } = {}) => {
    const { director, exporter } = editor
    const { job, report } = photo
    if (!photo.image || editor.pen.pointer !== undefined || exporter.running || job.running) return
    editor.playback.stop()
    const { strokes: current, story: edit } = drawing
    const scene = director.scene()
    let edits: PreparedEdits | undefined
    try {
      edits = proposal && director.prepare(proposal, scene, seen)
    } catch (error) {
      job.end()
      report((error as Error).message)
      return
    }
    if (proposal?.artist) {
      for (const key of ['detail', 'contrast', 'texture', 'relief'] as const) {
        const range = input('image-' + key)
        range.valueAsNumber = Math.round(proposal.artist[key])
        range.dispatchEvent(new Event('input'))
      }
      select('image-passes').value = String(proposal.artist.passes)
    }
    const method = select('image-mode').value
    const options = {
      palette: scene.photoPalette,
      previous: append ? current : undefined,
      marks: edits?.marks,
      material: (edits?.changes.material as Material | undefined) ?? settings.read().material,
      regions: edits?.regions,
      passes: Number(select('image-passes').value),
      reveal: input('image-reveal').checked,
      detail: setting('detail'),
      contrast: setting('contrast'),
      texture: setting('texture'),
      relief: setting('relief'),
    }
    const performing = method === 'performance' && !proposal
    const ai = method !== 'classic' && !performing
    const methodName = performing ? 'Sand performance' : proposal?.artist ? 'AI Director' : ai ? 'Local AI' : 'Classic'
    // A plan that lays the drawing on the other axis is drawn from the photo
    // fitted that way. The axis itself changes with the rest of the plan.
    const lie = (edits?.changes['drawing-axis'] as Axis | undefined) ?? choices.axis
    const fitted = lie === choices.axis ? photo.fitted : document.createElement('canvas')
    if (fitted !== photo.fitted) photo.fit(fitted, lie)
    const maps = fitted === photo.fitted ? photo.guidance : undefined
    const pixels = fitted.getContext('2d')!.getImageData(0, 0, fitted.width, fitted.height).data
    const frame = performing ? pixels.slice() : undefined
    if (fitted !== photo.fitted) fitted.width = 0

    const worker = new Worker(new URL('../../photo/photo.worker.ts', import.meta.url), { type: 'module' })
    const running = job.start(() => worker.terminate())
    report(performing ? 'Rehearsing the sweeps and cuts…'
      : ai && !photo.guidance ? 'Finding the subject and contours…' : 'Testing pours and carving…')
    worker.onerror = () => {
      if (!job.is(running)) return
      job.end()
      report(performing ? 'Could not plan the performance. Try a shorter scene.'
        : 'Could not plan the drawing. Try fewer passes.')
    }
    worker.onmessage = ({ data }: MessageEvent<PhotoReply>) => {
      if (!job.is(running)) return
      if ('hand' in data) return
      if ('guidance' in data) {
        photo.showGuidance(data.guidance, lie === 'along')
        if (photo.image) refineFit(photo.image, data.guidance)
        report('Testing pours and carving along the contours…')
        return
      }
      job.end()
      if ('error' in data) {
        report(data.error)
        return
      }
      if (current !== drawing.strokes || edit !== drawing.story || editor.pen.pointer !== undefined || exporter.running ||
        JSON.stringify(scene) !== JSON.stringify(director.scene())) {
        report('Settings changed. Create the drawing again when ready.')
        return
      }
      if (!data.strokes.length) {
        report(append ? 'The tray already matches this photo at this level of detail.'
          : 'No dark marks detected. Try less contrast or a darker image.')
        return
      }
      if (editor.guide.image) editor.guide.show()
      art.configure(settings.read())
      settings.save()
      const { guidance } = photo
      editor.history.replace({
        strokes: append ? appendScene(current, data.strokes) : data.strokes,
        bare: true,
        controls: edits?.changes,
        story: append ? { ...edit, subject: data.subject, attention: undefined } : { attention: ai && guidance ? attentionMap(guidance) : undefined, subject: data.subject },
      })
      photo.keep(drawing.strokes)
      if (frame) performed.set(drawing.strokes, frame)
      photo.showSand()
      const applied = proposal?.shots.length && director.direct(proposal)
      const accent = data.accentRegion === undefined ? undefined : options.regions?.[data.accentRegion].material
      if (photo.image) {
        saveResult(photo.image, methodName)
        if (plan) savePlan(photo.image, plan, data.accentRegion, !!accent)
      }
      const sands = scene.photoPalette === 'full' ? 'Colour match' : scene.photoPalette === 'natural' ? 'Natural'
        : scene.photoPalette === 'duo' ? 'Duotone' : materials[options.material] + (accent ? ' + ' + materials[accent] : '')
      report(
        (append ? 'Added scene ' + art.scenes.length + ' · ' : '') +
        methodName + ' · ' +
        sands + ' · ' +
        drawing.strokes.length.toLocaleString() +
        ' strokes · ' +
        (performing ? formatTime(art.duration) : Math.ceil(art.duration / 60) + ' min') +
        ' at natural speed. Press Replay to watch.' +
        (proposal?.shots.length ? (applied ? ' Story edits applied.' : ' No matching camera interval.') : ''),
      )
      get('image-tools').scrollIntoView({ block: 'nearest' })
    }
    if (performing) {
      const hand = {
        seconds: Number(select('image-pace').value), contrast: 1.1,
        previous: options.previous, before: append ? performed.get(current) : undefined,
      }
      worker.postMessage({ pixels, hand, single: true, ai: false }, [pixels.buffer])
    } else worker.postMessage({ pixels, options, ai, guidance: maps }, [pixels.buffer])
  }

  // Judge a library photo again now its subject is known.
  function refineFit(image: HTMLImageElement, guidance: Guidance) {
    void editor.photos.record(image)?.then(record => {
      if (!record?.fit || record.fit.refined) return
      record.fit = refineSandFit(record.fit, guidance)
      return editor.photos.saveFit(record.id, record.fit)
    })
  }
  function saveResult(image: HTMLImageElement, method: string) {
    const record = editor.photos.record(image)
    if (!record) return
    const output = {
      method,
      strokes: drawing.strokes.length,
      seconds: art.duration,
      thumbnail: sandPreview(photo.result),
      created: Date.now(),
    }
    void record.then(saved => saved && editor.photos.saveOutput(saved.id, output))
  }
  // Save only the accent that made it onto the glass. A suggestion rejected
  // for weak colour should not reappear in a follow-up edit.
  function savePlan(image: HTMLImageElement, plan: PhotoPlan, accentRegion: number | undefined, accent: boolean) {
    const { artist } = plan.answer
    if (artist?.palette === 'auto') {
      if (!accent) artist.palette = 'mono'
      artist.regions = artist.regions.map((r, i) => i === accentRegion ? r : { ...r, material: null })
    }
    photo.showPlan(plan)
    void editor.photos.record(image)?.then(record => {
      if (!record) return
      record.plan = plan
      return editor.photos.savePlan(record.id, plan)
    })
  }
}

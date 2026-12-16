import type { Answer } from '../../ai/contract.ts'
import { keepPip, respectPalette } from '../../ai/direction.ts'
import { modelPicker } from '../../ai/models.ts'
import type { Axis } from '../../camera/camera.ts'
import type { Guidance } from '../../photo/guidance.ts'
import { cols, rows } from '../../photo/photo.ts'
import type { PhotoPalette } from '../../photo/region.ts'
import type { Stroke } from '../../sand/sand.ts'
import { button, get, input, select, updateRange } from '../dom.ts'
import type { Editor, PhotoToSand } from '../editor.ts'
import { drawPhoto } from './drawPhoto.ts'
import { fitPhoto, paintGuidance, upright } from './fitting.ts'
import { photoJob } from './job.ts'
import type { PhotoPlan } from './library.ts'

const setting = (name: string) => input('image-' + name).valueAsNumber / 100

// The open photo and the controls that turn it into a drawing.
export function photoToSand(
  editor: Parameters<typeof drawPhoto>[0] & Pick<Editor, 'tabs' | 'photos'>,
): PhotoToSand {
  const { art, drawing, choices } = editor
  const method = select('image-mode'), palette = select('image-palette'), provider = select('image-provider')
  const direction = get<HTMLTextAreaElement>('image-brief')
  const convert = button('convert-image'), append = button('append-image')
  const shown = get<HTMLCanvasElement>('source-image')
  const shownResult = get<HTMLCanvasElement>('sand-image')
  const models = modelPicker()
  // The fitted photo and its sand, in glass pixels for the planner. The
  // panel and the director see both upright, as the camera films them.
  const fitted = document.createElement('canvas')
  const result = document.createElement('canvas')
  result.width = cols
  result.height = rows
  let image: HTMLImageElement | undefined
  let plan: PhotoPlan | undefined
  let guidance: Guidance | undefined
  // The strokes last made from this photo, while they are on the glass.
  let made: Stroke[] | undefined

  const along = () => choices.axis === 'along'
  const report = (text: string) => { get('image-report').textContent = text }
  const job = photoJob((busy) => {
    button('film-review').disabled = busy || !drawing.strokes.length || editor.pen.inking
    append.disabled = busy
    convert.disabled = button('reuse-plan').disabled = button('reuse-mono').disabled = button('review-cut').disabled = busy
    button('cancel-image').hidden = !busy
    button('close-image').disabled = button('trace').disabled = busy
    palette.disabled = busy
    direction.disabled = busy
    provider.disabled = select('image-model').disabled = busy
  })

  function showPlan(next?: PhotoPlan) {
    plan = next
    get('image-saved').hidden = !plan
    button('reuse-mono').hidden = (plan?.answer.artist?.palette ?? 'mono') === 'mono'
    get('image-summary').textContent = plan
      ? (plan.provider === 'claude' ? 'Claude' : 'Codex') +
        (plan.model ? ' · ' + models.label(plan.provider, plan.model) : '') +
        ' · ' +
        plan.answer.message
      : ''
  }
  function showSand() {
    art.copyDrawing(result)
    upright(result, shownResult, along())
  }

  // What the selected method does, and who it talks to.
  function describe() {
    const director = method.value === 'director'
    const performing = method.value === 'performance'
    append.hidden = director || !drawing.bare || !drawing.strokes.length
    const continuing = !append.hidden
    convert.textContent = director ? 'Generate drawing & story' : continuing ? 'Replace drawing' : 'Create drawing'
    convert.classList.toggle('primary', !continuing)
    convert.classList.toggle('bordered', continuing)
    append.classList.toggle('primary', continuing)
    get('image-method').textContent =
      (director
        ? 'Sends the photo, your direction and scene settings to ' + provider.selectedOptions[0].text + ' to plan the drawing and camera.'
        : performing
          ? 'Works on this device. The arm spreads the Stage sand, carves light and rolls the grains into new shapes.'
          : method.value === 'ai'
            ? 'Finds the subject and contours on this device.'
            : 'Matches light and shade on this device.') + (continuing
          ? ' Transform keeps the film and reshapes its sand. Replace starts over. You can undo either choice.'
          : ' Replaces the drawing in one undoable step.')
  }
  const fit = (target: HTMLCanvasElement, lie: Axis) =>
    fitPhoto(image!, target, { trim: setting('crop'), along: lie === 'along', classic: method.value === 'classic' })
  function prepare() {
    if (!image) return
    guidance = undefined
    get('image-analysis').hidden = true
    const director = method.value === 'director'
    const performing = method.value === 'performance'
    get('image-performance').hidden = !performing
    get('image-sands').hidden = performing
    palette.querySelector<HTMLOptionElement>('[value=auto]')!.disabled = !director
    if (!director && !performing && palette.value === 'auto') palette.value = 'mono'
    get('image-director').hidden = !director
    get('image-manual').hidden = director || performing
    describe()
    fit(fitted, choices.axis)
    upright(fitted, shown, along())
  }
  function changed() {
    job.end()
    get('image-review').hidden = true
    made = undefined
    result.getContext('2d')!.clearRect(0, 0, result.width, result.height)
    shownResult.getContext('2d')!.clearRect(0, 0, shownResult.width, shownResult.height)
    report('')
  }

  function load(next: HTMLImageElement) {
    image = next
    palette.value = 'mono'
    get('image-name').textContent = next.dataset.name ?? ''
    showPlan()
    // Photos found through a subject search start with its reveal brief.
    const brief = next.dataset.brief ?? ''
    direction.value = brief
    editor.tabs.show('photo')
    get('image-tools').hidden = false
    const crop = input('image-crop')
    crop.value = '0'
    crop.dispatchEvent(new Event('input'))
    void editor.photos.record(next)?.then(photo => {
      if (image !== next || plan || !photo?.plan) return
      showPlan(photo.plan)
      if (job.running || direction.value !== brief || setting('crop')) return
      direction.value = photo.plan.direction
      crop.valueAsNumber = photo.plan.crop
      crop.dispatchEvent(new Event('input'))
    })
    editor.photos.mark()
  }
  function close() {
    image = undefined
    guidance = undefined
    get<HTMLCanvasElement>('image-map').width = 0
    get('image-tools').hidden = true
    fitted.width = 0
    changed()
    editor.photos.mark()
  }

  const create = drawPhoto(editor, {
    job, fit, showSand, showPlan, report,
    get image() { return image },
    get guidance() { return guidance },
    fitted,
    result: shownResult,
    showGuidance(maps, turned) {
      guidance = maps
      upright(paintGuidance(maps), get<HTMLCanvasElement>('image-map'), turned)
      get('image-analysis').hidden = false
    },
    keep(strokes) { made = strokes },
  })

  // Rebuild the same composition locally without overwriting its original palette.
  function reusePlan(oneSand: boolean) {
    if (!plan) return
    const trim = input('image-crop')
    if (trim.valueAsNumber !== plan.crop) {
      trim.valueAsNumber = plan.crop
      trim.dispatchEvent(new Event('input'))
    }
    const answer: Answer = oneSand ? respectPalette(plan.answer, 'mono', true) : plan.answer
    palette.value = answer.artist?.palette ?? 'mono'
    direction.value = plan.direction
    create({ proposal: { ...answer, changes: keepPip(answer.changes, editor.director.scene().controls) }, seen: plan.axis ?? 'across' })
  }

  provider.addEventListener('change', describe)
  for (const range of document.querySelectorAll<HTMLInputElement>('#image-tools input[type=range]')) {
    const label = range.parentElement!.querySelector('output')!
    const sync = () => {
      updateRange(range)
      label.textContent = range.value + '%'
    }
    sync()
    range.oninput = () => {
      sync()
      if (range.id === 'image-crop') prepare()
      changed()
    }
  }
  method.onchange = () => {
    prepare()
    changed()
  }
  palette.onchange = changed
  select('image-pace').onchange = changed
  select('image-passes').onchange = changed
  input('image-reveal').onchange = changed
  button('close-image').onclick = close
  button('cancel-image').onclick = () => {
    job.end()
    report('Cancelled. Your drawing is unchanged.')
  }
  button('next-photo').onclick = () => {
    if (editor.pen.pointer !== undefined) return
    editor.playback.stop()
    if (editor.pen.inking) editor.pen.leave()
    if (method.value === 'director') method.value = 'ai'
    if (image) close()
    editor.tabs.show('photo')
    input('photo').click()
  }
  append.onclick = () => {
    if (drawing.bare && drawing.strokes.length && method.value !== 'director') create({ append: true })
  }
  convert.onclick = () => method.value === 'director' ? void editor.director.generate() : create()
  button('reuse-plan').onclick = () => reusePlan(false)
  button('reuse-mono').onclick = () => reusePlan(true)

  return {
    job,
    shown,
    get image() { return image },
    get plan() { return plan },
    get drawn() { return !!made && made === drawing.strokes },
    get palette() { return (method.value === 'performance' ? 'mono' : palette.value) as PhotoPalette },
    get brief() { return direction.value.trim() },
    modelLabel: models.label,
    aspect: () => image ? image.naturalWidth / Math.max(1, image.naturalHeight) : 1,
    load,
    direct(next) {
      method.value = 'director'
      load(next)
    },
    close,
    refit() {
      if (!image) return
      prepare()
      if (made === drawing.strokes) showSand()
    },
    showSand,
    report,
    create,
    refresh() {
      if (image) describe()
    },
  }
}

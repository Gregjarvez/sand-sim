import { get, button, input, mainArea, say } from '../dom.ts'
import type { Editor, PhotoRef, Photos } from '../editor.ts'
import { photoLibrary, type PhotoCredit } from './library.ts'
import { sourceFinder } from './sources.ts'

async function decode(file: File) {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    return image
  } finally {
    URL.revokeObjectURL(url)
  }
}

// Every way a photo comes in: the library, the photo finder, a file picker
// and dropping a file anywhere on the page.
export function photoBrowser(editor: Pick<Editor, 'photo' | 'guide' | 'pen'>): Photos {
  const records = new WeakMap<HTMLImageElement, Promise<PhotoRef | undefined>>()
  const library = photoLibrary((file, trace, photo) => void open(file, trace, photo))
  let opening = 0, marking = 0

  async function open(file: File, asGuide: boolean, photo?: PhotoRef, credit?: PhotoCredit) {
    const turn = ++opening
    editor.photo.job.end()
    try {
      const image = await decode(file)
      if (turn !== opening) return
      image.dataset.name = credit?.title || file.name
      const brief = (credit ?? photo?.credit)?.brief
      if (brief) image.dataset.brief = brief
      records.set(image, photo ? Promise.resolve(photo) : library.save(file, image, credit))
      if (asGuide) {
        editor.photo.close()
        editor.guide.show(image)
      } else editor.photo.load(image)
      get(asGuide ? 'guide-controls' : 'image-tools').scrollIntoView({ block: 'nearest' })
    } catch {
      say('Could not read this photo. Try a PNG or JPEG.')
    } finally {
      input('photo').value = ''
    }
  }

  sourceFinder({
    openImported: (file, credit) => open(file, false, undefined, credit),
    saveImported: async (file, credit) => !!(await library.save(file, await decode(file), credit)),
  })
  button('choose-image').onclick = () => input('photo').click()
  input('photo').onchange = () => {
    const file = input('photo').files?.[0]
    if (file) void open(file, false)
  }
  // Drop a photo anywhere to plan a drawing from it.
  acceptDrops((file) => {
    if (!file || mainArea().inert || editor.pen.pointer !== undefined) {
      if (!file) say('That is not a photo. Drop a PNG or JPEG.')
      return
    }
    void open(file, false)
  })

  return {
    record: (image) => records.get(image),
    open,
    // The photo open in Photo to sand, or else the tracing guide.
    mark() {
      const turn = ++marking
      const image = editor.photo.image ?? editor.guide.image
      const record = image && records.get(image)
      if (!record) return library.select()
      void record.then(photo => turn === marking && library.select(photo?.id, editor.photo.image ? 'convert' : 'trace'))
    },
    saveFit: library.saveFit,
    savePlan: library.savePlan,
    saveOutput: library.saveOutput,
  }
}

function acceptDrops(open: (file: File | undefined) => void) {
  let dragging = 0
  const layer = get('drop'), zone = get('photo-drop')
  const hasFiles = (event: DragEvent) => [...(event.dataTransfer?.items ?? [])].some((item) => item.kind === 'file')
  function leave() {
    dragging = 0
    layer.hidden = true
    zone.classList.remove('over')
  }
  window.addEventListener('dragenter', (event) => {
    if (!hasFiles(event) || mainArea().inert) return
    event.preventDefault()
    dragging++
    layer.hidden = false
    zone.classList.add('over')
  })
  window.addEventListener('dragover', (event) => {
    if (hasFiles(event)) event.preventDefault()
  })
  window.addEventListener('dragleave', () => {
    if (--dragging > 0) return
    leave()
  })
  window.addEventListener('drop', (event) => {
    leave()
    const file = [...(event.dataTransfer?.files ?? [])].find((f) => f.type.startsWith('image/'))
    if (!hasFiles(event)) return
    event.preventDefault()
    open(file)
  })
}

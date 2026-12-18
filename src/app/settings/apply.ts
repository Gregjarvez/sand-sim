import { loadScenery } from '../../stage/scenery.ts'
import { contactMap } from '../../story/cut.ts'
import { openingShots, type Marker } from '../../story/story.ts'
import type { Setting } from '../../tools/film.ts'
import { button, get, input, select } from '../dom.ts'
import type { Editor } from '../editor.ts'

// Film with a changed setting, and keep playing where possible.
export function applySetting(
  editor: Pick<Editor, 'art' | 'drawing' | 'settings' | 'store' | 'playback' | 'arm' | 'sound' | 'refresh'>,
  control: string,
) {
  const { art, drawing, settings, playback, sound } = editor
  const resume = playback.playing
  if (control === 'mechanism' || control === 'machine' || control === 'camera') editor.arm.inspect(false)
  const before = art.score
  const previousTiming = playback.timing
  const previousCamera = art.soundCamera?.take
  const previousLead = art.lead
  art.configure(settings.read())
  // Keep the same grain contact when the opening or mechanism changes.
  const after = art.score
  const changed = before.duration !== after.duration || before.firstContact !== after.firstContact
  const restartSound = (control === 'camera' && !!drawing.story.markers) || changed || before.axes !== after.axes || ['clearance', 'material', 'head'].includes(control)
  if (resume && restartSound) sound.stop()
  const remap = contactMap(before, after, { pour: control === 'pour' })
  if (changed) {
    const { position } = playback
    if (position > 0 && position < 1) playback.place(remap(position))
    if (drawing.story.markers && drawing.strokes.length) {
      const pivot = input('machine').checked && select('mechanism').value === 'pivot'
      const markers: Marker[] = !previousLead && art.lead
        ? openingShots(art.lead, after.duration, 1 / Number(select('export-speed').value), pivot) : []
      for (const marker of drawing.story.markers) {
        if (previousLead && !art.lead && marker.start * before.duration < previousLead - 1e-6) continue
        const start = markers.length ? remap(marker.start) : 0
        if (start < 1 && start > (markers.at(-1)?.start ?? -1)) markers.push({ ...marker, start })
      }
      drawing.story = { ...drawing.story, markers: markers.length ? markers : undefined }
      art.configure(settings.read())
      editor.store.save()
    }
  }
  playback.draw(playback.position, playback.position === 1)
  if ((control === 'setting' || control === 'camera') && settings.read().view) {
    const chosen = select('setting').value as Setting
    const solver = get('solver')
    solver.dataset.busy = 'true'
    void loadScenery(chosen).then((ok) => {
      if (!art.measuring) delete solver.dataset.busy
      if (ok && select('setting').value === chosen && settings.read().view)
        playback.draw(playback.position, playback.position === 1)
    })
  }
  editor.refresh()
  if (!resume || button('replay').disabled) {
    playback.stop()
    sound.prime()
  } else if (restartSound || previousTiming !== playback.timing || previousCamera !== art.soundCamera?.take) sound.sync(playback.playhead)
  settings.save()
  editor.store.keepMeasurements()
}

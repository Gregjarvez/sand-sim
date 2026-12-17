import { openingShots, type Marker } from '../../story/story.ts'
import { button, input, select } from '../dom.ts'
import type { Art, Editor } from '../editor.ts'

// Keep cuts on the same contact even when the rack changes the gaps
// between strokes. Find the surrounding samples on the original clock.
function remap(progress: number, before: Art['score'], after: Art['score'], control: string) {
  const time = progress * before.duration
  const t = time - before.firstContact
  // Adding or removing the pour shifts the pickup without stretching it.
  if (t < 0 && control === 'pour') return Math.max(0, after.firstContact + t) / after.duration
  if (t < 0) return time / before.firstContact * after.firstContact / after.duration
  let lo = 0, hi = before.samples.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (before.samples[mid].t <= t) lo = mid + 1
    else hi = mid
  }
  const a = before.samples[lo - 1]?.t ?? 0
  const b = before.samples[lo]?.t ?? before.duration - before.firstContact
  const u = Math.max(0, (t - a) / Math.max(0.000001, b - a))
  const from = after.samples[lo - 1]?.t ?? 0
  const to = after.samples[lo]?.t ?? after.duration - after.firstContact
  return (after.firstContact + from + u * (to - from)) / after.duration
}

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
  if (changed) {
    const { position } = playback
    if (position > 0 && position < 1) playback.place(remap(position, before, after, control))
    if (drawing.story.markers && drawing.strokes.length) {
      const pivot = input('machine').checked && select('mechanism').value === 'pivot'
      const markers: Marker[] = !previousLead && art.lead
        ? openingShots(art.lead, after.duration, 1 / Number(select('export-speed').value), pivot) : []
      for (const marker of drawing.story.markers) {
        if (previousLead && !art.lead && marker.start * before.duration < previousLead - 1e-6) continue
        const start = markers.length ? remap(marker.start, before, after, control) : 0
        if (start < 1 && start > (markers.at(-1)?.start ?? -1)) markers.push({ ...marker, start })
      }
      drawing.story = { ...drawing.story, markers: markers.length ? markers : undefined }
      art.configure(settings.read())
      editor.store.save()
    }
  }
  playback.draw(playback.position, playback.position === 1)
  editor.refresh()
  if (!resume || button('replay').disabled) {
    playback.stop()
    sound.prime()
  } else if (restartSound || previousTiming !== playback.timing || previousCamera !== art.soundCamera?.take) sound.sync(playback.playhead)
  settings.save()
}

import { FileAudio } from 'lucide'
import { sampleRate } from '../../audio/track.ts'
import { channels, defaultMix, type Recordings } from '../../soundtrack/foley.ts'
import { FilmMonitor } from '../../soundtrack/monitor.ts'
import { relabel } from '../../ui/icons.ts'
import { button, get, input, pressed, say, select, toggle, updateRange } from '../dom.ts'
import type { Editor, Sound } from '../editor.ts'

// Read a recording as one channel at the film's sample rate.
async function readRecording(file: File) {
  const decoder = new OfflineAudioContext(1, 1, sampleRate)
  const audio = await decoder.decodeAudioData(await file.arrayBuffer())
  const mono = new Float32Array(audio.length)
  for (let i = 0; i < audio.numberOfChannels; i++) {
    const samples = audio.getChannelData(i)
    for (let j = 0; j < mono.length; j++) mono[j] += samples[j] / audio.numberOfChannels
  }
  return mono
}

// The mix, the user's own recordings and the sound that plays with the
// preview. It also keeps the film clock, which follows the sound when on.
export function soundMixer(editor: Pick<Editor, 'art' | 'settings' | 'playback'>): Sound {
  const { art } = editor
  const preview = new FilmMonitor()
  const volume = input('volume')
  const speaker = button('listen')
  const speed = () => Number(select('speed').value)
  const mix = { ...defaultMix }
  let recordings: Recordings = {}
  let origin = 0

  for (const key of ['master', ...channels] as const) {
    const master = key === 'master'
    const slider = master ? volume : input(key + '-volume')
    const output = get(master ? 'level' : key + '-level')
    function setLevel() {
      output.textContent = slider.value + '%'
      slider.setAttribute('aria-valuetext', slider.value + '%')
      updateRange(slider)
      const value = slider.valueAsNumber / 100
      if (key === 'master') preview.setLevel(value)
      else {
        mix[key] = value
        preview.setChannel(key, value)
      }
    }
    slider.oninput = setLevel
    slider.onchange = () => editor.settings.save()
    setLevel()
  }

  for (const key of channels) {
    const picker = input(key + '-clip')
    const reset = button(key + '-reset')
    const pick = button(key + '-pick')
    pick.onclick = () => picker.click()
    function setClip(clip?: Float32Array, name = 'Choose file') {
      relabel(pick, FileAudio, name)
      recordings = { ...recordings, [key]: clip }
      preview.useRecordings(recordings)
      reset.hidden = !clip
      if (!clip) picker.value = ''
      if (editor.playback.playing) sync(editor.playback.playhead)
    }
    relabel(pick, FileAudio, 'Choose file')
    reset.onclick = () => setClip()
    picker.onchange = async () => {
      const file = picker.files?.[0]
      if (!file) return
      pick.disabled = reset.disabled = true
      try {
        setClip(await readRecording(file), file.name)
        say('')
      } catch {
        setClip()
        say('Could not read that recording, so the built-in sound stays. Try a WAV or MP3.')
      } finally {
        pick.disabled = reset.disabled = false
      }
    }
  }

  function unavailable() {
    preview.stop()
    toggle('listen', false)
    say('Sound preview stopped. Press M to try again.')
  }
  function sync(offset: number) {
    if (pressed('listen')) {
      try {
        preview.start(art.score, art.duration, offset, unavailable, speed(), editor.playback.timing, art.soundCamera)
      } catch {
        unavailable()
      }
    } else preview.stop()
    origin = performance.now() - (offset * 1000) / speed()
  }
  function prime() {
    if (editor.playback.playing || speaker.disabled || !pressed('listen')) return
    try {
      preview.prepare(art.score, art.duration, editor.playback.timing, art.soundCamera)
    } catch {
      unavailable()
    }
  }
  speaker.onclick = () => {
    toggle('listen', !pressed('listen'))
    if (editor.playback.playing) sync(editor.playback.playhead)
    else prime()
  }
  const preparing = 'Preparing sound…'
  preview.onbusy = (busy) => {
    speaker.setAttribute('aria-busy', String(busy))
    if (busy) say(preparing)
    else if (get('status').textContent === preparing) say('')
  }

  return {
    mix,
    get recordings() { return recordings },
    get volume() { return volume.valueAsNumber },
    sync,
    time: (now) => preview.time ?? ((now - origin) * speed()) / 1000,
    prime,
    stop: () => preview.stop(),
  }
}

import { parseView, views } from '../../camera/camera.ts'
import { formats, orientations } from '../../camera/delivery.ts'
import { automaticViews } from '../../camera/framing.ts'
import type { GlowSource } from '../../replay/glow.ts'
import type { FilmSettings } from '../../replay/replay.ts'
import { defaults } from '../../robot/pivot.ts'
import { warmLight } from '../../sand/backlight.ts'
import type { Material } from '../../sand/material.ts'
import { channels } from '../../soundtrack/foley.ts'
import { artifacts } from '../../stage/stage.ts'
import type { Move } from '../../story/story.ts'
import type { Setting, Tray } from '../../tools/film.ts'
import { drawingKey } from '../document/store.ts'
import { input, pressed, say, select, toggle } from '../dom.ts'
import type { Choices, Editor, Settings, Tabs } from '../editor.ts'
import { tabs as tabNames } from '../shell/tabs.ts'
import { theme } from '../shell/workspace.ts'
import { applySetting } from './apply.ts'

const filmKey = 'sand-lightbox.film.1'

// Put the saved settings back on the controls and return the other choices.
export function restoreSettings(tabs: Tabs): Choices {
  const choices: Choices = {
    view: { ...views.crane }, overheadArm: false, orientation: 'portrait', axis: 'across',
    elbow: defaults.elbow, artifact: 'candle', useModel: false, lamp: warmLight,
  }
  select('material').value = 'river'
  theme(false)
  function newFilm() {
    input('pour').checked = false
    choices.tracking = 'story'
    toggle('loop', true)
  }
  let drawn: string | null = null
  try {
    drawn = localStorage.getItem(drawingKey)
    const settings = localStorage.getItem(filmKey)
    if (!drawn && !settings) newFilm()
    const saved = JSON.parse(settings || '{}')
    if (Object.hasOwn(artifacts, saved.artifact)) choices.artifact = saved.artifact
    if (saved.camera === 'flat') choices.view = undefined
    else if (typeof saved.camera === 'string' && Object.hasOwn(automaticViews, saved.camera)) choices.tracking = saved.camera
    else choices.view = parseView(saved.camera) ?? choices.view
    if (saved.elbow === 'left') choices.elbow = 'left'
    for (const id of ['clearance', 'feed', 'vibration', 'light-hue', 'light-tint', 'light-brightness'])
      if (Number.isFinite(saved[id])) input(id).valueAsNumber = saved[id]
    if (typeof saved.loop === 'boolean') toggle('loop', saved.loop)
    if (typeof saved.tracks === 'boolean') toggle('tracks', saved.tracks)
    if (typeof saved.guides === 'boolean') toggle('guides', saved.guides)
    // Look and Machine became Stage, and Compose the storyboard page.
    const savedTab = saved.tab === 'look' || saved.tab === 'machine' ? 'stage' : saved.tab
    if (Object.hasOwn(tabNames, savedTab)) tabs.show(savedTab)
    if (Object.hasOwn(formats, saved.format))
      document.querySelector<HTMLInputElement>(`input[name=format][value=${saved.format}]`)!.checked = true
    theme(saved.light === true)
    if (Object.hasOwn(orientations, saved.orientation)) choices.orientation = saved.orientation
    if (saved.axis === 'along') choices.axis = 'along'
    for (const key of ['setting', 'tray', 'material', 'move', 'mechanism', 'head', 'quality', 'export-speed', 'still-type', 'light-cue', 'glow-source']) {
      if ([...select(key).options].some((option) => option.value === saved[key])) select(key).value = saved[key]
    }
    // Mica starts on every visit. Turning Mica off lasts until reload.
    for (const key of ['pour', 'sound', 'loudness', 'machine']) {
      if (typeof saved[key] === 'boolean') input(key).checked = saved[key]
    }
    if (Number.isFinite(saved.volume) && saved.volume >= 0 && saved.volume <= 100)
      input('volume').valueAsNumber = saved.volume
    for (const key of ['glow-strength', 'glow-pool']) {
      const range = input(key)
      if (Number.isFinite(saved[key]) && saved[key] >= Number(range.min) && saved[key] <= Number(range.max))
        range.valueAsNumber = saved[key]
    }
    for (const key of channels) {
      const value = saved.mix?.[key]
      if (Number.isFinite(value) && value >= 0 && value <= 1)
        input(key + '-volume').valueAsNumber = Math.round(value * 100)
    }
  } catch {
    if (!drawn) newFilm()
  }
  return choices
}

export function filmSettings(
  editor: Pick<Editor, 'choices' | 'drawing' | 'tabs' | 'sound' | 'frame' | 'camera'> & Parameters<typeof applySetting>[0],
): Settings {
  const { choices } = editor
  return {
    apply: (control) => applySetting(editor, control),
    read: (): FilmSettings => ({
      orientation: choices.orientation,
      axis: choices.axis,
      backlight: choices.lamp,
      brightness: input('light-brightness').valueAsNumber / 100,
      view: choices.view,
      tracking: choices.tracking,
      story: editor.drawing.story,
      storySpeed: Number(select('export-speed').value),
      overheadArm: choices.overheadArm,
      mechanism: select('mechanism').value as FilmSettings['mechanism'],
      head: select('head').value as FilmSettings['head'],
      feed: input('feed').valueAsNumber / 100,
      vibration: input('vibration').valueAsNumber / 100,
      elbow: choices.elbow,
      clearance: input('clearance').valueAsNumber,
      move: select('move').value as Move,
      machine: input('machine').checked,
      scout: input('scout').checked,
      material: select('material').value as Material,
      setting: select('setting').value as Setting,
      tray: select('tray').value as Tray,
      artifact: choices.useModel && choices.model ? choices.model : choices.artifact,
      pour: input('pour').checked,
      light: { hue: input('light-hue').valueAsNumber, tint: input('light-tint').valueAsNumber },
      cue: select('light-cue').value as FilmSettings['cue'],
      glow: {
        source: select('glow-source').value as GlowSource,
        strength: input('glow-strength').valueAsNumber / 100,
        pool: input('glow-pool').valueAsNumber / 100,
      },
    }),
    save() {
      try {
        localStorage.setItem(
          filmKey,
          JSON.stringify({
            material: select('material').value,
            setting: select('setting').value,
            tray: select('tray').value,
            'light-hue': input('light-hue').valueAsNumber,
            'light-tint': input('light-tint').valueAsNumber,
            'light-brightness': input('light-brightness').valueAsNumber,
            artifact: choices.artifact,
            pour: input('pour').checked,
            sound: input('sound').checked,
            loudness: input('loudness').checked,
            machine: input('machine').checked,
            volume: editor.sound.volume,
            mix: editor.sound.mix,
            camera: choices.tracking ?? choices.view ?? (choices.overheadArm ? editor.camera.presets().crane : 'flat'),
            mechanism: select('mechanism').value,
            head: select('head').value,
            feed: input('feed').valueAsNumber,
            vibration: input('vibration').valueAsNumber,
            elbow: choices.elbow,
            clearance: input('clearance').valueAsNumber,
            loop: pressed('loop'),
            tracks: pressed('tracks'),
            light: pressed('theme'),
            move: select('move').value,
            guides: pressed('guides'),
            tab: editor.tabs.current,
            format: editor.frame.format(),
            orientation: choices.orientation,
            axis: choices.axis,
            quality: select('quality').value,
            'export-speed': select('export-speed').value,
            'still-type': select('still-type').value,
            'light-cue': select('light-cue').value,
            'glow-source': select('glow-source').value,
            'glow-strength': input('glow-strength').valueAsNumber,
            'glow-pool': input('glow-pool').valueAsNumber,
          }),
        )
      } catch {
        say('Could not save the film settings. They last until you close the tab.')
      }
    },
  }
}

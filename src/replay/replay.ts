import { revealCamera } from '../camera/revealCamera.ts'
import { readScan, retimeScan, sameMarks, sandChange, scanKey, type SandChange } from '../story/sandChange.ts'
import { scanAside } from '../story/scanAside.ts'
import { storyRhythm, type Rhythm } from '../story/rhythm.ts'
import { sceneTimes } from '../story/composition.ts'
import { fullBowls } from '../tools/reservoir.ts'
import { followsStory, glide, type Move, type Story } from '../story/story.ts'
import { backlight, blendLamp, type Backlight } from '../sand/backlight.ts'
import { park, schedule } from '../tools/changer.ts'
import { dialVisit, glowKnob, lampAt, lightAt, opening, type Cue, type DialPlan, type Light } from '../tools/dial.ts'
import { evenLight, glowField, type GlowFilm, type GlowSettings } from './glow.ts'
import { drawClumps } from '../tools/clumps.ts'
import type { Head } from '../tools/dispenser.ts'
import { armAxes, bridgeAxes } from '../soundtrack/servo.ts'
import { type Stroke, surface, width, height } from '../sand/sand.ts'
import { flatBed, physicalBed, type Bed, type Edit } from './bed.ts'
import { createStage, left, top, type Artifact } from '../stage/stage.ts'
import type { TableModel } from '../stage/tableModel.ts'
import { gestures } from '../tools/gesture.ts'
import { plateWindow, type Material, type Setting, type Tray } from '../tools/film.ts'
import type { Orientation } from '../camera/delivery.ts'
import { bowlProgress, release, scooped, spoutAt, streamDuration, timeline } from '../tools/prelude.ts'
import { drive } from '../robot/machine.ts'
import { supplyForFilm } from '../tools/deposition.ts'
import { fallingSand } from '../tools/stream.ts'
import { travel, viewsFor, type Axis, type View } from '../camera/camera.ts'
import { createSet } from '../stage/set.ts'
import { loadScenery } from '../stage/scenery.ts'
import { loadWood } from '../stage/wood.ts'
import { defaults, ease, gateCloseTime, pivotPath, pourHeight, type Elbow, type Pivot } from '../robot/pivot.ts'
import { act, type Acting } from '../robot/acting.ts'
import { perform, scoutPerformance } from '../robot/scout.ts'
import { flatArm } from '../stage/pivot-flat.ts'
import { framing, inspectView, rackView, type AutomaticView } from '../camera/framing.ts'

export type FilmSettings = {
  backlight?: Backlight
  brightness?: number
  setting?: Setting
  tray?: Tray
  material: Material
  pour: boolean
  artifact: Artifact | TableModel
  // Where the camera stands in the 3D set. Leave it out for the flat,
  // perfectly overhead plate.
  view?: View
  // The frame the camera films. Vertical unless set.
  orientation?: Orientation
  // How the drawing lies on the tray, and so where the camera stands.
  axis?: Axis
  move?: Move
  // Show the drawing machine in the 3D set.
  machine?: boolean
  scout?: boolean
  mechanism?: 'pivot' | 'bridge'
  head?: Head
  feed?: number
  vibration?: number
  elbow?: Elbow
  clearance?: number
  tracking?: AutomaticView
  storySpeed?: number
  story?: Story
  // Keep the pivot visible on devices without a WebGL 2 camera.
  overheadArm?: boolean
  // The table light as set on the knobs, and whether the machine turns
  // them to it after the drawing.
  light?: Light
  cue?: Cue
  // Local light under and over the glass. Off unless set.
  glow?: GlowSettings
}

// What the sand of a film looked like over time, kept between visits.
// Bump the version if the grain scan or the scheduling rules change.
export type Rehearsal = { key: string; changes: SandChange }
type Preview = { rhythm?: Rhythm; acting?: Acting; inspect?: boolean; lift?: number; drawing?: boolean; fixed?: View }
function usesPivot(settings: FilmSettings) {
  return !!(settings.view || settings.overheadArm) && settings.mechanism !== 'bridge'
}

export async function replay(
  canvas: HTMLCanvasElement,
  filmFrames = 0,
  mode: Bed['backend'] | 'auto' = 'auto',
  fallback?: (error: Error) => void,
  initialSetting?: Setting | false,
) {
  const c = canvas.getContext('2d', { alpha: false })!
  // The photographed room and timber load alongside the sand. The 3D set is
  // built on first use and needs them ready to render the same frame each time.
  const wood = loadWood()
  const rooms = initialSetting === false ? Promise.resolve(true) : loadScenery(initialSetting)
  let supply: ReturnType<typeof supplyForFilm> | undefined
  const getSupply = () => (supply ??= supplyForFilm())
  let falling: ReturnType<typeof fallingSand> | undefined
  let settings: FilmSettings = { material: 'river', pour: true, artifact: 'candle' }
  let strokes: Stroke[] = []
  let motion = gestures([])
  let film = timeline(motion, settings.pour)
  let scenes: ReturnType<typeof sceneTimes> = []
  let arm = pivotPath(motion.samples, film)
  let axes = bridgeAxes(film.pose)
  let changes: SandChange | undefined
  // A long film is reopened before its sand is measured. Until then the
  // Story camera runs without the pace and the reveals it takes from it.
  let reopened: (() => void) | undefined
  let giveUp: (() => void) | undefined
  let rhythm: Rhythm | undefined
  let take: ReturnType<typeof framing> | undefined
  let pivot: Pivot | undefined
  let performance: ReturnType<typeof scoutPerformance> | undefined
  let lighting: GlowFilm | undefined
  // Where local light finds the work: the falling sand in the opening,
  // then the tip whenever it touches the glass.
  function lightPlan(visits: DialPlan[]): GlowFilm {
    const { duration, firstContact, lead } = film
    const pours = !bare && settings.pour
    const key = settings.story?.subject?.key
    const inKey = (s: { x: number; y: number }) => !!key && s.x >= key[0] && s.x <= key[2] && s.y >= key[1] && s.y <= key[3]
    const span = motion.samples.at(-1)?.t ?? 0
    const first = motion.samples.find(s => s.t > span / 2 && inKey(s))
    return {
      duration,
      firstContact,
      lifted: arm.lifted,
      visits,
      start: pours ? release : firstContact,
      subject: settings.story?.subject,
      keyStart: first && firstContact + first.t,
      tool(time) {
        if (time < lead) {
          const t = film.pourTime(time)
          if (!pours || t <= release || t >= release + streamDuration) return
          return { ...spoutAt(t), weight: Math.min(1, (t - release) / 0.8, (release + streamDuration - t) / 0.8) }
        }
        // Trail the last second and a half of contact, so the pool drifts
        // after the tip and fades while the arm is at the rack.
        let x = 0,
          y = 0,
          n = 0
        for (let k = 0; k < 24; k++) {
          const t = time - 0.0625 * k
          if (t < firstContact || t > arm.lastContact) continue
          const p = arm.spindle(t)
          if (!p.pressure && !p.flow) continue
          x += p.x
          y += p.y
          n++
        }
        return n ? { x: x / n, y: y / n, weight: n / 24 } : undefined
      },
    }
  }
  let loading: Material | undefined
  let view: View | undefined
  let standard: Bed
  let layers: Bed | undefined
  let bare = false
  const activeBed = () => (bare ? (layers ??= flatBed(true)) : standard)
  // Preview can recover the current drawing from saved contacts after a
  // device loss. An export must finish with the solver seen in the editor.
  function recover(error: Error) {
    if (mode !== 'auto') return
    standard?.dispose()
    standard = flatBed()
    if (!bare) standard.load(motion.samples, 'replace')
    fallback?.(error)
  }
  if (mode === '2d') standard = flatBed()
  else {
    try {
      standard = await physicalBed(recover, !filmFrames)
    } catch (error) {
      if (mode === '3d') throw error
      recover(error instanceof Error ? error : Error('Unable to start WebGPU'))
    }
  }
  await Promise.all([wood, rooms])
  // Each renderer is only built for a frame that needs it.
  let stage: ReturnType<typeof createStage> | undefined
  let set: ReturnType<typeof createSet> | undefined
  let glass: CanvasRenderingContext2D | undefined
  let flatOnly = false
  function space() {
    if (flatOnly) return
    if (set?.lost()) {
      set.dispose()
      set = undefined
      flatOnly = true
      return
    }
    if (!set) {
      try {
        set = createSet()
      } catch (error) {
        console.warn('Lightbox is using the flat table', error)
      }
      flatOnly = !set
    }
    return set
  }
  function plan(edit: Edit = 'replace') {
    motion = gestures(strokes)
    const bridge = !!settings.view && settings.mechanism === 'bridge'
    const robot = !!(settings.machine && motion.samples.length && usesPivot(settings))
    // An opening cue sends the arm from its park to the knobs first. It
    // picks up the first tool only once the light is set. A hidden or rail
    // machine leaves the knobs to turn on their own as the drawing begins.
    let dial = settings.cue === 'opening' && motion.samples.length ? dialVisit(0, park, robot) : undefined
    // Local light adds a GLOW turn at the opening, after any colour, and
    // another at the reveal.
    const glowing = !!motion.samples.length && (settings.glow?.source ?? 'off') !== 'off'
    const glows: DialPlan[] = glowing ? [dialVisit(dial ? dial.end + 0.3 : 0, park, robot, ['glow'])] : []
    const opened = Math.max(dial?.end ?? 0, glows[0]?.end ?? 0)
    const tools =
      settings.machine && motion.samples.length && (usesPivot(settings) || (bridge && bare))
        ? schedule(motion.samples, bridge ? 'sleeve' : settings.head ?? 'sleeve', pourHeight, settings.material, bridge,
          robot ? opened : 0)
        : undefined
    // After the last tool goes back, the arm dials in the table light.
    let extra = 0
    const span = motion.samples.at(-1)?.t ?? 0
    if (settings.cue === 'reveal' && motion.samples.length) {
      dial = dialVisit(tools ? tools.end + 0.45 : span + 1.2, park, robot)
      extra = dial.end - dial.start + 0.6
    }
    if (glowing) {
      const after = settings.cue === 'reveal' && dial ? dial.end + 0.3 : tools ? tools.end + 0.45 : span + 1.2
      const turn = dialVisit(after, park, robot, ['glow'])
      glows.push(turn)
      // Hold the swell before the light eases back for a loop.
      extra = turn.end - (settings.cue === 'reveal' && dial ? dial.start : turn.start) + 0.6 + 2.5
    }
    film = timeline(motion, !bare && settings.pour, usesPivot(settings), settings.feed, tools, dial, extra, glows)
    scenes = sceneTimes(strokes, motion.samples, film.firstContact, film.duration)
    activeBed().load(motion.samples, edit)
    arm = pivotPath(
      motion.samples,
      film,
      {
        head: usesPivot(settings) ? settings.head : 'sleeve',
        scout: settings.scout && settings.machine && usesPivot(settings),
        vibration: settings.vibration,
        elbow: settings.elbow ?? defaults.elbow,
        clearance: settings.clearance ?? defaults.clearance,
      },
      settings.overheadArm ? { x: 0, y: 0 } : undefined,
    )
    lighting = glowing ? lightPlan(glows) : undefined
    performance = arm.scout ? scoutPerformance(arm, film) : undefined
    const drives = usesPivot(settings) ? armAxes(arm.pose) : bridgeAxes(film.pose)
    const first = film.firstContact
    axes = tools?.tank.rotations.length ? t => [...drives(t), tools.tank.angleAt(t - first)] : drives
    reopened = undefined
    forget()
    rhythm = undefined
    take = undefined
  }
  function forget() {
    changes = undefined
    giveUp?.()
    giveUp = undefined
  }
  function measure() {
    const { duration, firstContact, lead } = film
    const request: Parameters<typeof sandChange> = [motion.samples, { duration, firstContact, lead }, bare,
      scenes.map(({ until, subject }) => ({ until, subject })), settings.story?.subject]
    if (!reopened) {
      changes = sandChange(...request)
      return
    }
    giveUp ??= scanAside(request, (measured) => {
      const ready = reopened
      changes = measured
      // Without a worker, the next frame measures the sand itself.
      reopened = giveUp = rhythm = take = undefined
      ready?.()
    })
  }
  function rehearsalKey() {
    return JSON.stringify([2, bare, scanKey(strokes, motion.samples, film),
      settings.head, settings.material, settings.cue, settings.glow?.source, settings.story?.subject])
  }
  function reset(next: Stroke[], edit: Edit = 'replace', emptyGlass = bare) {
    // A new hold or title keeps the marks, so it keeps what they look like.
    const clock = () => ({ duration: film.duration, firstContact: film.firstContact, samples: motion.samples })
    const subjects = () => JSON.stringify(scenes.map(s => s.subject ?? null))
    const known = bare && emptyGlass && changes && sameMarks(strokes, next)
      ? { changes, clock: clock(), subjects: subjects() } : undefined
    bare = emptyGlass
    strokes = next
    plan(edit)
    if (known && known.subjects === subjects()) changes = retimeScan(known.changes, known.clock, clock())
  }
  // Open the film of an earlier visit. If a long film has no fitting
  // rehearsal, it opens first and measured is called once it has one.
  function reopen(next: Stroke[], emptyGlass: boolean, kept: Rehearsal[], measured: () => void) {
    reset(next, 'replace', emptyGlass)
    const key = kept.length && rehearsalKey()
    const known = kept.find(r => r.key === key)
    if (known) changes = readScan(known.changes, film.duration)
    // A short one is measured in a moment, so its first frame can be final.
    if (!changes && film.duration > 60) reopened = measured
  }
  function configure(next: FilmSettings) {
    const old = settings
    settings = { ...next }
    if (
      next.pour !== old.pour ||
      (bare && (next.material !== old.material || !!next.view !== !!old.view)) ||
      next.machine !== old.machine ||
      next.scout !== old.scout ||
      usesPivot(next) !== usesPivot(old) ||
      next.overheadArm !== old.overheadArm ||
      next.head !== old.head ||
      next.feed !== old.feed ||
      next.vibration !== old.vibration ||
      next.elbow !== old.elbow ||
      next.clearance !== old.clearance ||
      next.cue !== old.cue ||
      (next.glow?.source ?? 'off') !== (old.glow?.source ?? 'off')
    )
      plan()
    else if (next.orientation !== old.orientation || next.axis !== old.axis || next.tracking !== old.tracking ||
      next.move !== old.move || next.storySpeed !== old.storySpeed || next.story !== old.story) {
      if (next.story?.subject !== old.story?.subject) forget()
      if (next.story !== old.story && lighting) lighting = lightPlan(film.glow)
      rhythm = undefined
      take = undefined
    }
  }
  function cameraAt(progress: number, seconds: number, preview: Preview) {
    if (!settings.view) return
    const landscape = settings.orientation === 'landscape'
    if (preview.drawing) {
      const along = settings.axis === 'along'
      // Look straight down with the drawing upright, the tray filling the frame.
      const distance = landscape ? (along ? 165 : 126) : along ? 126 : 164
      return { ...viewsFor(settings.orientation, settings.axis).crane, tilt: 90, distance, y: 0, x: 0 }
    }
    if (preview.fixed) return preview.fixed
    // Inspection overrides the camera only. Rebuild the underlying story
    // after a machine edit so the playhead retains its timed holds.
    const move = settings.move ?? 'still'
    if (!take && settings.tracking && (motion.samples.length || film.lead)) {
      take = framing(
        arm,
        film,
        settings.tracking,
        settings.elbow ?? defaults.elbow,
        move,
        settings.tracking === 'story' ? seconds / (settings.storySpeed ?? 1) : seconds,
        settings.machine ? (usesPivot(settings) ? 'pivot' : 'bridge') : 'sand',
        settings.story,
        settings.orientation,
        settings.axis,
      )
      if (settings.tracking === 'story' && take.shots?.some(s => s.adaptive)) {
        // Camera edits reuse the rehearsal. Export can reuse the complete performance.
        if (!preview.rhythm && !changes) measure()
        rhythm = preview.rhythm ?? (changes && storyRhythm(changes, arm, film, take.shots))
        if (rhythm && move === 'still') take = revealCamera(take, arm, film, rhythm, settings.orientation, settings.axis)
      }
    }
    if (film.toolPlan && (preview.inspect || settings.tracking === 'film')) {
      const rack = rackView(film, progress * seconds)
      if (rack) return rack
    }
    if (preview.inspect && pivot) return inspectView(pivot)
    if (take) return take(progress)
    return travel(settings.view, move, seconds * progress, progress)
  }
  // Match the 3D pane gain on the flat plate and drawing thumbnail.
  function drawPane(context: CanvasRenderingContext2D, bed: Bed) {
    const gain = settings.brightness ?? 1
    context.drawImage(bed.canvas, 0, 0)
    if (gain === 1) return
    context.save()
    context.globalAlpha = Math.abs(1 - gain)
    if (gain < 1) {
      context.fillStyle = '#000'
      context.fillRect(0, 0, width, height)
    } else {
      context.globalCompositeOperation = 'lighter'
      context.drawImage(bed.canvas, 0, 0)
    }
    context.restore()
  }
  function draw(
    progress: number,
    guide?: HTMLImageElement,
    opacity = 0,
    settling?: number,
    preview: Preview = {},
  ) {
    const bed = activeBed()
    const { duration, firstContact, lead } = film
    const time = progress * duration
    const range =
      time < lead ? getSupply().at(film.pourTime(time), usesPivot(settings) && settings.head === 'wheel') : undefined
    const contactTime = settling === undefined ? time - firstContact : (motion.samples.at(-1)?.t ?? 0) + settling
    // The knobs set the lamp. Before a dialled reveal the table is warm white.
    const markers = settings.tracking === 'story' && !preview.drawing && !preview.inspect
      ? settings.story?.markers : undefined
    const index = markers?.findLastIndex(m => m.start <= progress) ?? -1
    const marker = markers?.[index]
    const lampFor = (m: typeof marker) => {
      const target = m?.hue ? { hue: m.hue, tint: 60 } : settings.light ?? opening
      const colour = m?.hue ? backlight(target.hue, target.tint) : settings.backlight
      let out = colour && lampAt(film.dial, time - firstContact, target, colour)
      if (out && m?.brightness !== undefined) {
        const gain = m.brightness
        out = [out[0] * gain, out[1] * gain, out[2] * gain]
      }
      return { target, lamp: out }
    }
    const current = lampFor(marker)
    const target = current.target
    let lamp = current.lamp
    // Smoothly crossfade backlight colour and brightness alongside blended camera moves.
    const blend = marker && glide(marker)
    if (index > 0 && blend && lamp && !markers![index - 1].out) {
      const prev = markers![index - 1]
      const end = markers![index + 1]?.start ?? 1
      const span = Math.min(end - marker.start, (blend * (marker.speed ?? 1)) / Math.max(1e-6, duration))
      if (span > 0 && progress < marker.start + span && (prev.hue !== marker.hue || prev.brightness !== marker.brightness)) {
        const before = lampFor(prev).lamp
        if (before) lamp = blendLamp(before, lamp, (progress - marker.start) / span)
      }
    }
    const dial = lightAt(film.dial, time - firstContact, target)
    const local = lighting && settings.glow ? glowField(settings.glow, lighting, time) : evenLight
    bed.seek(contactTime, range, settings.material, lamp, local)
    c.save()
    // The flat plate is drawn in table pixels. The 3D set fills the canvas.
    const plate = plateWindow(settings.orientation === 'landscape')
    c.scale(canvas.width / plate.width, canvas.height / plate.height)
    c.translate(-plate.x, -plate.y)
    const seconds = duration
    const screenTime = time
    const armLayout = usesPivot(settings)
    const visible = settings.machine && !preview.drawing
    pivot = armLayout && visible ? arm.pose(time, preview.lift) : undefined
    if (pivot && bed.lifted) pivot.cup = 1 - Math.exp(-bed.lifted / 30000)
    view = cameraAt(progress, seconds, preview)
    const shot = take?.shots?.findLast(s => s.start <= progress)
    if (pivot && performance) {
      const natural = performance.at(time)
      const automatic = !marker?.pip || marker.pip === 'auto'
      const base = rhythm && shot?.adaptive && automatic && !preview.inspect && !preview.fixed && !preview.drawing
        ? rhythm.pose(natural, time, shot)
        : natural
      const end = markers?.[index + 1]?.start ?? 1
      pivot.scout = marker?.pip
        ? perform(base, marker.pip, time - marker.start * duration, (end - marker.start) * duration)
        : base
      if (preview.acting) pivot.scout = act(pivot.scout, preview.acting)
      // Let the visor meet a high lens without fighting a directed look
      // or flipping the neck as it turns away towards the rack.
      if (take?.continuous && view && !preview.inspect && !preview.fixed && !preview.drawing &&
        (!shot || followsStory(shot))) {
        const face = pivot.scout
        const facing = Math.cos(face.yaw - view.orbit * Math.PI / 180)
        const lift = 0.28 + 0.26 * ease(view.tilt, 30, 68)
        face.viewer = Math.max(face.viewer, lift * ease(facing, -0.85, 0.1))
      }
    }
    const inventory = bare && film.toolPlan
      ? film.toolPlan.tank.at(contactTime, (pivot ?? arm.spindle(time)).dose ?? 0)
      : undefined
    loading = pivot?.service ? inventory?.material : undefined
    const bowls = bare ? inventory ?? { levels: fullBowls(), angle: 0 } : undefined
    const scene = settings.view && space()
    if (settings.view && !scene && filmFrames) {
      c.restore()
      throw Error('WebGL could not render the 3D camera. Choose the flat camera or retry.')
    }
    if (scene && view) {
      // Everything that lies on the glass is drawn in its own pixels and
      // carried into the scene as the picture on the pane.
      glass ??= surface(width, height)
      glass.globalAlpha = 1
      glass.globalCompositeOperation = 'source-over'
      glass.drawImage(bed.canvas, 0, 0)
      glass.globalAlpha = 0.17
      glass.globalCompositeOperation = 'screen'
      glass.imageSmoothingQuality = 'high'
      glass.drawImage(bed.halo, 0, 0, width, height)
      glass.globalAlpha = 1
      glass.globalCompositeOperation = 'source-over'
      if (bed.pieces) drawClumps(glass, bed.pieces, settings.material, true)
      let airborne
      if (range) {
        falling ??= fallingSand()
        if (range.bouncing < range.last) airborne = falling.cast(glass, range, bed.field, settings.material)
      }
      if (guide) {
        const fit = Math.min(width / guide.naturalWidth, height / guide.naturalHeight)
        const w = guide.naturalWidth * fit,
          h = guide.naturalHeight * fit
        glass.globalAlpha = opacity
        glass.globalCompositeOperation = 'multiply'
        glass.drawImage(guide, (width - w) / 2, (height - h) / 2, w, h)
      }
      scene.render(c, {
        view,
        orientation: settings.orientation,
        armLayout,
        pivot,
        impact: visible && !preview.lift ? arm.impact(time) : undefined,
        trail:
          (pivot || (bare && visible)) && !preview.lift && time >= firstContact && motion.samples.length
            ? (age) => {
                const t = time - age
                if (t < firstContact || t > arm.lastContact + 2 * gateCloseTime) return
                const p = arm.spindle(t)
                if (t <= arm.lastContact || p.flow) return p
              }
            : undefined,
        // Inserts focus on the glass or faceplate. Wrist tracking would override that plane.
        trackFocus: !!(preview.inspect || (settings.tracking && !shot?.insert && shot?.name !== 'Mica' && !take?.glassFocus?.(progress))),
        time: screenTime,
        artifact: settings.artifact,
        scooped: lead ? bowlProgress(time) : 1,
        material: settings.material,
        bowls,
        supplyMaterial: inventory?.material ?? settings.material,
        setting: settings.setting,
        tray: settings.tray,
        backlight: lamp,
        brightness: settings.brightness,
        dial,
        glow: lighting && glowKnob(lighting.visits, time - firstContact),
        glowFrom: lighting && glowKnob(lighting.visits, (lighting.visits.findLast(v => v.start <= time - firstContact)?.start ?? 0) - 1e-6),
        glass: glass.canvas,
        pieces: bed.pieces,
        composition: bed.composition,
        halo: bed.halo,
        airborne,
        rig: visible && !armLayout ? drive(film.pose, time) : undefined,
        // The reservoir drains at the actual rate of release.
        held: range ? scooped(time) * (1 - getSupply().counts[range.last] / getSupply().counts.at(-1)!) : inventory?.held ?? 0,
      })
      c.restore()
      return
    }
    stage ??= createStage()
    // The overhead fallback can draw twice when the 3D camera is lost.
    // Start clean so the arm's thin highlights match a later seek.
    if (settings.overheadArm) c.clearRect(plate.x, plate.y, plate.width, plate.height)
    stage.draw(
      c,
      screenTime,
      settings.artifact,
      lead ? bowlProgress(time) : 1,
      settings.material,
      settings.setting,
      settings.tray,
      bowls,
    )
    if (filmFrames && typeof settings.artifact !== 'string' && !stage.canImport) {
      c.restore()
      throw Error('WebGL could not render the imported object. Select a built-in object or retry.')
    }
    c.save()
    c.translate(left, top)
    c.beginPath()
    c.rect(0, 0, width, height)
    c.clip()
    drawPane(c, bed)
    // Light from exposed glass blooms into neighbouring grains.
    c.save()
    c.globalAlpha = 0.17 * (settings.brightness ?? 1)
    c.globalCompositeOperation = 'screen'
    c.imageSmoothingQuality = 'high'
    c.drawImage(bed.halo, 0, 0, width, height)
    c.restore()
    if (bed.pieces) drawClumps(c, bed.pieces, settings.material, false)
    if (range) {
      falling ??= fallingSand()
      if (range.bouncing < range.last) falling.draw(c, range, bed.field, settings.material)
    }
    if (guide) {
      const scale = Math.min(width / guide.naturalWidth, height / guide.naturalHeight)
      const w = guide.naturalWidth * scale,
        h = guide.naturalHeight * scale
      c.globalAlpha = opacity
      c.globalCompositeOperation = 'multiply'
      c.drawImage(guide, (width - w) / 2, (height - h) / 2, w, h)
    }
    c.restore()
    if (pivot) flatArm(c, pivot)
    c.restore()
  }
  return {
    reset,
    reopen,
    // Lay the sand of a moment without freezing the page. The finished
    // picture of a long film is hundreds of thousands of solver steps.
    settle(progress: number, report?: (done: number) => void) {
      return activeBed().catchUp(progress * film.duration - film.firstContact, report)
    },
    // The sand of a reopened film is still being measured, so its length on
    // screen is not final.
    get measuring() { return !!giveUp },
    get exchanges() {
      return film.toolPlan?.exchanges ?? []
    },
    get loading() { return loading },
    get pivot() {
      return pivot
    },
    rehearsalFor(saved: Stroke[]): Rehearsal | undefined {
      if (saved === strokes && changes) return { key: rehearsalKey(), changes }
    },
    get rhythm() {
      return rhythm
    },
    get generated() {
      return take?.generated
    },
    get outlines() {
      return take?.outlines
    },
    get shots() {
      return take?.shots
    },
    get view() {
      return view
    },
    // Inspect a nearby downstroke, even from the parked pose or the pour.
    contactAt(progress: number) {
      const t = progress * film.duration - film.firstContact
      const closest = motion.samples.reduce(
        (a, b) => (!a || Math.abs(t - b.t) < Math.abs(t - a.t) ? b : a),
        motion.samples[0],
      )
      return closest ? (closest.t + film.firstContact) / film.duration : progress
    },
    draw,
    configure,
    dispose() {
      giveUp?.()
      stage?.dispose()
      // The stream removes its grains from the set before it goes.
      falling?.dispose()
      set?.dispose()
      if (glass) glass.canvas.width = 0
      standard.dispose()
      layers?.dispose()
    },
    // The camera of the 3D set while it is drawing the film.
    get camera() {
      return settings.view && !flatOnly ? set?.camera : undefined
    },
    copyDrawing(target: HTMLCanvasElement) {
      const c = target.getContext('2d')!
      const bed = activeBed()
      c.save()
      c.scale(target.width / width, target.height / height)
      c.imageSmoothingQuality = 'high'
      drawPane(c, bed)
      if (bed.pieces) drawClumps(c, bed.pieces, settings.material, false)
      c.restore()
    },
    get layered() {
      return bare
    },
    get backend() {
      return activeBed().backend
    },
    get canImport() {
      if (settings.view && !flatOnly) return !!set && !set.lost()
      return (stage ??= createStage()).canImport
    },
    get grainCount() {
      return activeBed().grainCount
    },
    get soundCamera() {
      if (take && settings.tracking === 'story' && settings.machine && usesPivot(settings))
        return { take, pose: arm.pose, orientation: settings.orientation }
    },
    get score() {
      const wheel = usesPivot(settings) && settings.head === 'wheel'
      const score = film.score(settings.material, (t) => getSupply().prelude(t, wheel))
      score.bare = bare
      score.metered = wheel
      if (settings.machine && (usesPivot(settings) || settings.view)) score.axes = axes
      if (arm.scout && motion.samples.length) {
        score.scoutFinish = arm.approval
        score.glances = performance?.looks ?? []
      }
      return score
    },
    get lead() {
      return film.lead
    },
    get scenes() {
      return scenes
    },
    get duration() {
      return film.duration
    },
  }
}

import { sliceBeats } from '../lightbox/acting.ts'
import { pours, toolFor } from '../lightbox/changer.ts'
import type { FilmScore, Material } from '../lightbox/film.ts'
import { height, width, type Stroke } from '../lightbox/sand.ts'
import { followsStory, type Cue, type Marker } from '../lightbox/story.ts'
import type { Answer, PhotoPalette, Region } from './contract.ts'
import type { Axis } from '../lightbox/camera.ts'

// The director works on the picture as it is filmed: upright from the near
// side for a drawing across the tray, upright from the right end for one
// along it. Positions are percentages from the top left of that picture.
// Along the tray, the picture's top is the tray's left end and its left
// edge is the near side.
export function toGlass(x: number, y: number, axis: Axis = 'across') {
  return axis === 'along' ? { x: y, y: 100 - x } : { x, y }
}
export function fromGlass(x: number, y: number, axis: Axis = 'across') {
  return axis === 'along' ? { x: 100 - y, y: x } : { x, y }
}
// The picture's width, in glass widths.
const across = (axis: Axis) => (axis === 'along' ? height / width : 1)

// Where the fitted photo lies in a picture laid on the given axis, as
// fractions of that picture. aspect is the trimmed photo's width / height.
function fit(aspect: number, axis: Axis) {
  const box = axis === 'along' ? height / width : width / height
  const w = Math.min(1, aspect / box),
    h = Math.min(1, box / aspect)
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h }
}

// Move a director's regions and marks from the picture it saw to the
// glass, through a change of axis if its plan asks for one. The photo is
// fitted afresh for the new axis, so positions follow the photo itself.
export function onGlass(answer: Answer, seen: Axis, axis: Axis, aspect: number): Answer {
  const from = fit(aspect, seen),
    to = fit(aspect, axis)
  const clamp = (v: number) => Math.max(0, Math.min(1, v))
  const point = (x: number, y: number) => {
    const u = seen === axis ? x / 100 : to.x + to.w * clamp((x / 100 - from.x) / from.w)
    const v = seen === axis ? y / 100 : to.y + to.h * clamp((y / 100 - from.y) / from.h)
    return toGlass(100 * u, 100 * v, axis)
  }
  // A radius is a share of the picture's width, then of the glass width.
  const radius = (r: number) => {
    const scaled = seen === axis ? r : (r * to.w) / from.w
    return Math.max(3, Math.min(50, scaled * across(axis)))
  }
  const marks = (answer.marks ?? []).map(mark => ({
    ...mark,
    points: mark.points.map(({ x, y }) => point(x, y)),
  }))
  const artist = answer.artist && {
    ...answer.artist,
    regions: answer.artist.regions.map(r => ({ ...r, ...point(r.x, r.y), radius: radius(r.radius) })),
  }
  return { ...answer, marks, artist }
}

export function emphasis(x: number, y: number, region: Region) {
  const distance = Math.hypot(x - (width * region.x) / 100, y - (height * region.y) / 100)
  return Math.max(0, 1 - distance / ((region.radius * width) / 100))
}

// The film has three phases: the opening before the first contact, the
// drawing between first and last contact, and the reveal after it.
// Shots are placed by a percentage within one phase.
export type Phase = 'opening' | 'drawing' | 'reveal'
export function phases(score: FilmScore) {
  const { duration, firstContact, samples } = score
  const first = Math.min(1, (firstContact + (samples[0]?.t ?? 0)) / duration)
  const last = Math.min(1, (firstContact + (samples.at(-1)?.t ?? 0)) / duration)
  return { opening: [0, first], drawing: [first, last], reveal: [last, 1] } as Record<Phase, [number, number]>
}
export function placeIn(score: FilmScore, phase: Phase | null | undefined, at: number) {
  const [start, end] = phases(score)[phase ?? 'drawing']
  return start + ((end - start) * at) / 100
}
function phaseOf(score: FilmScore, progress: number): [Phase, number] {
  const list = phases(score)
  const phase = progress < list.drawing[0] ? 'opening' : progress > list.drawing[1] ? 'reveal' : 'drawing'
  const [start, end] = list[phase]
  return [phase, Math.round(((progress - start) / Math.max(1e-6, end - start)) * 1000) / 10]
}

// Describe contacts in the same units the model uses for its inserts.
// Bound the context even for photographs with hundreds of thousands of samples.
export function describe(score: FilmScore, shots: Cue[] | undefined, position: number, axis: Axis = 'across') {
  const { samples, duration, firstContact } = score
  const first = samples[0]?.t ?? 0,
    last = samples.at(-1)?.t ?? first
  const percent = (time: number) =>
    Math.round(((time - firstContact - first) / Math.max(0.001, last - first)) * 1000) / 10
  const actions = []
  for (let i = 0; i < samples.length; i += Math.ceil(samples.length / 48)) {
    const p = samples[i]
    const at = fromGlass((100 * p.x) / width, (100 * p.y) / height, axis)
    actions.push([percent(p.t + firstContact), p.attachment, Math.round(at.x), Math.round(at.y)])
  }
  const span = phases(score)
  const seconds = (phase: Phase) => +((span[phase][1] - span[phase][0]) * duration).toFixed(2)
  return {
    durationSeconds: +duration.toFixed(2),
    phaseSeconds: { opening: seconds('opening'), drawing: seconds('drawing'), reveal: seconds('reveal') },
    playheadPercent: percent(position * duration),
    drawingSeconds: +(last - first).toFixed(2),
    actionColumns: ['drawing percent', 'tool', 'x percent', 'y percent'],
    actions,
    cutColumns: ['phase', 'percent of phase', 'angle', 'tool', 'zoom', 'move', 'speed', 'hue', 'brightness', 'volume', 'orbit', 'stop', 'blend', 'pip', 'acting'],
    cuts: shots
      ?.filter((_, i) => i % Math.ceil(shots.length / 60) === 0)
      .map((s) => [...phaseOf(score, s.start), s.name, s.tool, s.zoom, s.move, s.speed, s.hue, s.brightness, s.volume, s.orbit, s.stop, s.blend, s.pip ?? 'auto', s.acting]),
  }
}

// Automatic generation can direct Mica on the existing edit. Only an
// explicitly applied Studio proposal or a saved plan can replace its angles.
export function performanceNotes<T extends Answer['shots'][number]>(shots: T[]): T[] {
  return shots.filter(s => s.pip || s.acting?.length).map(s => ({ ...s, angle: 'Keep' }))
}

export function automaticStory(answer: Answer, cameraAvailable: boolean): Answer {
  const changes = answer.changes.filter(({ control }) =>
    control !== 'camera' && control !== 'move' && !control.startsWith('view-'))
  if (cameraAvailable) changes.push({ control: 'camera', value: 'story' })
  return { ...answer, changes, shots: performanceNotes(answer.shots) }
}

// Mica is the series' recurring character. A directed film keeps the
// pivot arm and his visor on, whatever the plan or the saved setting.
const pipSettings = [['machine', 'true'], ['scout', 'true'], ['mechanism', 'pivot']] as const
export function keepPip(changes: Answer['changes'], current: Record<string, { value: string }>) {
  const kept = changes.filter(c => !pipSettings.some(([control]) => control === c.control))
  for (const [control, value] of pipSettings)
    if (current[control]?.value !== value) kept.push({ control, value })
  return kept
}

// A new table light for a photo film is dialled in on camera before the
// drawing, unless the director chose when it changes.
export function dialFirst(changes: Answer['changes'], current: Record<string, { value: string }>): Answer['changes'] {
  const relit = changes.some(c => (c.control === 'light-hue' || c.control === 'light-tint') &&
    Number(c.value) !== Number(current[c.control]?.value))
  if (!relit || current['light-cue']?.value !== 'none' || changes.some(c => c.control === 'light-cue')) return changes
  return [...changes, { control: 'light-cue', value: 'opening' }]
}

// Apply the user's palette to new proposals before showing or saving them.
// Replaying an older plan still uses the sands recorded in that plan.
// The director may choose the one sand unless the user picked it in Look.
export function respectPalette(answer: Answer, palette: PhotoPalette, keepSand = false): Answer {
  const { artist } = answer
  if (!artist) return answer
  function allowed(kind?: Material | null) {
    if (palette === 'full') return kind
    if (palette === 'natural' && kind === 'river') return kind
    if ((palette === 'duo' || palette === 'natural') && (kind === 'quartz' || kind === 'basalt')) return kind
    return null
  }
  return {
    ...answer,
    // Fixed palettes bring their own sands.
    changes: (palette === 'mono' || palette === 'auto') && !keepSand ? answer.changes ?? []
      : (answer.changes ?? []).filter(c => c.control !== 'material'),
    artist: {
      ...artist,
      palette,
      // The planner checks proposed accents against the fitted photo.
      regions: palette === 'auto' ? artist.regions : artist.regions.map(r => ({ ...r, material: allowed(r.material) })),
    },
    marks: (answer.marks ?? []).map(mark => ({ ...mark, material: allowed(mark.material) })),
  }
}

const colours = { amber: 35, blue: 195, violet: 285, rose: 350 }

// Place the director's inserts exactly where it asks, in any phase.
// Preserve the original edit outside each insert, including its settings
// when the shot resumes.
// Map each scene's local cues onto the measured machine timeline, including
// tool changes and the time it takes to park before each hold.
export function filmShots(score: FilmScore, scenes: { from: number; until: number }[], plans: Answer['shots'][]) {
  const opening = phases(score).opening[1]
  return plans.flatMap((plan, index) => {
    const scene = scenes[index]
    if (!scene) return []
    const start = index ? scenes[index - 1].until : opening
    return plan.map(edit => {
      const [a, b] = edit.phase === 'reveal' ? [scene.from, scene.until]
        : edit.phase === 'opening' ? [index ? start : 0, start] : [start, scene.from]
      return { ...edit, filmTime: a + (b - a) * edit.at / 100 }
    })
  })
}

type Insert = Answer['shots'][number] & { filmTime?: number }
export function directShots(score: FilmScore, shots: Cue[], edits: Insert[]): Marker[] | undefined {
  const { duration, samples } = score
  if (!samples.length || !edits.length) return
  const at = (edit: Insert) => edit.filmTime ?? placeIn(score, edit.phase, edit.at)
  // Keep targets a whole existing shot. No new cut, speed change or
  // camera movement is needed for a performance note.
  const reactions = new Map<Cue, Answer['shots'][number]>()
  for (const edit of edits) {
    if (edit.angle !== 'Keep' || (!edit.pip && !edit.acting)) continue
    const time = at(edit)
    const drawing = edit.filmTime === undefined && (!edit.phase || edit.phase === 'drawing')
    const target = drawing && edit.at === 0 ? shots[0] : drawing && edit.at === 100 ? shots.at(-1)
      : shots.find(s => time >= s.start && time < s.end) ?? shots.at(-1)
    if (target) reactions.set(target, edit)
  }
  const camera = edits.flatMap(edit => edit.angle === 'Keep' ? [] : [{ ...edit, angle: edit.angle, time: at(edit) }])
  const list: Marker[] = []
  let changed = false
  for (const cue of shots) {
    const original: Marker & { end?: number } = { ...cue }
    delete original.end
    const note = reactions.get(cue)
    if (note) {
      if (note.pip) original.pip = note.pip
      if (note.acting) original.acting = note.acting
      changed = true
    }
    const piece = (start: number, end: number, exitBlend = 0) => {
      const marker: Marker = { ...original, start }
      // Resume on the moving Story camera. A blend would pin it to a fixed view.
      if (start !== cue.start) Object.assign(marker, followsStory(original) ? { rejoin: exitBlend } : { blend: exitBlend })
      const span = cue.end - cue.start
      if (original.acting)
        marker.acting = sliceBeats(original.acting, (start - cue.start) / span, (end - cue.start) / span)
      return marker
    }
    const inserts = camera
      .filter(edit => (shots.find(s => edit.time < s.end) ?? shots.at(-1)) === cue)
      .sort((a, b) => a.time - b.time)
    let cursor = cue.start
    let lastBlend = 0
    // Never leave a sliver of the old shot beside an insert.
    const gap = 0.8 / duration
    for (const edit of inserts) {
      const length = edit.seconds / duration
      let start = Math.max(cursor, Math.min(edit.time, cue.end - length))
      if (cue.end - start < gap) continue
      if (start - cursor < gap) start = cursor
      if (start > cursor) list.push(piece(cursor, start, lastBlend))
      cursor = Math.min(cue.end, start + length)
      if (cue.end - cursor < gap) cursor = cue.end
      const blend = Number(edit.blend ?? 0)
      list.push({
        ...piece(start, cursor),
        name: edit.angle,
        insert: undefined,
        pip: edit.pip ?? original.pip,
        ...(edit.acting && { acting: edit.acting }),
        zoom: edit.zoom / 100,
        move: edit.motion,
        hue: edit.light === 'keep' ? original.hue : colours[edit.light],
        speed: { slow: 0.5, fast: 2, natural: 1, '0.75': 0.75, '1.5': 1.5 }[edit.speed],
        blend,
        ...(edit.brightness != null && { brightness: edit.brightness / 100 }),
        ...(edit.volume != null && { volume: edit.volume / 100 }),
        ...(edit.orbit != null && { orbit: edit.orbit }),
        ...(edit.stop != null && { stop: edit.stop === 'auto' ? undefined : Number(edit.stop) }),
      })
      // Glide smoothly back out when an insert glided smoothly in.
      lastBlend = blend > 0 ? Math.min(0.8, blend) : 0
      changed = true
    }
    if (cursor < cue.end) list.push(piece(cursor, cue.end, lastBlend))
  }
  return changed ? list : undefined
}

// Translate a small set of explicit accents into ordinary, editable
// strokes. The same nozzle thresholds apply to the hand and the AI.
export function drawMarks(marks: Answer['marks'] = [], bare: boolean): Stroke[] {
  let length = 0
  return marks.map(({ tool, width: size, pressure, points, material }) => {
    const action = pours(tool) ? 'pour' : tool === 'suction' ? 'lift' : undefined
    if (action && !bare) throw Error('Pour and suction require a layered drawing on bare glass.')
    const stroke: Stroke = {
      action,
      ...(action === 'pour' && material && { material }),
      clump: tool === 'gravel',
      tool: tool === 'brush' ? 'blend' : tool === 'blade' ? 'palm' : 'finger',
      tip: tool === 'ball' || tool === 'rake' ? tool : 'stylus',
      radius: size / 2,
      pressure: pressure / 100,
      points: points.map(({ x, y }) => [(width - 1) * x / 100, (height - 1) * y / 100]),
    }
    if (toolFor(stroke) !== tool) throw Error('Nozzle and stroke width disagree. Ask Studio to revise the edit.')
    for (let i = 1; i < stroke.points.length; i++) {
      const [x, y] = stroke.points[i], [u, v] = stroke.points[i - 1]
      length += Math.hypot(x - u, y - v)
    }
    if (length > 12000) throw Error('Too many long marks. Ask Studio for fewer strokes.')
    return stroke
  })
}

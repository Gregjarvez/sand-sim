import { sliceBeats } from '../lightbox/acting.ts'
import { pours, toolFor } from '../lightbox/changer.ts'
import type { FilmScore, Material } from '../lightbox/film.ts'
import { height, width, type Stroke } from '../lightbox/sand.ts'
import type { Cue, Marker } from '../lightbox/story.ts'
import type { Answer, PhotoPalette, Region } from './contract.ts'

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
export function describe(score: FilmScore, shots: Cue[] | undefined, position: number) {
  const { samples, duration, firstContact } = score
  const first = samples[0]?.t ?? 0,
    last = samples.at(-1)?.t ?? first
  const percent = (time: number) =>
    Math.round(((time - firstContact - first) / Math.max(0.001, last - first)) * 1000) / 10
  const actions = []
  for (let i = 0; i < samples.length; i += Math.ceil(samples.length / 48)) {
    const p = samples[i]
    actions.push([
      percent(p.t + firstContact),
      p.attachment,
      Math.round((100 * p.x) / width),
      Math.round((100 * p.y) / height),
    ])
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
export function directShots(score: FilmScore, shots: Cue[], edits: Answer['shots']): Marker[] | undefined {
  const { duration, samples } = score
  if (!samples.length || !edits.length) return
  const at = (edit: Answer['shots'][number]) => placeIn(score, edit.phase, edit.at)
  // Keep targets a whole existing shot. No new cut, speed change or
  // camera movement is needed for a performance note.
  const reactions = new Map<Cue, Answer['shots'][number]>()
  for (const edit of edits) {
    if (edit.angle !== 'Keep' || (!edit.pip && !edit.acting)) continue
    const time = at(edit)
    const drawing = !edit.phase || edit.phase === 'drawing'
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
    const piece = (start: number, end: number) => {
      const marker = start === cue.start ? { ...original } : { ...original, start, blend: 0 }
      const span = cue.end - cue.start
      if (original.acting)
        marker.acting = sliceBeats(original.acting, (start - cue.start) / span, (end - cue.start) / span)
      return marker
    }
    const inserts = camera
      .filter(edit => (shots.find(s => edit.time < s.end) ?? shots.at(-1)) === cue)
      .sort((a, b) => a.time - b.time)
    let cursor = cue.start
    // Never leave a sliver of the old shot beside an insert.
    const gap = 0.8 / duration
    for (const edit of inserts) {
      const length = edit.seconds / duration
      let start = Math.max(cursor, Math.min(edit.time, cue.end - length))
      if (cue.end - start < gap) continue
      if (start - cursor < gap) start = cursor
      if (start > cursor) list.push(piece(cursor, start))
      cursor = Math.min(cue.end, start + length)
      if (cue.end - cursor < gap) cursor = cue.end
      list.push({
        ...piece(start, cursor),
        name: edit.angle,
        pip: edit.pip ?? original.pip,
        ...(edit.acting && { acting: edit.acting }),
        zoom: edit.zoom / 100,
        move: edit.motion,
        hue: edit.light === 'keep' ? original.hue : colours[edit.light],
        speed: { slow: 0.5, fast: 2, natural: 1, '0.75': 0.75, '1.5': 1.5 }[edit.speed],
        blend: Number(edit.blend ?? 0),
        ...(edit.brightness != null && { brightness: edit.brightness / 100 }),
        ...(edit.volume != null && { volume: edit.volume / 100 }),
        ...(edit.orbit != null && { orbit: edit.orbit }),
        ...(edit.stop != null && { stop: edit.stop === 'auto' ? undefined : Number(edit.stop) }),
      })
      changed = true
    }
    if (cursor < cue.end) list.push(piece(cursor, cue.end))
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

import type { Film } from './review.ts'

export type SceneTarget = { title: string; time: number; revealStart?: number; required: string; unwanted: string; outline?: string }
export type FrameQuestion =
  | { kind: 'scene'; required: string; unwanted: string }
  | { kind: 'blind'; subjects: string[] }
export type FrameAnswer =
  | { kind: 'scene'; subject: number; spoiler?: number }
  | { kind: 'blind'; choice: number; probabilities: number[] }

// A placeholder scene number gives no visual information.
export function sceneDescription(text: string) {
  const description = text.trim().slice(0, 1200)
  return !description || /^(?:scene|frame|image|img|dsc)[ _-]*[0-9]+$|^untitled$/i.test(description)
    ? 'A clearly recognisable subject in sand' : description
}

// Stable alternatives across every frame. The server assigns opaque option IDs
// and receives neither the expected answer nor the shot / scene order.
export const commonSubjects = ['Robot portrait', 'Tool or loose grains', 'Other or unclear']
export function subjectsFor(text: string) {
  const unique = new Map<string, string>()
  for (const raw of text.split('\n')) {
    const name = raw.trim(), key = name.toLowerCase()
    if (name && !unique.has(key) && !commonSubjects.some(s => s.toLowerCase() === key)) unique.set(key, name)
  }
  return [...unique.values()].sort()
}

export function scenePass(answer: Extract<FrameAnswer, { kind: 'scene' }>, percent: number) {
  return answer.subject >= percent / 100 && (answer.spoiler ?? 0) <= (100 - percent) / 100
}

// Use the screen clock for both the displayed time and the captured crop.
// Preserve portraits and tool shots even on long, multi-scene boards.
export function blindTimes(film: Film, scenes: SceneTarget[]) {
  const times: number[] = []
  function add(time: number) {
    if (time >= 0 && time <= film.runtime && times.length < 12 && times.every(t => Math.abs(t - time) >= 0.25))
      times.push(time)
  }
  const mid = (span: { from: number; to: number }) => (span.from + span.to) / 2
  const reveals = scenes.map(s => s.time)
  const outlines = (film.outlines ?? []).map(mid)
  // A manual camera may have no silhouette cue. Sample the approach to
  // its reveal as well as the final picture, using the same bounded budget.
  for (const [i, scene] of scenes.entries()) {
    const start = scenes[i - 1]?.time ?? film.firstSand
    const end = scene.revealStart ?? scene.time
    if (end - start > 1 && !outlines.some(t => t > start && t < end))
      outlines.push(start + (end - start) * 0.75)
  }
  outlines.sort((a, b) => a - b)
  const faces = film.shots.filter(s => s.name === 'Mica').map(mid)
  const tools = film.shots.filter(s => s.name === 'Detail' || s.name === 'Tool').map(mid)
  for (const group of [reveals, outlines, faces, tools]) {
    if (group.length) {
      add(group[0])
      add(group[group.length - 1])
    }
  }
  for (const group of [reveals, outlines, faces, tools, film.shots.map(mid)]) {
    const candidates = group.filter(t => !times.includes(t))
    const count = Math.min(12 - times.length, candidates.length)
    for (let i = 0; i < count; i++) add(candidates[Math.floor((i + 0.5) * candidates.length / count)])
  }
  return times.sort((a, b) => a - b)
}

// Only compare against authored subjects locally. An arbitrary scrubbed frame
// might have more than one valid reading. A silhouette may still be incomplete.
export const drawingLabel = (scene: SceneTarget) => scene.required.split(/[.\n]/)[0].slice(0, 160).trim()

export function expectedSubject(film: Film, scenes: SceneTarget[], time: number) {
  const scene = scenes.find(s => s.time === time)
  if (scene) return drawingLabel(scene)
  if (film.outlines?.some(s => time >= s.from && time < s.to))
    return scenes.find(s => s.time >= time)?.outline
  const shot = film.shots.find(s => time >= s.from && time < s.to)
  if (shot?.name === 'Mica') return commonSubjects[0]
  if (shot?.name === 'Detail' || shot?.name === 'Tool') return commonSubjects[1]
}

// A sampled read establishes evidence at one instant, never the exact
// moment a viewer recognises an image. Ignore guesses on a previous scene.
export function revealReadings(scenes: SceneTarget[], labels: string[],
  reads: { time: number; answer: FrameAnswer }[]) {
  return scenes.flatMap((scene, index) => {
    const subject = drawingLabel(scene)
    const choice = labels.indexOf(subject)
    if (!subject || choice < commonSubjects.length) return []
    const start = scenes[index - 1]?.time ?? -1
    const samples = reads.filter(r => r.answer.kind === 'blind' && r.time > start && r.time <= scene.time)
    const final = samples.find(r => r.time === scene.time)
    if (final?.answer.kind !== 'blind') return []
    const first = samples.find(r => r.answer.kind === 'blind' && r.answer.choice === choice)
    const matched = final.answer.choice === choice
    const lead = matched && first ? Math.max(0, (scene.revealStart ?? scene.time) - first.time) : 0
    return [{ title: scene.title, time: lead > 0 && first ? first.time : scene.time, lead, matched }]
  })
}

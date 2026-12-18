import { hasChapters } from '../story/actionCut.ts'
import { turn, type Axis, type View } from './camera.ts'
import type { Orientation } from './delivery.ts'
import type { Take } from './framing.ts'
import { ease, mix, type Clock, type PivotPath } from '../robot/pivot.ts'
import type { Rhythm } from '../story/rhythm.ts'
import { followsStory, type Cue } from '../story/story.ts'
import { storyTime } from '../story/storyTime.ts'
import { workView } from './workCamera.ts'

function widen(start: View, end: View, u: number) {
  const view = { ...start }
  for (const k of Object.keys(view) as (keyof View)[]) view[k] = mix(start[k], end[k], u)
  // Take the short way round, including on a tray filmed from the end.
  const angle = (end.orbit - start.orbit) * Math.PI / 180
  view.orbit = start.orbit + u * Math.atan2(Math.sin(angle), Math.cos(angle)) * 180 / Math.PI
  return view
}

// Change the lens only. Poses, sound cues, chapter holds and the editable
// markers all remain on the original source clock.
export function revealCamera(take: Take, arm: PivotPath, clock: Clock, rhythm: Rhythm,
  orientation: Orientation = 'portrait', axis: Axis = 'across'): Take {
  if (!take.shots || !take.generated || !rhythm.reveals.length) return take
  const { shots, generated } = take
  const { duration } = clock
  const timing = storyTime(shots, duration, arm.scout, rhythm.pace)!
  const { screenAt, sourceAt } = timing
  const linked = hasChapters(shots)
  // A short film without close-ups of its own stays close between them.
  // A cut that covers the work keeps its views of the whole drawing.
  const covered = shots.some(s => s.name === 'Detail' && s.insert)
  const short = !linked && !covered && timing.seconds < 55
  const final = shots.at(-1)!
  // Preserve explicit angles, marker moves, reframing and performance holds.
  // A change to a fader or lamp alone leaves the automatic camera intact.
  function directed(s: Cue) {
    const i = generated.findIndex(m => m.start === s.start)
    const base = generated[i]
    return !base || base.name !== s.name || base.insert !== s.insert || base.continuous !== s.continuous ||
      (generated[i + 1]?.start ?? 1) !== s.end || s.zoom !== undefined || s.orbit !== undefined ||
      s.stop !== undefined || s.move !== undefined || s.blend !== undefined || s.rejoin !== undefined ||
      !!s.acting?.length
  }
  if (final.name !== 'Reveal' || !followsStory(final) || directed(final)) return take
  const wide = take(1)
  // In a linked film, find room to widen between work shots so the
  // whole-tray view cannot cover up a selected nozzle or cleanup pass.
  const protectedShots = new Set(shots.filter(s => directed(s) || s.name === 'Mica' ||
    (linked && s.name === 'Detail' && s.insert) || s.insert === 'Tool lock' ||
    s.name === 'Reveal' || !s.adaptive))
  const at = (p: number) => shots.findLast(s => s.start <= p)!
  const widening = 1.05, reading = 0.9
  function closePass(s: Cue, first: number) {
    return short && s.name === 'Artwork' && screenAt(s.end) - screenAt(Math.max(s.start, first)) >= 0.6
  }
  const close = new Map<Cue, View[]>()
  function tight(p: number, s: Cue) {
    let frames = close.get(s)
    if (!frames) {
      // Keep a still composition between close passes during a short lift.
      const prior = shots[shots.indexOf(s) - 1]
      if (prior?.name === 'Detail' && !protectedShots.has(prior) && (s.end - s.start) * duration < 4)
        frames = [take(prior.start)]
      else {
        const count = Math.max(1, Math.ceil((s.end - s.start) * duration / 2.1))
        const time = (i: number) => mix(s.start, s.end, i / count) * duration
        const kind = s.tool === 'diffuser' ? 'Deposit' : s.tool === 'suction' ? 'Cleanup' : 'Carve'
        frames = Array.from({ length: count }, (_, i) =>
          workView(arm, kind, time(i), time(i + 1), orientation, turn(axis))((time(i) + time(i + 1)) / 2))
      }
      close.set(s, frames)
    }
    return frames[Math.min(frames.length - 1, Math.floor(frames.length * (p - s.start) / (s.end - s.start)))]
  }
  const plans = rhythm.reveals.flatMap(({ first, until, outline, detail }) => {
    const hold = shots.find(s => s.name === 'Reveal' && s.end > first)
    const limit = Math.min(hold?.start ?? 1, until)
    // Reserve a full widening move and a readable pause before a portrait.
    function space(p: number, seconds: number) {
      let t = screenAt(p)
      for (const s of protectedShots) {
        if (s.start >= limit || screenAt(s.start) >= t + seconds) break
        if (screenAt(s.end) > t) t = screenAt(s.end)
      }
      return t
    }
    const open = space(outline, 2.1)
    if (open + widening + reading > screenAt(limit)) return []
    const cut = detail === undefined ? undefined : Math.min(space(detail, 1.6), screenAt(limit))
    // Return to the final real insert only if it can stand on its own.
    const insert = cut === undefined ? undefined : shots.flatMap(s => {
      if (s.name !== 'Detail' || !s.insert || protectedShots.has(s)) return []
      const from = Math.max(open + widening + reading, screenAt(s.start)), to = Math.min(cut, screenAt(s.end))
      return to - from >= 1.2 ? [{ from, to }] : []
    }).at(-1)
    const p = sourceAt(open)
    const start = closePass(at(p), first) ? tight(p, at(p)) : take(p)
    return [{ first, limit, finalHold: hold === final, open, start, insert,
      resume: Math.max(open + 3.2, (cut ?? open) + 1.6) }]
  })
  if (!plans.length) return take
  function lens(p: number) {
    const plan = plans.find(c => c.first <= p && (p < c.limit || c.finalHold))
    if (!plan) return
    const s = at(p)
    if (s === final) return wide
    if (protectedShots.has(s)) return
    const { open, start, insert, resume } = plan
    const t = screenAt(p)
    if (t < open) return closePass(s, plan.first) ? tight(p, s) : undefined
    if (insert && t >= insert.from && t < insert.to) return
    if (t < open + widening) return widen(start, wide, ease(t, open, open + widening))
    if (linked && screenAt(s.start) >= resume) return
    return wide
  }
  const outlines = plans.map(({ open }) => ({ from: open + widening, to: open + widening + reading }))
  return Object.assign((p: number) => lens(p) ?? take(p), take, { outlines, glassFocus: (p: number) => !!lens(p) })
}

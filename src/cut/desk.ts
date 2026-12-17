import { change, changes, cutOut, kindOf, mergeChosen, retime, shotsIn, split, thinOut, type Change, type Kind } from '../story/cut.ts'
import type { sceneTimes } from '../story/composition.ts'
import { cues, type Cue, type Marker } from '../story/story.ts'
import { storyTime, type StoryTime } from '../story/storyTime.ts'
import type { FilmScore } from '../tools/film.ts'
import type { FilmFrames } from './frames.ts'

type Scene = ReturnType<typeof sceneTimes>[number]
type Host = {
  generated: () => Marker[] | undefined
  edited: () => boolean
  scenes: () => Scene[]
  timing: () => StoryTime
  duration: () => number
  position: () => number
  playhead: () => number
  score: () => FilmScore
  commit: (markers: Marker[] | undefined, position: number) => void
  // Cut the film another way.
  vary: () => void
  seek: (seconds: number) => void
  hold: (scene: Scene, seconds: number) => void
  say: (text: string) => void
  frames: FilmFrames
}
// Source progress to seconds on screen, and back.
export type ScreenClock = Pick<NonNullable<StoryTime>, 'seconds' | 'screenAt' | 'sourceAt'>
// What a timeline has to show again: the cut or what is chosen in it, the
// shot under the playhead, only the playhead, or pictures that were missing.
export type DeskEvent = 'cut' | 'shot' | 'time' | 'pictures'
export type DeskScene = Scene & { n: number; start: number; shots: number[]; off: boolean }

// The cut being edited, the shots chosen in it and everything that can be
// done to them. The timeline, the shot controls and the storyboard's scene
// sheet all work through this, with one undo.
export function cutDesk(host: Host) {
  let shots: Cue[] = []
  let picked: number[] = []
  let last = -1
  const watchers = new Set<(event: DeskEvent) => void>()
  const tell = (event: DeskEvent) => { for (const watcher of watchers) watcher(event) }
  let drafted: { shots: Cue[]; clock: ScreenClock } | undefined
  let listed: { shots: Cue[]; generated?: Marker[]; list: Change[] } | undefined
  let staged: { shots: Cue[]; from: Scene[]; list: DeskScene[] } | undefined
  const gap = () => Math.min(0.1 / host.duration(), 0.01)
  const linear = (): ScreenClock => {
    const seconds = host.duration()
    return { seconds, screenAt: p => p * seconds, sourceAt: t => Math.min(1, t / seconds) }
  }
  function clockOf(markers: Marker[]): ScreenClock {
    const source = host.timing()?.source
    return storyTime(markers, host.duration(), source?.scout, source?.pace) ?? linear()
  }
  const active = () => {
    const i = shots.findIndex(s => host.position() < s.end || s.end === 1)
    return Math.max(0, i)
  }
  const chosen = () => picked.length > 1 ? picked : [active()]
  // Selected shots are found again by where they start.
  function commit(list: Marker[] | undefined, at = host.position(), keep: number[] = []) {
    picked = keep.length > 1 ? keep : []
    host.commit(list, at)
  }
  const keepStarts = (list: Marker[], starts: number[]) =>
    starts.flatMap(start => { const i = list.findIndex(m => m.start === start); return i < 0 ? [] : [i] })

  const api = {
    // The storyboard shows the cut now, so the views of the Lightbox rest.
    lent: false,
    get shots() { return drafted?.shots ?? shots },
    get clock() { return drafted?.clock ?? host.timing() ?? linear() },
    get frames() { return host.frames },
    get score() { return host.score() },
    get duration() { return host.duration() },
    get position() { return host.position() },
    get playhead() { return host.playhead() },
    get edited() { return host.edited() },
    get picked() { return picked },
    get gap() { return gap() },
    active, chosen,
    get generated() { return host.generated() },
    watch(watcher: (event: DeskEvent) => void) {
      watchers.add(watcher)
      return () => void watchers.delete(watcher)
    },
    tell,
    // The editor reports the cut here each time it draws the film.
    update(next: Cue[] | undefined) {
      const recut = next ? next !== shots : !!shots.length
      if (recut) {
        shots = next ?? []
        drafted = undefined
        if (picked.some(i => i >= shots.length)) picked = []
      }
      if (!shots.length && !recut) return
      const now = active(), moved = now !== last
      last = now
      tell(recut ? 'cut' : moved ? 'shot' : 'time')
    },
    get scenes(): DeskScene[] {
      const list = host.scenes()
      if (staged?.shots === shots && staged.from === list) return staged.list
      const result = list.map((scene, n) => {
        const start = n ? list[n - 1].until : 0
        const own = shotsIn(shots, start, n === list.length - 1 ? 2 : scene.until)
        return { ...scene, n, start, shots: own, off: !!own.length && own.every(i => shots[i].out) }
      })
      staged = { shots, from: list, list: result }
      return result
    },
    get changes(): Change[] {
      const generated = host.generated()
      if (!host.edited() || !generated) return []
      if (listed?.shots !== shots || listed.generated !== generated)
        listed = { shots, generated, list: changes(shots, generated, 0.04 / host.duration()) }
      return listed.list
    },
    // Shots on screen of one kind, or any longer than some seconds.
    find(kind: Kind | 'long') {
      const { screenAt } = api.clock
      return shots.flatMap((s, i) => !s.out && (kind === 'long'
        ? screenAt(s.end) - screenAt(s.start) > 20 : kindOf(s.name) === kind) ? [i] : [])
    },
    pick(list: number[]) {
      picked = list.length > 1 ? [...new Set(list)].sort((a, b) => a - b) : []
      if (list.length && !list.includes(active())) api.goto(list[0])
      else tell('cut')
    },
    goto(i: number) {
      const shot = shots[i]
      if (!shot) return
      const { screenAt } = api.clock
      const from = screenAt(shot.start)
      host.seek(from + Math.min(0.02, (screenAt(shot.end) - from) / 2))
    },
    // The shot before or after, passing over anything cut out.
    step(by: number) {
      let i = active() + by
      while (shots[i]?.out) i += by
      if (!shots[i]) return
      picked = []
      api.goto(i)
    },
    seek: host.seek,
    say: host.say,
    hold: host.hold,
    // Show an edit while it is being dragged, before it is made.
    draft(list?: Marker[]) {
      drafted = list && { shots: cues(list), clock: clockOf(list) }
      return drafted
    },
    commit,
    cut() {
      const list = split(shots, host.position(), gap())
      if (list) commit(list)
      else host.say('Too close to a cut')
    },
    merge() {
      const which = chosen()
      if (which.some(i => shots[i - 1]?.out && !shots[i].out && !which.includes(i - 1)))
        return host.say('Put back the passage before it first')
      const list = mergeChosen(shots, which)
      if (!list) return host.say('A film needs one shot')
      commit(list)
    },
    thin() {
      const starts = picked.filter((_, i) => i % 2 === 0).map(i => shots[i].start)
      const before = shots.length
      const list = thinOut(shots, picked.filter(i => !shots[i].out && !shots[i - 1]?.out))
      if (!list) return
      commit(list, host.position(), keepStarts(list, starts))
      host.say(before - list.length + ' merged into the shots before them')
    },
    out(which = chosen(), out = !which.every(i => shots[i].out)) {
      const list = cutOut(shots, which, out)
      if (!list) return host.say('A film needs one shot')
      commit(list, out ? host.position() : shots[which[0]].start + 1e-9)
    },
    set(patch: Partial<Marker>, which = chosen()) { commit(change(shots, which, patch), host.position(), picked) },
    retime(i: number, at: number) { return retime(shots, i, at, gap()) },
    undoChange(item: Change) { commit(item.undo()) },
    // Back to the automatic cut, or a new one when nothing was changed.
    reset() {
      if (host.edited()) commit(undefined)
      else host.vary()
    },
    resetShots() {
      let list: Marker[] = shots
      const generated = host.generated()
      if (!generated) return
      for (const i of chosen()) {
        const start = list[i].start
        const original = generated.findLast(m => m.start <= start)
        if (original) list = list.map((m, n) => n === i ? { ...original, start } : m)
      }
      commit(change(list, [], {}), host.position(), picked)
    },
  }
  return api
}
export type CutDesk = ReturnType<typeof cutDesk>

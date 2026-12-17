import { formatTime } from '../../camera/delivery.ts'
import type { Marker } from '../../story/story.ts'
import { storyTime, type StoryTime } from '../../story/storyTime.ts'
import { settlingTime } from '../../tools/sweeps.ts'
import { button, get, input, pressed, select, toggle, updateRange } from '../dom.ts'
import type { Editor, Playback } from '../editor.ts'
import { showSolver } from './solver.ts'

function playLabel(state: 'Play' | 'Pause' | 'Replay') {
  const control = button('replay')
  control.dataset.state = state.toLowerCase()
  control.querySelector('span')!.textContent = state
}

// The film clock: where the film stands, and every redraw of the picture.
export function filmPlayback(
  editor: Pick<Editor, 'art' | 'drawing' | 'choices' | 'settings' | 'camera' | 'shots' | 'table' | 'arm' | 'pen' | 'scenes' | 'sound' | 'guide' | 'exporter'>,
): Playback {
  const { art, drawing, choices } = editor
  const bar = input('position')
  let position = 1, playhead = 0
  // Animation frames of playback and of sand coming to rest.
  let frame = 0, settling = 0
  let timing: StoryTime
  let timedMarkers: Marker[] | undefined
  let timedDuration = 0
  let timedScout = false

  const duration = () => art.duration
  const isEmpty = () => !drawing.strokes.length && !art.lead
  const runtime = () => timing?.seconds ?? duration()
  const screenTime = (at: number) => timing?.screenAt(at) ?? at * duration()

  // Both generated and edited stories can include performance holds.
  function updateTiming() {
    const next = choices.tracking === 'story' && choices.view ? (drawing.story.markers ?? art.generated) : undefined
    const scout = input('machine').checked && input('scout').checked && select('mechanism').value === 'pivot'
    const pace = next && art.rhythm?.pace
    if (timedMarkers === next && timedDuration === duration() && timedScout === scout && timing?.source.pace === pace) return
    timedScout = scout
    timedMarkers = next
    timedDuration = duration()
    timing = storyTime(next, timedDuration, scout, pace)
    // Rebuilding an unchanged cut during inspection must not rewind Mica
    // to the start of a hold that shares this exact source position.
    if (!timing?.holds || playhead > timing.seconds || timing.sourceAt(playhead) !== position) playhead = screenTime(position)
  }

  function draw(at: number, editing = false, elapsed?: number, clock?: number) {
    const { arm, pen } = editor
    if (settling && elapsed === undefined) {
      cancelAnimationFrame(settling)
      settling = 0
    }
    if (drawing.story.markers) updateTiming()
    const prior = position
    position = Math.max(0, Math.min(1, at))
    // A passage cut out of the film is shown only while working on the sand.
    if (timing && !(editing && editor.guide.image) && !pen.inking && !arm.inspecting) position = timing.shown(position)
    if (clock !== undefined) playhead = Math.min(runtime(), Math.max(0, clock))
    else if (position !== prior || !timing?.holds) playhead = screenTime(position)
    art.draw(position, editing ? editor.guide.image : undefined, input('opacity').valueAsNumber / 100, elapsed, {
      acting: timing?.actingAt(playhead),
      inspect: arm.inspecting,
      lift: arm.lift,
      drawing: pen.inking,
      fixed: pen.fixed,
    })
    // Rendering creates the automatic cut, including the new supply trips.
    updateTiming()
    if (drawing.bare) showSolver(art)
    if (editor.camera.fallBack() || editor.table.fallBack()) {
      draw(position, editing, elapsed)
      return
    }
    arm.readOut()
    editor.shots.show()
    editor.scenes.show()
    const empty = isEmpty()
    bar.value = String(empty ? 0 : timing?.retimed ? playhead / runtime() : position)
    updateRange(bar)
    get('clock').textContent = empty ? '0.0s / 0.0s' : formatTime(playhead) + ' / ' + formatTime(runtime())
    get('runtime').textContent = art.measuring ? 'Timing the film…' : 'MP4 · ' + formatTime(runtime()) + (timing ? ' · Story timing' : ' at natural speed')
    if (editor.exporter.open) editor.exporter.summarize()
  }

  // The film ends early when its last shot is cut out.
  const finished = () => position >= (timing?.finish ?? 1)
  function stop() {
    editor.sound.stop()
    cancelAnimationFrame(frame)
    frame = 0
    playLabel(finished() && !isEmpty() ? 'Replay' : 'Play')
  }

  function play() {
    const { sound, pen } = editor
    if (frame) {
      stop()
      return
    }
    if (pen.inking) pen.leave()
    editor.arm.resetLift()
    if (finished()) draw(0)
    sound.sync(playhead)
    function tick(now: number) {
      const clock = sound.time(now)
      if (clock >= runtime() && pressed('loop') && drawing.strokes.length) {
        draw(0, false, undefined, 0)
        sound.sync(0)
      } else draw(timing?.sourceAt(Math.max(0, clock)) ?? Math.max(0, clock / duration()), false, undefined, clock)
      if (finished()) stop()
      else frame = requestAnimationFrame(tick)
    }
    playLabel('Pause')
    frame = requestAnimationFrame(tick)
  }

  function seek(at: number, clock = screenTime(at)) {
    if (editor.pen.inking) editor.pen.leave()
    editor.arm.resetLift()
    editor.sound.stop()
    draw(at, false, undefined, clock)
    stop()
  }
  function seekScreen(seconds: number) {
    const clock = Math.max(0, Math.min(runtime(), seconds))
    seek(timing?.sourceAt(clock) ?? clock / duration(), clock)
  }

  button('replay').onclick = play
  button('rewind').onclick = () => seek(0)
  button('cut').onclick = () => seek(drawing.strokes.length ? art.lead / art.duration : 1)
  button('loop').onclick = () => {
    toggle('loop', !pressed('loop'))
    editor.settings.save()
  }
  select('speed').onchange = () => {
    if (frame) editor.sound.sync(playhead)
  }
  bar.oninput = () => {
    const p = bar.valueAsNumber
    if (timing?.retimed) seekScreen(p * runtime())
    else seek(p)
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && frame) stop()
  })

  return {
    get position() { return position },
    get playhead() { return playhead },
    get playing() { return !!frame },
    get timing() { return timing },
    runtime,
    screenTime,
    draw,
    place(at) { position = at },
    play,
    stop,
    seek: (at) => seek(at),
    seekScreen,
    settle() {
      const lift = performance.now()
      function step(now: number) {
        const elapsed = Math.max(0, (now - lift) / 1000)
        draw(1, true, elapsed)
        settling = elapsed < settlingTime ? requestAnimationFrame(step) : 0
      }
      settling = requestAnimationFrame(step)
    },
    refresh() {
      const empty = isEmpty()
      for (const id of ['rewind', 'replay', 'listen']) button(id).disabled = empty
      button('export').disabled = empty || art.measuring
      bar.disabled = empty
      button('loop').disabled = !drawing.strokes.length
      button('cut').hidden = !art.lead
      button('cut').style.left = (100 * art.lead) / art.duration + '%'
    },
  }
}

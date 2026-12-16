import { schedule } from '../src/lightbox/changer.ts'
import { artist } from '../src/lightbox/artist.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { pivotPath } from '../src/lightbox/pivot.ts'
import { armAxes } from '../src/lightbox/servo.ts'
import { storyTime } from '../src/lightbox/storyTime.ts'
import { channels, defaultMix, exportMix, filmTracks, lightboxAudio, liveScore, portableScore } from '../src/lightbox/foley.ts'
import { sandLevel } from '../src/audio/track.ts'
import { fallTime, gestures } from '../src/lightbox/gesture.ts'
import { supplyForFilm } from '../src/lightbox/deposition.ts'
import { timeline } from '../src/lightbox/prelude.ts'

// Exercise the same PCM renderers as the browser without a device, a clock or a codec.
const rate = 48_000
globalThis.AudioBuffer = class {
  constructor({ sampleRate, numberOfChannels, length }) {
    assert.equal(sampleRate, rate)
    assert.ok(numberOfChannels === 1 || numberOfChannels === 2)
    this.numberOfChannels = numberOfChannels
    this.length = length
    this.channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length))
  }
  getChannelData(channel) {
    assert.ok(this.channels[channel])
    return this.channels[channel]
  }
  get pcm() {
    const [left, right] = this.channels
    return right ? left.map((n, i) => (n + right[i]) / 2) : left
  }
}

function range(track, start, end) {
  return track.subarray(Math.round(start * rate), Math.round(end * rate))
}
function rms(track) {
  return Math.sqrt(track.reduce((sum, s) => sum + s * s, 0) / track.length)
}
// The RMS of the first difference, normalized by signal level, measures
// brightness independently of how hard the hand was pressing.
function brightness(track) {
  return rms(track.map((s, i) => s - (track[i - 1] ?? s))) / rms(track)
}
function correlation(a, b) {
  const cross = a.reduce((sum, s, i) => sum + s * b[i], 0)
  return cross / (a.length * rms(a) * rms(b))
}
function clean(track) {
  assert.ok(track.every((s) => Number.isFinite(s) && Math.abs(s) <= 0.94))
  assert.equal(Math.abs(track[0]), 0)
  assert.equal(Math.abs(track.at(-1)), 0)
}

const line = {
  tool: 'finger',
  points: [
    [480, 20],
    [480, 1320],
  ],
  radius: 24,
}
const tap = { ...line, points: [[100, 380]] }
function film(strokes, material = 'river') {
  const { samples, duration, intro } = gestures(strokes)
  return { samples, duration, firstContact: intro, material, prelude: () => ({ scoop: 0, flow: 0, impact: 0 }) }
}
const play = (score, seconds = score.duration, trim = 0) => lightboxAudio(score, seconds, trim).pcm

test('film time includes the pickup, flow, impacts, contact offset, lifts and final hold', () => {
  const score = film([tap, { ...line, tool: 'palm' }])
  score.duration += 3
  score.firstContact += 3
  score.prelude = (t) => {
    assert.ok(t >= 0 && t <= score.duration)
    return {
      scoop: +(t >= 0.2 && t < 0.8),
      flow: +(t >= 1.1 && t < 1.7),
      impact: +(t >= 2 && t < 2.6),
    }
  }
  for (const scale of [0.5, 1, 1.6]) {
    const track = play(score, score.duration * scale)
    const between = (a, b) => range(track, a * scale, b * scale)
    const scoop = between(0.25, 0.75)
    const flow = between(1.15, 1.65)
    const landing = between(2.05, 2.55)
    assert.ok(rms(flow) > 0.002)
    assert.ok(rms(landing) > 0.0008 && rms(landing) < rms(flow) * 0.55)
    assert.ok(Math.max(rms(scoop), rms(flow), rms(landing)) < 0.022)
    assert.ok(brightness(flow) > brightness(scoop) * 1.1)
    assert.equal(rms(between(0, 0.19)), 0)
    assert.equal(rms(between(2.8, score.firstContact)), 0)
    const contact = score.firstContact
    const next = contact + score.samples[1].t
    const end = contact + score.samples.at(-1).t
    assert.ok(rms(between(contact, contact + 0.025)) > 0.00045)
    assert.equal(rms(between(contact + 0.17, next)), 0)
    assert.ok(rms(between(next + 0.1, end - 0.1)) > 0.0018)
    assert.equal(rms(between(end + 0.17, score.duration)), 0)
    clean(track)
  }
  assert.equal(rms(play(film([]))), 0)
})

test('preview, replay and AAC-trimmed export have identical samples before the end fade', () => {
  const score = film([line, tap, line], 'basalt')
  const seconds = 10 + 1 / 60
  const track = play(score, seconds)
  const trimmed = play(score, seconds, 2048)
  assert.equal(track.length, Math.round(seconds * rate))
  assert.equal(trimmed.length, track.length - 2048)
  assert.deepEqual(track, play(score, seconds))
  assert.deepEqual(trimmed, track.subarray(0, trimmed.length))
  const starts = score.samples
    .filter((s) => s.start)
    .map((s) => ((s.t + score.firstContact) * seconds) / score.duration)
  const passage = (i) => range(track, starts[i] + 0.2, starts[i] + 0.8)
  assert.ok(Math.abs(correlation(passage(0), passage(2))) < 0.08)
})

test('material changes the grain spectrum, with headroom even under simultaneous full loads', () => {
  const samples = ['quartz', 'river', 'basalt'].map((material) => {
    const score = film([{ ...line, radius: 110, tool: 'palm' }], material)
    score.prelude = () => ({ scoop: 1, flow: 1, impact: 1 })
    const track = play(score)
    clean(track)
    assert.ok(rms(track) > 0.004 && rms(track) < 0.008)
    assert.ok(track.every((s) => Math.abs(s) < 0.24))
    return brightness(track)
  })
  assert.ok(samples[0] > samples[1] * 1.08)
  assert.ok(samples[1] > samples[2] * 1.08)
})

test('default sand mix is quiet, with a softer brush than pour and no hot contact spikes', () => {
  for (const material of ['quartz', 'river', 'basalt']) {
    const score = timeline(gestures([line, tap]), true).score(material, supplyForFilm().prelude)
    const take = play(score)
    const brush = range(take, score.firstContact + 0.1, score.firstContact + 1)
    const stream = range(take, 2.35, 6.25)
    assert.ok(rms(brush) > 0.0015 && rms(brush) < rms(stream) * 0.93, material)
    assert.ok(rms(stream) > 0.0025 && rms(stream) < 0.004, material)
    for (const passage of [brush, stream]) {
      assert.ok(brightness(passage) < 0.39, material)
    }
    const scoop = range(take, 0.95, 1.25)
    assert.ok(rms(scoop) < rms(stream) * 1.1)
    assert.ok(brightness(scoop) < brightness(stream) && brightness(stream) < 0.18)
    assert.ok(take.every((s) => Math.abs(s) < 0.16))
  }
})

test('export level matches preview gain on both channels, including mute', () => {
  const score = film([line])
  const full = lightboxAudio(score, 4, 0, 1)
  for (const level of [0, 0.1, undefined, 0.8]) {
    const audio = lightboxAudio(score, 4, 2048, level)
    for (const channel of [0, 1]) {
      const original = full.getChannelData(channel)
      const scaled = audio.getChannelData(channel)
      assert.ok(scaled.every((v, i) => Math.abs(v - original[i] * (level ?? sandLevel)) < 1e-7))
    }
  }
})

test('settling sand fades as the last bank stops moving, including on retimed takes', () => {
  const score = timeline(gestures([]), true).score('river', supplyForFilm().prelude)
  for (const scale of [0.65, 1, 1.6]) {
    const take = play(score, score.duration * scale)
    const level = (start, end) => rms(range(take, start * scale, end * scale))
    const sliding = level(6.82, 6.95)
    assert.ok(sliding > 0.00035 && sliding < level(5, 6) * 0.4)
    assert.ok(level(7.14, 7.25) < sliding * 0.5)
    assert.equal(level(7.55, score.duration), 0)
  }
})

test('a stereo take follows the bowl, the moving stream and the drawing without reusing another pickup', () => {
  function take(x) {
    const drawing = {
      ...line,
      points: [
        [x, 60],
        [x, 860],
      ],
    }
    const score = timeline(gestures([drawing]), true).score('river', supplyForFilm().prelude)
    return { score, mix: lightboxAudio(score, score.duration) }
  }
  const { score, mix } = take(1210)
  const [left, right] = mix.channels
  const ratio = (t, end) => rms(range(left, t, end)) / rms(range(right, t, end))
  assert.ok(ratio(0.96, 1.24) > 1.25)
  assert.ok(ratio(2.52, 2.72) < 0.85)
  assert.ok(ratio(3.39, 3.68) > 1.25)
  assert.ok(ratio(score.firstContact + 0.2, score.firstContact + 0.72) < 0.8)
  clean(left)
  clean(right)
  const other = take(100).mix
  assert.ok(Math.abs(correlation(range(left, 0.95, 1.25), range(other.getChannelData(0), 0.95, 1.25))) < 0.1)
  const trimmed = lightboxAudio(score, score.duration, 2048)
  for (const i of [0, 1]) {
    assert.deepEqual(trimmed.getChannelData(i), mix.getChannelData(i).subarray(0, trimmed.length))
  }
})

test('tool, pressure, radius, actual speed and spatial position affect friction', () => {
  const sliding = (change) => {
    const score = film([{ ...line, ...change }])
    return range(play(score), score.firstContact + 0.14, score.firstContact + score.samples.at(-1).t - 0.14)
  }
  const normal = sliding({})
  assert.ok(brightness(normal) > brightness(sliding({ tool: 'palm' })))
  assert.ok(rms(normal) > rms(sliding({ tool: 'blend' })) * 1.15)
  assert.ok(rms(normal) > rms(sliding({ pressure: 0.12 })) * 1.8)
  assert.ok(rms(normal) > rms(sliding({ radius: 4 })) * 1.2)
  assert.ok(rms(normal) > rms(sliding({ speed: 0.08 })) * 1.1)
  assert.ok(
    rms(
      sliding({
        points: [
          [100, 1250],
          [840, 1250],
        ],
      }),
    ) >
      rms(
        sliding({
          points: [
            [100, 60],
            [840, 60],
          ],
        }),
      ),
  )
  const tapered = film([
    {
      ...line,
      points: [
        [60, 920],
        [860, 920, 0.05],
      ],
    },
  ])
  const track = play(tapered)
  const start = tapered.firstContact
  assert.ok(rms(range(track, start + 0.11, start + 0.32)) > rms(range(track, start + 0.57, start + 0.74)) * 1.25)
})

test('a slowly narrowing pad fades across a sparse segment and falls silent while stationary', () => {
  const score = film([tap])
  const first = score.samples[0]
  const tip = { ...first, start: false, x: 830, t: 1, r: 1, touch: 0.2 }
  score.samples.push(tip, { ...tip, t: 2 })
  const track = play(score)
  const at = score.firstContact
  const beginning = rms(range(track, at + 0.1, at + 0.32))
  const end = rms(range(track, at + 0.74, at + 0.96))
  assert.ok(beginning > 2 * end && end > 0)
  assert.equal(rms(range(track, at + 1.15, at + 2)), 0)
})

test('dense repeated palm taps stay centred without clipping or dropping the impacts', () => {
  const taps = Array.from({ length: 120 }, () => ({ ...tap, tool: 'palm', radius: 80 }))
  const track = play(film(taps, 'basalt'), 4)
  clean(track)
  assert.ok(rms(track) > 0.0009 && rms(track) < 0.0042)
  assert.ok(Math.abs(track.reduce((sum, s) => sum + s, 0) / track.length) < 0.001)
})

test('ongoing motion renders the same way up to the AAC fade, including grains that cross the cut', () => {
  const score = film([])
  score.prelude = () => ({ scoop: 0.6, flow: 0.35, impact: 1 })
  const full = play(score, 4, 0)
  const cut = play(score, 4, 2048)
  clean(cut)
  assert.equal(cut.length, full.length - 2048)
  const mismatch = cut.subarray(0, -320).findIndex((sample, i) => full[i] !== sample)
  assert.equal(mismatch, -1, 'preview differs from export before fade')
})

test('the ball rolls more softly than the stylus and the rake has a distinct contact at the same width', () => {
  const render = (tip) => play(film([{ ...line, tip }]))
  const stylus = render('stylus'),
    ball = render('ball'),
    rake = render('rake')
  for (const take of [stylus, ball, rake]) clean(take)
  assert.ok(brightness(ball) < brightness(stylus))
  assert.ok(rms(ball) < rms(stylus))
  assert.ok(brightness(rake) > brightness(ball))
  assert.notDeepEqual(rake, stylus)
  assert.deepEqual(rake, render('rake'))
})

test('steady travel has a quiet bearing texture that matches the trimmed export and fades at rest', () => {
  const score = film([])
  score.duration = 2
  score.axes = (t) => [2 * Math.min(0.75, Math.max(0, t - 0.25)), 0, 0, 0]
  const track = filmTracks(score, score.duration).joints.pcm
  const steady = range(track, 0.45, 0.95)
  assert.equal(rms(range(track, 0, 0.25)), 0)
  assert.ok(rms(steady) > 0.006 && rms(steady) < 0.009)
  assert.ok(brightness(steady) > 0.07 && brightness(steady) < 0.12)
  // Averaging over 2 ms preserves the ~150 Hz shaft hum while cancelling
  // most of the faster gear and bearing sound.
  const span = rate * 0.002
  const bass = Float32Array.from({ length: steady.length / span }, (_, i) => {
    const block = steady.subarray(i * span, (i + 1) * span)
    return block.reduce((sum, sample) => sum + sample, 0) / span
  })
  const bassRatio = rms(bass) / rms(steady)
  assert.ok(bassRatio > 0.28 && bassRatio < 0.4)
  assert.equal(rms(range(track, 1.3, 2)), 0)
  const exported = lightboxAudio(score, score.duration, 2048, 1, { sand: 0, joints: 1, drawing: 0 })
  assert.deepEqual(exported.pcm, track.subarray(0, -2048))
})

test('the lift sounds like quieter arm travel in both directions at equal speed', () => {
  const score = film([])
  score.duration = 2
  const [base, elbow, lift] = [0, 1, 2].map((axis) => {
    score.axes = (t) => {
      const positions = [0, 0, 0, 0]
      positions[axis] = 2 * Math.min(t, 2 - t)
      return positions
    }
    return filmTracks(score, score.duration).joints.pcm
  })
  for (const start of [0.2, 1.2]) {
    const [a, b, z] = [base, elbow, lift].map((track) => range(track, start, start + 0.75))
    assert.ok(brightness(a) < brightness(z) && brightness(z) < brightness(b))
    assert.ok(rms(z) > 0.6 * rms(b) && rms(z) < 0.8 * rms(b))
  }
})

test('joint travel remains audible beneath the opening pour in the default mix', () => {
  const motion = gestures([line])
  const clock = timeline(motion, true, true)
  const score = clock.score('river', supplyForFilm().prelude)
  score.axes = armAxes(pivotPath(motion.samples, clock).pose)
  const { sand, joints } = filmTracks(score, score.duration)
  const pour = rms(range(sand.pcm, 2.35, 6.25)) * defaultMix.sand
  const travel = rms(range(joints.pcm, 2.35, 6.25)) * defaultMix.joints
  assert.ok(travel > 0.35 * pour && travel < 0.85 * pour)
})

test('motor, sand and drawing can be isolated and recombined on a retimed arm film', () => {
  const motion = gestures([tap, { ...line, tip: 'rake' }])
  const clock = timeline(motion, true, true)
  const arm = pivotPath(motion.samples, clock)
  const score = clock.score('river', supplyForFilm().prelude)
  score.axes = armAxes(arm.pose)
  const render = (sand, joints, drawing) =>
    lightboxAudio(score, clock.duration / 2, 0, 1, { sand, joints, drawing }).pcm
  const sand = render(1, 0, 0)
  const motors = render(0, 1, 0)
  const marks = render(0, 0, 1)
  const start = clock.firstContact / 2
  assert.ok(rms(range(sand, 1.5, 3)) > 0.005)
  assert.equal(rms(range(sand, start, start + 0.5)), 0)
  assert.equal(rms(range(marks, 0, start - 0.01)), 0)
  assert.ok(rms(range(marks, start, start + 0.5)) > 0.002)
  assert.ok(rms(range(motors, start + 0.06, start + motion.samples[1].t / 2)) > 0.001)
  assert.equal(rms(range(motors, arm.parked / 2 + 0.3, clock.duration / 2)), 0)
  const mix = render(0.3, 0.6, 0.8)
  assert.ok(mix.every((v, i) => Math.abs(v - (0.3 * sand[i] + 0.6 * motors[i] + 0.8 * marks[i])) < 1e-6))
  assert.equal(rms(render(0, 0, 0)), 0)
  delete score.axes
  assert.equal(rms(render(0, 1, 0)), 0)
})

test('the preview worker hears a sampled copy of the score exactly as the page would', () => {
  const motion = gestures([tap, { ...line, tip: 'rake' }])
  const clock = timeline(motion, true, true)
  const arm = pivotPath(motion.samples, clock)
  const score = clock.score('river', supplyForFilm().prelude)
  score.axes = armAxes(arm.pose)
  // A slower preview reads the opening and the arm off the unit grid.
  for (const seconds of [clock.duration, clock.duration * 1.37]) {
    const page = filmTracks(score, seconds)
    // Workers have no AudioBuffer and receive the score by structured clone.
    const native = globalThis.AudioBuffer
    delete globalThis.AudioBuffer
    let worker
    try {
      worker = filmTracks(liveScore(structuredClone(portableScore(score, seconds))), seconds)
    } finally {
      globalThis.AudioBuffer = native
    }
    for (const key of channels) {
      assert.equal(worker[key].numberOfChannels, page[key].numberOfChannels)
      for (let ch = 0; ch < page[key].numberOfChannels; ch++)
        assert.deepEqual(worker[key].getChannelData(ch), page[key].getChannelData(ch), `${key} ${ch} at ${seconds} s`)
    }
  }
  const sampled = liveScore(portableScore(score, clock.duration))
  assert.throws(() => sampled.prelude(0.123456789), /not sampled/)
})

test('an export mixed in a worker matches the mix the page made, with and without a story edit', () => {
  const motion = gestures([tap, { ...line, tip: 'rake' }])
  const clock = timeline(motion, true, true)
  const score = clock.score('river', supplyForFilm().prelude)
  score.axes = armAxes(pivotPath(motion.samples, clock).pose)
  const mix = { sand: 0.8, joints: 0.5, drawing: 0.3 }
  const timing = storyTime([{ start: 0, speed: 0.5 }, { start: 0.5, volume: 0.4 }], clock.duration)
  for (const edit of [undefined, timing]) {
    const seconds = (edit ? edit.seconds : clock.duration) + 1 / 60
    const trim = 2048
    // The page's mix, as export made it before the worker.
    const page = edit
      ? edit.audio(lightboxAudio(score, score.duration, 0, 0.35, mix), seconds, trim, 0.35 * mix.joints)
      : lightboxAudio(score, seconds, trim, 0.35, mix)
    const native = globalThis.AudioBuffer
    delete globalThis.AudioBuffer
    let worker
    try {
      const natural = edit ? [score.duration, 0] : [seconds, trim]
      const copy = liveScore(structuredClone(portableScore(score, ...natural)))
      worker = exportMix(copy, seconds, trim, 0.35, mix, undefined, edit && storyTime(edit.source.markers, edit.source.duration, edit.source.scout))
    } finally {
      globalThis.AudioBuffer = native
    }
    assert.equal(worker.numberOfChannels, 2)
    assert.equal(worker.length, Math.round(seconds * rate) - trim)
    for (let ch = 0; ch < 2; ch++) assert.deepEqual(worker.getChannelData(ch), page.getChannelData(ch))
    assert.ok(rms(worker.getChannelData(0)) > 0.0005)
  }
})

test('a short recording follows the contact envelope and is silent over a lift', () => {
  const score = film([line, tap])
  const clip = Float32Array.from({ length: 4800 }, (_, i) => 0.6 * Math.sin(i * Math.PI / 40))
  const mix = { sand: 0, joints: 0, drawing: 1 }
  const render = trim => lightboxAudio(score, score.duration, trim, 1, mix, { drawing: clip }).pcm
  const track = render(0)
  clean(track)
  assert.ok(rms(range(track, score.firstContact + 0.1, score.firstContact + 0.6)) > 0.002)
  assert.equal(rms(range(track, 0, score.firstContact)), 0)
  assert.equal(rms(range(track, score.firstContact + score.samples.at(-1).t + 0.3, score.duration)), 0)
  assert.deepEqual(render(2048), track.subarray(0, track.length - 2048))
})

test('bare glass gives a short, quiet tick and no brush noise during a stationary hold', () => {
  const score = { ...film([tap]), bare: true }
  score.samples.push({ ...score.samples[0], t: 0.5, start: false })
  const track = play(score)
  const start = score.firstContact
  const tick = range(track, start, start + 0.01)
  assert.equal(rms(range(track, 0, start)), 0)
  assert.ok(rms(tick) > 0.0004 && rms(tick) < 0.003)
  assert.ok(rms(tick) > 5 * rms(range(track, start + 0.02, start + 0.04)))
  assert.equal(rms(range(track, start + 0.06, score.duration)), 0)
  assert.deepEqual(track, play({ ...score, material: 'basalt' }))
  assert.deepEqual(play(score, score.duration, 2048), track.subarray(0, -2048))
})

test('a gathered ridge can be heard at the new edge and leaves the old patch quiet', () => {
  // Move a short band right. Compare with the same movement when the
  // band was laid beyond the blade's reach.
  function drag(pourX, sampleX) {
    const score = { ...film([
      artist('pour', [[pourX, 408], [pourX, 490]], 42, { pressure: 1 }),
      artist('gather', [[162, 450], [880, 450]], 97, { pressure: 1 }),
      artist('carve', [[sampleX, 390], [sampleX, 510]], 12),
    ]), bare: true }
    const t = score.firstContact + score.samples.findLast(s => s.start).t
    const drawing = filmTracks(score, score.duration).drawing.pcm
    return range(drawing, t + 0.032, score.firstContact + score.samples.at(-1).t - 0.01)
  }
  const ridge = drag(320, 908), glass = drag(1150, 908)
  assert.ok(rms(ridge) > 1.3 * rms(glass))
  assert.ok(brightness(ridge) < brightness(glass))
  assert.ok(Math.abs(rms(drag(320, 320)) / rms(drag(1150, 320)) - 1) < 0.05)
})

test('the same glide changes with local sand cover, including passes that expose the pane', () => {
  const glide = { ...line, radius: 20, points: [[220, 440], [1150, 440]] }
  const pour = { ...glide, action: 'pour', radius: 70 }
  const lift = { ...pour, action: 'lift', radius: 95 }
  function lastPass(before, bare = true) {
    const score = { ...film([...before, glide]), bare }
    const t = score.firstContact + score.samples.findLast((s) => s.start).t
    return range(filmTracks(score, score.duration).drawing.pcm, t + 0.18, t + 0.78)
  }
  const glass = lastPass([])
  const thin = lastPass([{ ...pour, pressure: 0.15 }])
  const deep = lastPass([pour, pour])
  assert.ok(rms(glass) < rms(thin) && rms(thin) < rms(deep))
  assert.ok(brightness(glass) > brightness(thin) && brightness(thin) > brightness(deep))
  assert.ok(rms(lastPass([pour, lift])) < rms(deep) * 0.65)
  assert.ok(rms(lastPass([glide], false)) < rms(lastPass([], false)) * 0.8)
  const elsewhere = { ...pour, points: [[220, 740], [1150, 740]] }
  assert.deepEqual(lastPass([elsewhere]), lastPass([{ ...elsewhere, pressure: 0.1 }]))
})

test('metered pours land after free fall, sound softer on sand and brighten again after suction', () => {
  const pour = { ...tap, action: 'pour', radius: 70 }
  const lift = { ...pour, action: 'lift', radius: 100 }
  const score = film([pour, pour, lift, pour])
  score.bare = true
  const sand = lightboxAudio(score, score.duration, 0, 1, { sand: 1, drawing: 0, joints: 0 }).pcm
  const landings = score.samples.map(s => score.firstContact + s.t + fallTime)
  const grain = landings.map(t => range(sand, t, t + 0.08))
  assert.equal(rms(range(sand, 0, landings[0])), 0)
  assert.ok(rms(grain[0]) > 0.002 && rms(grain[0]) < 0.0035)
  assert.ok(brightness(grain[0]) < 0.29)
  assert.equal(rms(grain[2]), 0)
  assert.ok(brightness(grain[0]) > brightness(grain[1]))
  assert.ok(brightness(grain[3]) > brightness(grain[1]))
  const onGlass = (stroke, material) => play({ ...film([stroke], material), bare: true })
  const fine = onGlass(pour, 'quartz')
  const coarse = onGlass(pour, 'basalt')
  assert.ok(brightness(fine) > 1.3 * brightness(coarse))
  assert.ok(brightness(onGlass({ ...pour, clump: true })) < brightness(onGlass(pour)))
  assert.deepEqual(fine, onGlass(pour, 'quartz'))
})

test('rack catches seat and release in a different order and decay while the arm rests', () => {
  const score = film([])
  score.duration = 2
  score.axes = () => [0, 0, 0, 0]
  score.clicks = [0.5, 1.3]
  score.firstContact = 0
  const track = play(score)
  for (const t of score.clicks) {
    const click = rms(range(track, t - 0.04, t + 0.04))
    assert.ok(click > 0.001 && click < 0.0025)
  }
  assert.ok(rms(range(track, 0.47, 0.5)) > 0)
  assert.equal(rms(range(track, 0.56, 1.3)), 0)
  assert.ok(rms(range(track, 1.325, 1.35)) > 0)
  assert.equal(rms(range(track, 1.38, 2)), 0)
  assert.deepEqual(track, play(score))
})

test('retimed Story audio lands on the same cut as the image and applies the shot gain', () => {
  const timing = storyTime([{ start: 0, speed: 0.5 }, { start: 0.5, volume: 0.4 }], 2)
  const sound = new AudioBuffer({ sampleRate: rate, numberOfChannels: 2, length: rate * 2 })
  sound.getChannelData(0)[rate / 2] = 1
  sound.getChannelData(1)[rate * 1.5] = 1
  const result = timing.audio(sound)
  assert.equal(result.length, 3 * rate)
  assert.equal(result.getChannelData(0)[rate], 1)
  assert.ok(Math.abs(result.getChannelData(1)[rate * 2.5] - 0.4) < 0.0001)
})

test('supply visits sound at the bowls while travel between them stays quiet', () => {
  const motion = gestures(['quartz', 'basalt'].map(material => ({ ...tap, material, action: 'pour' })))
  const tools = schedule(motion.samples, 'sleeve', 94)
  const clock = timeline(motion, false, true, 1, tools)
  const score = clock.score('river', () => ({}))
  const { sand } = filmTracks(score, score.duration / 2)
  const track = sand.pcm
  assert.equal(score.refills.length, 3)
  for (const visit of score.refills) {
    const start = visit.start / 2, end = visit.end / 2
    const rustle = range(track, start, end)
    assert.ok(rms(rustle) > 0.001 && rms(rustle) < 0.008)
    assert.ok(brightness(rustle) < 0.19)
    assert.equal(rms(range(track, start - 0.1, start - 0.04)), 0)
  }
})

test('rotary returns settle after the outlet closes and the turntable runs between visits', () => {
  const motion = gestures(['quartz', 'basalt'].map(material => ({ ...tap, material, action: 'pour' })))
  const tools = schedule(motion.samples, 'wheel', 94)
  const clock = timeline(motion, false, true, 1, tools)
  const score = clock.score('river', () => ({}))
  score.axes = t => [0, 0, 0, 0, tools.tank.angleAt(t - score.firstContact)]
  const { sand, joints } = filmTracks(score, score.duration)
  const [pickup, deposit] = score.refills
  const after = visit => {
    const end = score.firstContact + visit.end
    return rms(range(sand.pcm, end + 0.015, end + 0.035))
  }
  assert.ok(after(deposit) > 3 * after(pickup))
  const spin = tools.tank.rotations.at(-1)
  const start = score.firstContact + spin.start
  const end = score.firstContact + spin.end
  assert.equal(rms(range(sand.pcm, start, end)), 0)
  assert.ok(rms(range(joints.pcm, start, end)) > 0.002)
})

test('Scout sings only on the joint track at wake and finish, including faster exports', () => {
  const score = { ...film([line]), axes: () => [0, 0, 0, 0] }
  const finish = score.firstContact + score.samples.at(-1).t
  for (const speed of [1, 2]) {
    const seconds = score.duration / speed
    const plain = filmTracks(score, seconds)
    const scout = filmTracks({ ...score, scoutFinish: finish }, seconds)
    const notes = scout.joints.pcm
    assert.equal(rms(plain.joints.pcm), 0)
    assert.ok(rms(range(notes, 0, 0.5)) > 0)
    assert.equal(rms(range(notes, 0.5, finish / speed)), 0)
    assert.ok(rms(range(notes, finish / speed, seconds)) > 0)
    assert.deepEqual(scout.sand.pcm, plain.sand.pcm)
    assert.deepEqual(scout.drawing.pcm, plain.drawing.pcm)
  }
})

test('acting holds the source and its sound while the chirp and expression run on screen time', () => {
  const acting = [{ at: 50, seconds: 1, pause: 0.8, chirp: 'happy' }]
  const markers = [{ start: 0, speed: 2, acting }, { start: 0.5, speed: 1 }]
  const timing = storyTime(markers, 4)
  assert.equal(timing.seconds, 3.8)
  assert.equal(storyTime(markers, 4, false).seconds, 3)
  assert.equal(timing.sourceAt(0.6), 0.25)
  assert.equal(timing.sourceAt(1.25), 0.25)
  assert.equal(timing.actingAt(0.75).elapsed, 0.25)
  assert.equal(timing.actingAt(1.8), undefined)
  assert.equal(timing.screenAt(0.5), 1.8)
  const source = new AudioBuffer({ numberOfChannels: 1, length: rate * 4, sampleRate: rate })
  source.getChannelData(0).fill(0.2)
  const quiet = timing.audio(source).pcm
  assert.equal(rms(range(quiet, 0.5, 1.3)), 0)
  assert.ok(rms(range(quiet, 1.31, 1.4)) > 0.19)
  const notes = timing.audio(source, timing.seconds, 0, 1).pcm
  assert.ok(rms(range(notes, 0.5, 1)) > 0)
  assert.equal(rms(range(notes, 1, 1.3)), 0)
})

test('mid-drawing chirps survive preview worker transport and follow the joint mix', () => {
  const score = { ...film([line]), axes: () => [0, 0, 0, 0], scoutFinish: 3, duration: 4 }
  const sounding = { ...score, glances: [{ time: 1, kind: 'supply', side: -1 }] }
  const worker = liveScore(structuredClone(portableScore(sounding, 4)))
  const joints = filmTracks(worker, 4).joints.pcm
  assert.deepEqual(joints, filmTracks(sounding, 4).joints.pcm)
  assert.equal(rms(range(joints, 0.8, 1.3)), 0)
  assert.ok(rms(range(joints, 1.31, 1.44)) > 0.02)
  assert.ok(rms(range(joints, 1.49, 1.62)) > 0.02)
  const muted = { drawing: 0, joints: 0, sand: 0 }
  assert.equal(rms(lightboxAudio(worker, 4, 0, 1, muted).pcm), 0)
})

test('adaptive audio follows the same source clock after worker transport and keeps portrait chirps on joints', () => {
  const markers = [{ start: 0, name: 'Mica', insert: 'Mica looks', adaptive: true }]
  const pace = { rates: [0.83, 0.94, 1, 2.65, 1.5, 0.65], approval: 2 }
  const edit = storyTime(markers, 2, true, pace)
  const data = structuredClone(edit.source)
  const worker = storyTime(data.markers, data.duration, data.scout, data.pace)
  const source = new AudioBuffer({ sampleRate: rate, numberOfChannels: 1, length: rate * 2 })
  const input = source.getChannelData(0)
  for (let i = 0; i < input.length; i++) input[i] = i / input.length
  const pcm = worker.audio(source).pcm
  for (let i = 0; i < pcm.length - 2; i += 17)
    assert.ok(Math.abs(pcm[i] - edit.sourceAt(i / pcm.length * edit.seconds)) < 1e-6)
  input.fill(0)
  assert.equal(rms(worker.audio(source).pcm), 0)
  const chirps = worker.audio(source, edit.seconds, 0, 1).pcm
  const mark = edit.screenAt(0.56)
  assert.ok(rms(range(chirps, mark - 0.1, mark + 0.1)) > 0)
  assert.equal(rms(range(chirps, 0, mark - 0.15)), 0)
  const off = storyTime(markers, 2, false, pace)
  assert.equal(rms(off.audio(source, off.seconds, 0, 1).pcm), 0)
})

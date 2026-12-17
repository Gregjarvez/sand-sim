import test from 'node:test'
import assert from 'node:assert/strict'
import { sampleRate, sampleBuffer } from '../src/audio/track.ts'
import { views } from '../src/camera/camera.ts'
import { cameraGains } from '../src/soundtrack/soundCamera.ts'
import { cameraMix } from '../src/soundtrack/cameraMix.ts'
import { playbackTracks, exportMix, portableScore, liveScore } from '../src/soundtrack/foley.ts'
import { storyTime } from '../src/story/storyTime.ts'

const camera = {
  orientation: 'landscape',
  pose: () => ({ x: 440, y: 462, z: 0, ex: 1400, ey: 462, compression: 0 }),
  take: () => ({ ...views.crane, tilt: 90, distance: 72 }),
}
const rms = (a) => Math.sqrt(a.reduce((sum, n) => sum + n * n, 0) / a.length)

test('the tool, motor and face follow camera orientation, distance and the screen clock', () => {
  const edit = storyTime([{ start: 0, speed: 2, acting: [{ at: 25, chirp: 'none', seconds: 0.5, pause: 0.5 }] }], 2)
  const { keys } = cameraGains({
    ...camera,
    take: p => ({ ...camera.take(), orbit: p >= 0.5 ? 180 : 0, distance: p > 0.8 ? 145 : 72 }),
  }, 2, edit)
  const placement = (s) => keys.subarray(Math.round(100 * s) * 6, Math.round(100 * s) * 6 + 6)
  const [l, r, motorL, motorR, faceL, faceR] = placement(0)
  assert.ok(l > r && motorL < motorR && faceL > faceR)
  assert.deepEqual(placement(0.98), placement(0))
  const reverse = placement(1.01)
  assert.ok(reverse[0] < reverse[1] && reverse[2] > reverse[3] && reverse[4] < reverse[5])
  assert.ok(placement(1.45)[1] < reverse[1] / 2)
})

test('voice alone ducks other sounds and headroom survives independent fader changes', () => {
  const seconds = 1
  const [sand, drawing, joints] = Array.from({ length: 3 }, () => sampleBuffer(seconds, 0, 2))
  for (const track of [sand, drawing])
    for (const ch of [0, 1]) track.getChannelData(ch).fill(0.01)
  joints.getChannelData(0).fill(0.04)
  joints.getChannelData(1).fill(0.06, 0.25 * sampleRate, 0.4 * sampleRate)
  sand.getChannelData(0)[0.9 * sampleRate] = 1
  cameraMix(sand, drawing, joints, cameraGains(camera, seconds))
  for (const channel of [0, 1]) {
    const [s, d, j] = [sand, drawing, joints].map(track => track.getChannelData(channel))
    assert.ok(s[0.33 * sampleRate] < s[0.15 * sampleRate] / 2)
    assert.ok(d[0.77 * sampleRate] > 0.95 * d[0.15 * sampleRate])
    assert.ok(s.every((x, i) => Math.abs(x) + Math.abs(d[i]) + Math.abs(j[i]) <= 0.78001))
  }
})

test('camera playback and worker export share retimed clips, held notes, shot mutes and exact AAC length', () => {
  const score = {
    samples: [], firstContact: 0, material: 'river', duration: 2, scoutFinish: 1.55,
    axes: t => [t, t, t, t], prelude: () => ({ scoop: 1, flow: 0, impact: 0 }),
  }
  const markers = [
    { start: 0, speed: 1.5, acting: [{ at: 50, pause: 0.5, seconds: 0.5, chirp: 'happy' }] },
    { start: 0.75, volume: 0 },
  ]
  const edit = storyTime(markers, score.duration)
  const mix = { sand: 0.7, joints: 0.5, drawing: 0.3 }
  const clips = { sand: Float32Array.from({ length: 700 }, (_, i) => 0.5 * Math.sin(i * 0.12)) }
  const gains = cameraGains(camera, score.duration, edit)
  const tracks = playbackTracks(score, edit.seconds, 0, clips, edit, gains)
  const portion = (track, ch, from, to) => track.getChannelData(ch).subarray(from * sampleRate, to * sampleRate)
  assert.ok(rms(portion(tracks.sand, 0, 0.1, 0.4)) > 0)
  assert.equal(rms(portion(tracks.sand, 0, 0.51, 0.99)), 0)
  assert.ok(rms(portion(tracks.joints, 0, 0.51, 0.99)) > 1.3 * rms(portion(tracks.joints, 1, 0.51, 0.99)))
  const copy = liveScore(structuredClone(portableScore(score, score.duration)))
  const out = exportMix(copy, edit.seconds, 0, 0.8, mix, clips, edit, structuredClone(gains))
  for (const ch of [0, 1]) {
    const [s, d, j] = [tracks.sand, tracks.drawing, tracks.joints].map(track => track.getChannelData(ch))
    assert.ok(out.getChannelData(ch).every((x, i) => x === Math.fround(0.8 * (mix.sand * s[i] + mix.drawing * d[i] + mix.joints * j[i]))))
    assert.equal(rms(portion(out, ch, 1.53, 2)), 0)
  }
  const trimmed = cameraGains(camera, score.duration, edit, edit.seconds, 2048)
  const silent = exportMix(copy, edit.seconds, 2048, 1, { sand: 0, drawing: 0, joints: 0 }, clips, edit, trimmed)
  assert.equal(silent.length, 2 * sampleRate - 2048)
  for (const ch of [0, 1]) assert.ok(silent.getChannelData(ch).every(x => x === 0))
})

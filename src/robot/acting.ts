import { ease, mix } from './pivot.ts'
import { perform, reactions, type Reaction, type Scout } from './scout.ts'

export const gazes = { auto: 'Natural', camera: 'At viewer', sand: 'At drawing', left: 'Left', right: 'Right', scan: 'Scan drawing' }
export const gestures = { auto: 'Natural', inspect: 'Lean in', shy: 'Shy sway', wiggle: 'Happy wiggle', bow: 'Bow', recoil: 'Pull back' }
export const fins = { auto: 'Natural', perk: 'Perk up', droop: 'Droop', twitch: 'Twitch', uneven: 'One ear up' }
export const chirps = { none: 'None', curious: 'Question', nervous: 'Stutter', happy: 'Happy trill', soft: 'Soft peep' }

export type Beat = {
  at: number // Percent of the source shot, before pauses.
  seconds: number
  pause: number
  reaction: Reaction
  gaze: keyof typeof gazes
  gesture: keyof typeof gestures
  ears: keyof typeof fins
  chirp: keyof typeof chirps
}
export type Acting = { beat: Beat; elapsed: number; seconds: number }

// When a camera insert splits a shot, each existing beat belongs to just
// one piece. Keep its original source position within that piece.
export function sliceBeats(beats: Beat[] | undefined, from: number, to: number) {
  if (!beats?.length || (from === 0 && to === 1)) return beats
  return beats.filter(b => b.at >= 100 * from && b.at < 100 * to)
    .map(b => ({ ...b, at: (b.at - 100 * from) / (to - from) }))
}

export const maxBeats = 4
export function validBeats(value: Beat[]) {
  return Array.isArray(value) && value.length <= maxBeats && value.every((b, i) =>
    b && Number.isFinite(b.at) && b.at >= 0 && b.at < 100 && (!i || b.at > value[i - 1].at) &&
    Number.isFinite(b.seconds) && b.seconds >= 0.3 && b.seconds <= 4 &&
    Number.isFinite(b.pause) && b.pause >= 0 && b.pause <= 2 &&
    Object.hasOwn(reactions, b.reaction) && Object.hasOwn(gazes, b.gaze) &&
    Object.hasOwn(gestures, b.gesture) && Object.hasOwn(fins, b.ears) && Object.hasOwn(chirps, b.chirp))
}

// Animate only the visor and its mount. The spindle remains on the stroke.
export function act(base: Scout, { beat, elapsed, seconds }: Acting): Scout {
  if (elapsed <= 0 || elapsed >= seconds) return base
  const u = elapsed / seconds
  const weight = ease(u, 0, 0.18) * (1 - ease(u, 0.78, 1))
  const face = { ...perform(base, beat.reaction, elapsed, seconds) }
  const wave = Math.sin(2 * Math.PI * u)
  switch (beat.gesture) {
    case 'inspect':
      face.tilt += weight * 0.21
      face.sway = mix(face.sway, 7, weight)
      face.forward = mix(face.forward, 14, weight)
      face.pitch = mix(face.pitch, -0.35, weight)
      break
    case 'shy':
      face.sway = mix(face.sway, 10 * wave, weight)
      face.tilt -= 0.22 * weight
      face.pitch = mix(face.pitch, -0.2, weight)
      break
    case 'wiggle':
      face.tilt += weight * 0.24 * Math.sin(6 * Math.PI * u)
      face.sway = mix(face.sway, 9 * Math.sin(4 * Math.PI * u), weight)
      break
    case 'bow':
      face.pitch = mix(face.pitch, -0.46 * Math.sin(Math.PI * u), weight)
      face.forward = mix(face.forward, 13 * Math.sin(Math.PI * u), weight)
      break
    case 'recoil':
      face.forward = mix(face.forward, -11, weight)
      face.lift = mix(face.lift, 5 * (1 - ease(u, 0.25, 0.85)), weight)
      face.pitch = mix(face.pitch, 0.23, weight)
      break
  }
  if (beat.gaze !== 'auto') {
    const x = { camera: 0, sand: 0, left: -11, right: 11, scan: -11 * wave }[beat.gaze]
    face.viewer = mix(face.viewer, Number(beat.gaze === 'camera'), weight)
    face.yaw = mix(face.yaw, x * 0.095, weight)
    face.gaze = mix(face.gaze, x, weight)
    face.down = mix(face.down, beat.gaze === 'sand' || beat.gaze === 'scan' ? 8 : 0, weight)
    if (beat.gaze === 'camera') face.pitch *= 1 - weight
    if (beat.gaze === 'sand' || beat.gaze === 'scan')
      face.pitch = mix(face.pitch, Math.min(-0.29, face.pitch), weight)
  }
  if (beat.ears !== 'auto') {
    const angle = { perk: 0.1, droop: 1.12, uneven: 0.54, twitch: 0.47 + 0.35 * Math.sin(8 * Math.PI * u) }[beat.ears]
    face.ears = mix(face.ears, angle, weight)
    if (beat.ears === 'uneven') face.asymmetry = mix(face.asymmetry, 0.43, weight)
  }
  return face
}

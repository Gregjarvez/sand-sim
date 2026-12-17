import { resonance } from '../audio/grains.ts'
import { randomSource } from '../sand/sand.ts'
import { sampleRate } from '../audio/track.ts'
import type { FilmScore } from '../tools/film.ts'
import { drive } from '../robot/machine.ts'
import type { Pose } from '../tools/gesture.ts'
import type { Pivot } from '../robot/pivot.ts'

// Express travel in comparable drive distances. Sample the same planned
// axes as the renderer, including unloaded reaches and the final fold.
export function armAxes(pose: (t: number) => Pivot) {
  return (t: number) => {
    const { base, joint, z, nozzle, retract = 0, compression, rotor, gate, head, changer } = pose(t)
    const feeder = head === 'wheel' ? rotor * 0.095 : gate * 0.035
    return [base, joint, (z - compression) / 180, (nozzle + retract) * 0.26 + feeder + (changer?.lock ?? 0) * 0.18]
  }
}

export function bridgeAxes(pose: (t: number) => Pose | undefined) {
  return (t: number) => {
    const rig = drive(pose, t)
    return [rig.bridge / 650, rig.carriage / 520, rig.lift / 180, rig.spout / 220]
  }
}

function motor(track: Float32Array, pitch: number, weight: number) {
  // Keep a quiet fundamental under the gears without weakening their modulation.
  const shaftGain = 0.235 / 3
  // Give each drive its own repeatable bearing noise for preview and export.
  const noise = randomSource(pitch * 4271)
  const housing = resonance(sampleRate, 320 + pitch * 2.2, 2.1)
  const bearings = resonance(sampleRate, 980 + pitch * 2.8, 1.55)
  let phase = 0, speed = 0, level = 0, load = 0
  return (start: number, end: number, velocity: number) => {
    // Keep slow reaches audible without pushing fast moves as hard.
    const target = Math.abs(velocity) / (0.85 + Math.abs(velocity))
    if (!target && level < 0.00001) return
    // Rotor inertia smooths the gear whine. Load rises briefly as the
    // drive brakes or reverses, then decays once the joint is stationary.
    for (let i = start; i < end; i++) {
      speed += (velocity - speed) / (0.018 * sampleRate)
      load += (Math.min(1, Math.abs(velocity - speed) * 0.32) - load) / (0.006 * sampleRate)
      level += (target + 0.32 * load - level) / (0.009 * sampleRate)
      const rate = Math.abs(speed)
      const run = rate / (2 + rate)
      phase += (2 * Math.PI * pitch * (1 + 1.25 * run)) / sampleRate
      const shaft = Math.sin(phase)
      const gear = Math.sin(phase * 3 + 0.26 * shaft)
      // The housing carries the low rumble. As the shaft speeds up or
      // changes direction, more of the bearings come through above it.
      const n = noise() * 2 - 1
      const roll =
        housing(n) * (0.19 + 0.07 * run + 0.18 * load) + bearings(n) * (0.038 + 0.062 * run + 0.15 * load)
      const tone = shaftGain * shaft + 0.018 * Math.sin(2 * phase) + (0.084 + 0.12 * load) * gear
      track[i] += 2.4 * weight * level * (tone + roll * (1 + 0.16 * shaft))
    }
  }
}

const servoStep = sampleRate / 200

// The film times at which servos reads the axes, in the same arithmetic.
export function servoTimes(length: number, scale: number) {
  const times = [0]
  for (let i = 0; i < length; i += servoStep) times.push(Math.min(i + servoStep, length) / scale)
  return times
}

export function servos(track: Float32Array, axes: NonNullable<FilmScore['axes']>, scale: number) {
  // Keep the lift between the two travel motors in pitch and quieter than both.
  const drives = [
    motor(track, 92, 0.019),
    motor(track, 127, 0.015),
    motor(track, 112, 0.0105),
    motor(track, 213, 0.009),
  ]
  let previous = axes(0)
  if (previous.length > 4) drives.push(motor(track, 74, 0.014))
  for (let i = 0; i < track.length; i += servoStep) {
    const end = Math.min(i + servoStep, track.length)
    const next = axes(end / scale)
    for (const [j, drive] of drives.entries()) {
      const velocity = ((next[j] - previous[j]) * sampleRate) / (end - i)
      drive(i, end, Math.max(-16, Math.min(16, velocity)))
    }
    previous = next
  }
}

// The rack seats against a stop before the catch closes. On release the
// spring moves first and the unloaded stop takes much less of the impact.
export function latch(track: Float32Array, start: number, index: number) {
  const random = randomSource(Math.imul(index + 1, 7919))
  const lock = index % 2 === 0
  const gap = Math.round(sampleRate * (0.015 + 0.012 * random()))
  function strike(offset: number, gain: number, hz: number, decay: number) {
    const body = resonance(sampleRate, hz * (0.92 + random() * 0.16), 2.2)
    const edge = resonance(sampleRate, 3380, 1.15)
    for (let j = 0; j < decay * sampleRate * 7 && offset + j < track.length; j++) {
      const impulse = (random() - 0.5) * Math.exp(-j / (decay * sampleRate))
      track[offset + j] += gain * (body(impulse) + 0.48 * edge(impulse))
    }
  }
  strike(lock ? start - gap : start + gap, lock ? 0.13 : 0.06, 510, 0.006)
  strike(start, lock ? 0.105 : 0.085, 1760, 0.003)
}

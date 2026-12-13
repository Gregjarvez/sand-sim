import { sampleRate } from '../audio/track.ts'
import type { FilmScore } from './film.ts'
import { drive } from './machine.ts'
import type { Pose } from './gesture.ts'
import type { Pivot } from './pivot.ts'

// Express travel in comparable drive distances. Sample the same planned
// axes as the renderer, including unloaded reaches and the final fold.
export function armAxes(pose: (t: number) => Pivot) {
  return (t: number) => {
    const { base, joint, z, nozzle, retract = 0, compression, rotor, gate, head } = pose(t)
    const feeder = head === 'wheel' ? rotor * 0.095 : gate * 0.035
    return [base, joint, (z - compression) / 180, (nozzle + retract) * 0.26 + feeder]
  }
}

export function bridgeAxes(pose: (t: number) => Pose | undefined) {
  return (t: number) => {
    const rig = drive(pose, t)
    return [rig.bridge / 650, rig.carriage / 520, rig.lift / 180, rig.spout / 220]
  }
}

function motor(track: Float32Array, pitch: number, weight: number) {
  let phase = 0, speed = 0, level = 0
  return (start: number, end: number, velocity: number) => {
    const target = Math.abs(velocity) / (1.6 + Math.abs(velocity))
    if (!target && level < 0.00001) return
    // Rotor inertia smooths the gear whine. Load rises briefly as the
    // drive brakes or reverses, then decays once the joint is stationary.
    for (let i = start; i < end; i++) {
      speed += (velocity - speed) / (0.018 * sampleRate)
      const load = Math.min(1, Math.abs(velocity - speed) * 0.32)
      level += (target + 0.32 * load - level) / (0.009 * sampleRate)
      const rate = Math.abs(speed)
      phase += (2 * Math.PI * pitch * (1 + 3.2 * rate / (2 + rate))) / sampleRate
      const hum = Math.sin(phase)
      const gear = Math.sin(phase * 3 + 0.24 * hum)
      track[i] += weight * level * (hum + (0.28 + load * 0.24) * gear + 0.1 * Math.sin(phase * 6))
    }
  }
}

export function servos(track: Float32Array, axes: NonNullable<FilmScore['axes']>, scale: number) {
  const drives = [motor(track, 92, 0.019), motor(track, 127, 0.015), motor(track, 178, 0.012), motor(track, 213, 0.009)]
  const step = sampleRate / 200
  let previous = axes(0)
  for (let i = 0; i < track.length; i += step) {
    const end = Math.min(i + step, track.length)
    const next = axes(end / scale)
    for (const [j, drive] of drives.entries()) {
      const velocity = ((next[j] - previous[j]) * sampleRate) / (end - i)
      drive(i, end, Math.max(-16, Math.min(16, velocity)))
    }
    previous = next
  }
}

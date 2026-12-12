import type { Shot } from '../contract.ts'
import { lead, tau } from './score.ts'

const notes = [293.665, 369.994, 440, 554.365, 493.883, 369.994, 329.628, 246.942]

export function chimes(track: Float32Array, rate: number, shot: Shot) {
  const length = rate * shot.duration
  const interval = shot.duration / shot.turns
  let seed = shot.seed
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 0) / 4294967296
  function ring(at: number, hz: number, gain: number, decay: number, bend = 0) {
    const start = Math.round(at * rate)
    const n = Math.ceil(rate * decay * 7)
    for (let i = 0; i < n; i++) {
      const t = i / rate
      const phase = tau * (hz * t + bend * (1 - Math.exp(-65 * t)))
      const envelope = Math.min(1, i / 80) * Math.exp(-t / decay)
      track[(start + i) % length] += gain * Math.sin(phase) * envelope
    }
  }
  for (let k = 0; k < shot.turns; k++) {
    const at = (k + lead) * interval
    const note = notes[k % notes.length]
    // Padded thump, then the body and overtones of a struck ceramic key.
    ring(at, 76, 0.34, 0.072, 1.24)
    ring(at, note, 0.26, 0.32, 0.035)
    ring(at, note * 2.011, 0.082, 0.123)
    ring(at, note * 3.987, 0.036, 0.061)
    ring(at + 0.042, note * 1.5, 0.046, 0.27)
    for (let j = 0; j < 9; j++) {
      const start = at + (0.05 + 0.035 * j) * interval
      ring(start, note * (2 + j * 0.125), 0.045, 0.026, 0.11)
    }
    // A cascade of light ticks as the keys separate, with an airy falling tail.
    for (let i = 0; i < 80; i++) {
      ring(
        at + interval * (0.31 + random() * 0.45),
        740 + random() * 3100,
        0.006 + 0.023 * random(),
        0.006 + 0.013 * random(),
        0.35,
      )
    }
    let slow = 0,
      fast = 0
    for (let j = 0; j < rate * interval; j++) {
      const phase = j / (rate * interval)
      const n = random() * 2 - 1
      slow += 0.028 * (n - slow)
      fast += 0.18 * (n - fast)
      const whoosh = Math.sin(Math.PI * phase) ** 2
      track[(Math.round(at * rate) + j) % length] += (fast - slow) * 0.07 * whoosh + slow * 0.21 * whoosh
    }
  }
}

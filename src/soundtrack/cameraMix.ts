import { applyHeadroom, peakBlock } from '../audio/loudness.ts'
import type { CameraGains } from './soundCamera.ts'

// The joints buffer arrives with the servos in one plane and the voice in
// the other. Rewrite it in stereo in place, keeping both on the same fader.
export function cameraMix(sand: AudioBuffer, drawing: AudioBuffer, joints: AudioBuffer, { keys, step }: CameraGains) {
  const sl = sand.getChannelData(0), sr = sand.getChannelData(1)
  const dl = drawing.getChannelData(0), dr = drawing.getChannelData(1)
  const jl = joints.getChannelData(0), jr = joints.getChannelData(1)
  const room = new Float32Array(Math.ceil(sl.length / peakBlock)).fill(1)
  const gain = new Float32Array(6)
  const delta = new Float32Array(6)
  let priority = 0
  for (let start = 0, k = 0; start < sl.length; start += step, k += 6) {
    // Clear space just before a real note. Follow the voice after shot
    // volume and retiming, so muted notes and silent holds cannot duck.
    let peak = 0
    for (let i = start; i < Math.min(jr.length, start + 3 * step); i += 4) peak = Math.max(peak, Math.abs(jr[i]))
    const next = priority + (Math.min(1, peak / 0.011) - priority) * (peak > 0.001 ? 0.62 : 0.09)
    for (let n = 0; n < 6; n++) {
      const level = n < 2 ? 1.85 : n < 4 ? 0.85 : 1
      const duck = n < 2 ? 0.64 : n < 4 ? 0.76 : 0
      gain[n] = keys[k + n] * level * (1 - duck * priority)
      delta[n] = (keys[k + 6 + n] * level * (1 - duck * next) - gain[n]) / step
    }
    priority = next
    for (let i = start, end = Math.min(sl.length, start + step); i < end; i++) {
      // Retain a little of the tray's early reflections under the camera pan.
      const sandLeft = sl[i], markLeft = dl[i], motor = jl[i], voice = jr[i]
      sl[i] = gain[0] * (0.56 * sandLeft + 0.44 * sr[i])
      sr[i] = gain[1] * (0.56 * sr[i] + 0.44 * sandLeft)
      dl[i] = gain[0] * (0.56 * markLeft + 0.44 * dr[i])
      dr[i] = gain[1] * (0.56 * dr[i] + 0.44 * markLeft)
      jl[i] = gain[2] * motor + gain[4] * voice
      jr[i] = gain[3] * motor + gain[5] * voice
      for (let n = 0; n < 6; n++) gain[n] += delta[n]
      // Reserve space even if the listener brings every fader up to full.
      const worst = Math.max(Math.abs(sl[i]) + Math.abs(dl[i]) + Math.abs(jl[i]),
        Math.abs(sr[i]) + Math.abs(dr[i]) + Math.abs(jr[i]))
      if (worst > 0.78) {
        const b = Math.floor(i / peakBlock)
        room[b] = Math.min(room[b], 0.78 / worst)
      }
    }
  }
  if (room.some(g => g < 1)) applyHeadroom([sl, sr, dl, dr, jl, jr], room)
}

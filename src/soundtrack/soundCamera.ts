import { PerspectiveCamera } from 'three'
import { sampleLength, sampleRate } from '../audio/track.ts'
import { aim, inFrame, type View } from '../camera/camera.ts'
import type { Orientation } from '../camera/delivery.ts'
import { left, top, scale } from '../tools/film.ts'
import { clamp, visorZ, type Pivot } from '../robot/pivot.ts'
import type { StoryTime } from '../story/storyTime.ts'

export type SoundCamera = {
  take: (progress: number) => View
  pose: (seconds: number) => Pivot
  orientation?: Orientation
}

// Project the physical sources into the approved Story frame every 10 ms.
// Only stereo gains cross to the worker. Holds, cuts and the final AAC trim
// follow the same screen-to-source mapping as storyTime.audio.
export function cameraGains(
  lens: SoundCamera,
  duration: number,
  timing: StoryTime,
  seconds = timing?.seconds ?? duration,
  trim = 0,
) {
  const camera = new PerspectiveCamera()
  const length = sampleLength(seconds, trim)
  const step = sampleRate / 100
  const keys = new Float32Array((Math.ceil(length / step) + 1) * 6)
  let next = 0
  function place(x: number, y: number, z: number, voice = false) {
    const c = camera.position
    const distance = Math.hypot(c.x - x - left, c.y + y + top, c.z - z) / (scale * 10)
    const gain = clamp((66 / Math.max(20, distance)) ** 1.55, 0.29, 2.1)
    const pan = clamp(((inFrame(camera, x, y, z)?.[0] ?? 0.5) - 0.5) * 1.75, -0.83, 0.83)
    // Keep the notes clear even when Mica retreats to the rack.
    const level = voice ? 1.05 + 0.3 * gain : gain
    keys[next++] = level * Math.sqrt(1 - pan)
    keys[next++] = level * Math.sqrt(1 + pan)
  }
  for (let i = 0; next < keys.length; i += step) {
    const fraction = Math.min(1, i / length)
    const progress = timing ? timing.sourceAt(fraction * timing.seconds) : fraction
    const p = lens.pose(progress * duration)
    aim(camera, lens.take(progress), lens.orientation)
    place(p.x, p.y, 0)
    place(0.68 * p.x + 0.32 * p.ex, 0.68 * p.y + 0.32 * p.ey, 180)
    place(p.x, p.y, visorZ(p), true)
  }
  return { keys, step }
}
export type CameraGains = ReturnType<typeof cameraGains>

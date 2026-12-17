import { PerspectiveCamera } from 'three'
import { aim, gate, inFrame, views, visorInFrame } from './camera.ts'
import type { Orientation } from './delivery.ts'
import { scale } from '../tools/film.ts'
import { clamp, mix, visorZ, type PivotPath } from '../robot/pivot.ts'
import { width, height } from '../sand/sand.ts'
import type { Scout } from '../robot/scout.ts'
import type { Portrait } from '../story/actionCut.ts'
import { hopperAt } from '../robot/hopper.ts'

const cm = scale * 10

// Photograph the existing performance. The eyes lead the wrist on the way
// to the rack and the smile turns toward the lens as the last tool lifts.
export function portrait(
  path: PivotPath,
  scout: (t: number) => Scout,
  name: Portrait,
  from: number,
  to: number,
  orientation: Orientation,
) {
  const n = Math.max(1, Math.min(1800, Math.ceil((to - from) * 30)))
  const poses = Array.from({ length: n + 1 }, (_, i) => {
    const t = mix(from, to, i / n)
    return { ...path.pose(t), scout: scout(t) }
  })
  const heads = poses.map(p => ({
    x: (p.x + p.scout.sway - width / 2) / cm,
    y: (height / 2 - p.y - p.scout.forward) / cm,
    z: visorZ(p) / cm,
  }))
  const camera = new PerspectiveCamera()
  const { across, up } = gate(orientation)
  const rack = name === 'Mica looks'
  const wake = name === 'Mica wakes'
  // One height, lens and side per shot. Let the wrist move in the frame,
  // carrying only the broad motion through the quick approach to the rack.
  const tilt = rack ? 14 : 9
  const pitch = (tilt * Math.PI) / 180
  const lens = 55
  const lowers = rack ? (orientation === 'portrait' ? 5.6 : 2.4) : orientation === 'portrait' ? 3 : 1.25
  const keys = heads.map((_, i) => {
    let x = 0,
      y = 0,
      z = 0
    for (let j = -10; j <= 10; j++) {
      const point = heads[clamp(i + j, 0, n)]
      x += point.x
      y += point.y
      z += point.z
    }
    return { x: x / 21, y: y / 21, z: z / 21 - lowers }
  })
  const angles = wake ? [22, 32, 42, 52] : rack ? [14, 24, 34, 44] : [-18, -9, 0, 9, 18]
  const candidates = angles.map(orbit => {
    const yaw = (orbit * Math.PI) / 180,
      c = Math.cos(yaw),
      s = Math.sin(yaw)
    const sin = Math.sin(pitch),
      cos = Math.cos(pitch)
    const base = { ...views.crane, lens, orbit, tilt, stop: rack ? 9 : 6.3 }
    let distance = rack ? 42 : 27
    // Leave room for both moving ear fins. Work in camera coordinates
    // so the nozzle may leave a face close-up without losing the eyes.
    const offsets = heads.map((h, i) => {
      const key = keys[i]
      const x = h.x - key.x,
        y = h.y - key.y,
        z = h.z - key.z
      const side = x * c + y * s,
        front = x * s - y * c
      const high = z * cos - front * sin,
        near = front * cos + z * sin
      distance = Math.max(
        distance,
        near + ((Math.abs(side) + 3.7) * lens) / (across * 0.9),
        near + ((Math.abs(high) + 3.6) * lens) / (up * 0.9),
      )
      return near
    })
    let score = 0
    const track = keys.map((key, i) => {
      const p = poses[i]
      const v = { ...base, ...key, distance }
      aim(camera, v, orientation)
      const face = visorInFrame(camera, p)!
      const hopper = hopperAt(p, path.head)
      const rim = p.z - Math.min(20, p.z + p.compression) + 232
      // The hopper's rim, not its centre, is what reaches across the face.
      let gap = Infinity
      for (let j = 0; j < 12; j++) {
        const a = (j * Math.PI) / 6
        const at = inFrame(camera, hopper.x + 38 * Math.cos(a), hopper.y + 38 * Math.sin(a), rim)
        if (at) gap = Math.min(gap, Math.hypot(face.x - at[0], (face.y - at[1]) / camera.aspect))
      }
      const overlap = clamp((1.2 - gap / (face.width / 2)) / 0.15)
      const facing = Math.cos(p.scout.yaw - yaw) * (1 - p.scout.viewer) + p.scout.viewer
      score += facing + face.width - 12 * overlap
      // Refocus on the faceplate along the optical axis without moving
      // the camera body. The visor sits just in front of its swivel.
      const pull = offsets[i] + 1
      return {
        ...v,
        x: v.x + pull * s * cos,
        y: v.y - pull * c * cos,
        z: v.z + pull * sin,
        distance: distance - pull,
      }
    })
    return { score, track }
  })
  const { track } = candidates.sort((a, b) => b.score - a.score)[0]
  function view(t: number) {
    const u = clamp((t - from) / (to - from)) * n
    const i = Math.min(n - 1, Math.floor(u))
    const v = { ...track[i] }
    for (const k of ['x', 'y', 'z', 'distance'] as const) v[k] = mix(track[i][k], track[i + 1][k], u - i)
    return v
  }
  return view
}

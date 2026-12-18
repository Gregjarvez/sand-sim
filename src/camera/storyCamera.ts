import { gate, type View } from './camera.ts'
import type { Orientation } from './delivery.ts'
import { scale } from '../tools/film.ts'
import { clamp, ease, mix, shoulder, visorZ, type Clock, type PivotPath } from '../robot/pivot.ts'
import { height, width } from '../sand/sand.ts'
import { followsStory, type Cue } from '../story/story.ts'
import { hopperAt } from '../robot/hopper.ts'

const cm = 10 * scale
const hz = 6
type Bounds = NonNullable<ReturnType<PivotPath['bounds']>>

// Support planes of the camera frustum. Grow each edge for points closer
// to the lens so the raised links get the same clearance as the marks.
function frame(art: View, orientation: Orientation, tilt: number, orbit = art.orbit, aimZ = art.z) {
  const angle = tilt * Math.PI / 180
  const sin = Math.sin(angle), cos = Math.cos(angle)
  const yaw = orbit * Math.PI / 180
  const sy = Math.sin(yaw), cy = Math.cos(yaw)
  const { across, up } = gate(orientation)
  const kx = 0.93 * across / art.lens, ky = 0.93 * up / art.lens
  function empty() {
    return { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity }
  }
  type Edges = ReturnType<typeof empty>
  function include(e: Edges, x: number, y: number, z: number, radius: number) {
    const dx = (x - width / 2) / cm - art.x, dy = (height / 2 - y) / cm - art.y
    const dz = z / cm - aimZ
    const side = dx * cy + dy * sy, away = -dx * sy + dy * cy
    const high = away * sin + dz * cos
    const depth = dz * sin - away * cos
    const rx = radius / cm + kx * depth, ry = radius / cm + ky * depth
    e.left = Math.min(e.left, side - rx)
    e.right = Math.max(e.right, side + rx)
    e.bottom = Math.min(e.bottom, high - ry)
    e.top = Math.max(e.top, high + ry)
  }
  function fit(e: Edges, centre = false, safeLift = 0) {
    const d = Math.max(36, (e.right - e.left) / (2 * kx), (e.top - e.bottom) / (2 * ky))
    // Use any spare room on the long side to keep the sand near centre,
    // lifting slightly in portrait so the artwork clears bottom captions.
    const side = centre ? (e.left + e.right) / 2 : clamp(0, e.right - d * kx, e.left + d * kx)
    const targetHigh = safeLift * d * ky
    const high = centre ? (e.top + e.bottom) / 2 : clamp(targetHigh, e.top - d * ky, e.bottom + d * ky)
    const away = high / sin
    return {
      ...art, orbit, tilt, z: aimZ, distance: d + away * cos,
      x: art.x + side * cy - away * sy, y: art.y + side * sy + away * cy,
    }
  }
  return { empty, include, fit }
}

// Plan on the screen clock, retaining samples between time-lapse frames.
// The same keys drive playback, random seeks, paused acting and export.
export function storyCamera(
  path: PivotPath, clock: Clock, seconds: number, shots: Cue[], art: View,
  box: Bounds, orientation: Orientation, pivot: boolean,
) {
  const rate = seconds / clock.duration
  const count = Math.max(1, Math.ceil(seconds * hz))
  const step = seconds / count
  const lift = path.lifted * rate
  const first = (clock.firstContact + (clock.toolPlan?.exchanges[0]?.end ?? 0)) * rate
  const approval = clamp(path.approval * rate, step, seconds)

  // Work in screen time. An inspection changes our height, while a
  // selected detail also brings the face and its mark closer together.
  const at = (value: number) => Math.round(value / step)
  const attention = new Float64Array(count + 1)
  const detail = new Float64Array(count + 1)
  const wide = new Float64Array(count + 1)
  function accent(track: Float64Array, start: number, end: number, strength: number, reach = 2.8) {
    for (let i = Math.max(0, at(start - reach)); i <= Math.min(count, at(end + reach)); i++) {
      const t = i * step
      const weight = ease(t, start - reach, start) * (1 - ease(t, end, end + reach))
      track[i] = Math.max(track[i], strength * weight)
    }
  }
  const room = pivot ? ease(seconds - approval, 0.7, 3.2) : 1
  for (const shot of shots) {
    const start = shot.start * seconds, end = shot.end * seconds
    if (followsStory(shot)) {
      if (shot.name === 'Detail') accent(detail, start + 0.18, end - 0.35, 1, 0.95)
      else if (shot.name === 'Wide' || shot.name === 'Arm') accent(wide, start + 0.2, end - 0.5, 1, 2.2)
      else if (shot.name === 'Side' || shot.name === 'Low') accent(attention, start + 0.2, end - 0.5, shot.name === 'Low' ? 0.95 : 0.7, 2.2)
    }
    if (!pivot || !path.scout) continue
    for (const beat of shot.acting ?? []) {
      if (beat.gesture === 'bow') continue
      const t = mix(start, end, beat.at / 100)
      accent(attention, t, t + Math.max(0, beat.seconds - beat.pause), beat.gesture === 'inspect' ? 0.72 : 0.45, 2.2)
    }
  }
  if (pivot) {
    accent(attention, 0, first, 1, 3.2)
    // Only dip down for Mica's approval bow when there is enough time
    // afterwards to rise cleanly into the full-frame hero reveal.
    if (room > 0.15) accent(attention, lift, approval, (path.scout ? 0.6 : 0.35) * room, 3.2)
  }

  // Keep the fast parts of a time-lapse in the fit even when the arm
  // crosses the tray between two camera keys.
  const samples = Math.max(count * 3, Math.ceil(approval / rate * 40))
  const poses = Array.from({ length: samples + 1 }, (_, i) => path.pose(approval / rate * i / samples))
  const radius = Math.min(at(1.15), Math.floor(count / 5))
  const window = (radius + 2) * step
  const closeWindow = Math.min(window, 0.72)
  const finish = seconds - Math.min(0.9, Math.max(0, seconds - lift) * 0.2)
  const low = orientation === 'portrait' ? 35 : 30
  const detailLow = orientation === 'portrait' ? 33 : 28
  const cruise = pivot ? 71 : 78
  // Heroic three-quarter orbit during close-ups, angled away from the hopper so
  // the nozzle, active sand grains and Mica's visor read cleanly in silhouette.
  const detailOrbit = pivot ? (poses[0].joint < 0 ? 12 : -12) : 9
  const portraitLift = orientation === 'portrait' ? -0.1 : 0
  const keys = Array.from(attention, (weight, i) => {
    const t = i * step
    const focus = detail[i] * (1 - ease(t, lift - 1.5, lift + 0.3))
    const context = wide[i]
    const closing = room <= 0.15 ? ease(t, Math.max(0, approval - 2.4), approval) : 0
    const baseTilt = mix(cruise, art.tilt, closing)
    const attentiveTilt = mix(baseTilt, low, Math.max(weight, context * 0.35))
    const tilt = mix(attentiveTilt, detailLow, focus)
    // Only a close-up turns. A low look at Mica or the opening stays square
    // to the tray: a few degrees of yaw there reads as a crooked camera.
    const orbit = art.orbit + detailOrbit * focus
    const stop = mix(art.stop, pivot && path.scout ? 4.8 : 4.2, Math.max(focus, weight * 0.55))
    const aimZ = pivot ? mix(art.z, 3.2, focus) : art.z
    const { empty, include, fit } = frame(art, orientation, tilt, orbit, aimZ)
    // Close-ups dive in on the nozzle tip, falling/carved grains and Mica's visor
    // (letting the tall rear hopper step out of the tight frame).
    const closeBounds = empty()
    const cFrom = Math.floor(clamp((t - closeWindow) / approval) * samples)
    const cTo = Math.ceil(clamp((t + closeWindow) / approval) * samples)
    for (let j = cFrom; j <= cTo; j++) {
      const p = poses[j]
      include(closeBounds, p.x, p.y, 0, Math.max(52, p.r))
      if (!pivot) continue
      const rise = Math.max(0, p.z + (p.extension ?? 0) - 42)
      include(closeBounds, p.x, p.y, 85 + p.z, 34)
      const head = path.scout ? visorZ(p, 22) + 52 : 175 + rise
      include(closeBounds, p.x, p.y, head, 78)
    }
    const close = fit(closeBounds, true)
    const bounds = empty()
    const from = Math.floor(clamp((t - window) / approval) * samples)
    const to = Math.ceil(clamp((t + window) / approval) * samples)
    for (let j = from; j <= to; j++) {
      const p = poses[j]
      include(bounds, p.x, p.y, 0, Math.max(56, p.r))
      if (!pivot) continue
      const rise = Math.max(0, p.z + (p.extension ?? 0) - 42)
      const head = path.scout ? visorZ(p, 22) + 52 : 218 + rise
      include(bounds, p.x, p.y, head, 80)
      const tank = hopperAt(p, path.head)
      include(bounds, tank.x, tank.y, 246 + rise, 48)
    }
    // Opening frames Mica closely over the glowing glass edge for an immediate hook.
    const opening = fit(bounds, false, portraitLift)
    // Art-first hero framing: fit the drawing and Mica's active head
    // without pulling far back for the rear shoulder pedestal.
    const artBounds = { ...bounds }
    for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) include(artBounds, x, y, 0, 14)
    const full = fit(artBounds, false, portraitLift)
    const approach = pivot && first > 0 ? 1 - ease(t, first - 1.5, first + 2.4) : 0
    if (pivot && context > 0) {
      include(bounds, shoulder.x, shoulder.y, 12, 120)
      include(bounds, shoulder.x, shoulder.y, 260, 88)
      for (let j = from; j <= to; j++) {
        const p = poses[j]
        include(bounds, p.ex, p.ey, 258 + Math.max(0, p.z - 42), 90)
      }
      for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) include(bounds, x, y, 0, 16)
    }
    const wideView = context > 0 ? fit(bounds, false, portraitLift) : full
    // Allow true macro nozzle close-ups on Detail while keeping Artwork corners
    // cleanly framed right up to the push-in (tilt leads, push follows).
    close.distance = Math.max(close.distance, full.distance * 0.34)
    const push = ease(focus, 0.3, 0.95)
    const view = { ...full, stop, z: aimZ }
    for (const k of ['x', 'y', 'distance'] as const) {
      const base = mix(mix(full[k], wideView[k], context), opening[k], approach)
      view[k] = mix(base, close[k], push)
    }
    return view
  })
  // Average twice to ease into each move. Clamp the endpoints so
  // seeking straight to a camera key gives the same view as playback.
  function smooth(values: View[]) {
    return values.map((v, i) => {
      const result = { ...v }
      for (const k of ['x', 'y', 'z', 'tilt', 'distance', 'orbit', 'stop'] as const) {
        let sum = 0
        for (let j = i - radius; j <= i + radius; j++) sum += values[clamp(j, 0, count)][k]
        result[k] = sum / (2 * radius + 1)
      }
      return result
    })
  }
  const track = smooth(smooth(keys))
  // Always settle on the crisp hero artwork framing once Mica clears.
  const end = { ...art }
  const start = room > 0.15
    ? Math.min(approval, finish - Math.min(4.8, seconds * 0.3))
    : approval
  return (progress: number) => {
    if (progress * seconds >= finish) return { ...end }
    const f = clamp(progress) * count
    const i = Math.min(count - 1, Math.floor(f))
    const reveal = ease(progress * seconds, start, finish)
    const view = { ...art }
    for (const k of ['x', 'y', 'z', 'tilt', 'distance', 'orbit', 'stop'] as const)
      view[k] = mix(mix(track[i][k], track[i + 1][k], f - i), end[k], reveal)
    return view
  }
}

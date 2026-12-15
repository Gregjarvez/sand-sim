import { gate, type View } from './camera.ts'
import type { Orientation } from './delivery.ts'
import { hopperReach } from './dispenser.ts'
import { scale } from './film.ts'
import { clamp, ease, mix, shoulder, visorZ, type Clock, type PivotPath } from './pivot.ts'
import { height, width } from './sand.ts'
import { followsStory, type Cue } from './story.ts'

const cm = 10 * scale
const hz = 6
type Bounds = NonNullable<ReturnType<PivotPath['bounds']>>

// Support planes of the camera frustum. Grow each edge for points closer
// to the lens so the raised links get the same clearance as the marks.
function frame(art: View, orientation: Orientation, tilt: number) {
  const angle = tilt * Math.PI / 180
  const sin = Math.sin(angle), cos = Math.cos(angle)
  const { across, up } = gate(orientation)
  const kx = 0.95 * across / art.lens, ky = 0.95 * up / art.lens
  const along = art.orbit === 90
  function empty() {
    return { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity }
  }
  type Edges = ReturnType<typeof empty>
  function include(e: Edges, x: number, y: number, z: number, radius: number) {
    const dx = (x - width / 2) / cm - art.x, dy = (height / 2 - y) / cm - art.y
    const side = along ? dy : dx, away = along ? -dx : dy
    const high = away * sin + z / cm * cos
    const depth = z / cm * sin - away * cos
    const rx = radius / cm + kx * depth, ry = radius / cm + ky * depth
    e.left = Math.min(e.left, side - rx)
    e.right = Math.max(e.right, side + rx)
    e.bottom = Math.min(e.bottom, high - ry)
    e.top = Math.max(e.top, high + ry)
  }
  function fit(e: Edges, centre = false) {
    const d = Math.max(38, (e.right - e.left) / (2 * kx), (e.top - e.bottom) / (2 * ky))
    // Use any spare room on the long side to keep the sand near centre.
    const side = centre ? (e.left + e.right) / 2 : clamp(0, e.right - d * kx, e.left + d * kx)
    const high = centre ? (e.top + e.bottom) / 2 : clamp(0, e.top - d * ky, e.bottom + d * ky)
    const away = high / sin
    return {
      ...art, tilt, distance: d + away * cos,
      x: art.x + (along ? -away : side), y: art.y + (along ? side : away),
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
  function accent(track: Float64Array, start: number, end: number, strength: number) {
    const reach = 3.4
    for (let i = Math.max(0, at(start - reach)); i <= Math.min(count, at(end + reach)); i++) {
      const t = i * step
      const weight = ease(t, start - reach, start) * (1 - ease(t, end, end + reach))
      track[i] = Math.max(track[i], strength * weight)
    }
  }
  for (const shot of shots) {
    const start = shot.start * seconds, end = shot.end * seconds
    if (shot.name === 'Detail' && followsStory(shot)) accent(detail, start + 0.3, end - 1, 1)
    if (!pivot || !path.scout) continue
    for (const beat of shot.acting ?? []) {
      if (beat.gesture === 'bow') continue
      const t = mix(start, end, beat.at / 100)
      accent(attention, t, t + Math.max(0, beat.seconds - beat.pause), beat.gesture === 'inspect' ? 0.65 : 0.42)
    }
  }
  if (pivot) {
    accent(attention, 0, first, 1)
    accent(attention, lift, approval, path.scout ? 0.65 : 0.35)
  }

  // Keep the fast parts of a time-lapse in the fit even when the arm
  // crosses the tray between two camera keys.
  const samples = Math.max(count * 3, Math.ceil(approval / rate * 40))
  const poses = Array.from({ length: samples + 1 }, (_, i) => path.pose(approval / rate * i / samples))
  const radius = Math.min(at(1.15), Math.floor(count / 5))
  const window = (radius + 2) * step
  // In a fast export Mica can go from bow to parked in a fraction of
  // a second. Keep the last composition shared when there's no time to
  // move in on the artwork alone.
  const room = pivot ? ease(seconds - approval, 0.7, 3.8) : 1
  const finish = seconds - Math.min(0.9, Math.max(0, seconds - lift) * 0.2)
  const low = orientation === 'portrait' ? 39 : 30
  const wheel = path.head === 'wheel'
  const keys = Array.from(attention, (weight, i) => {
    const t = i * step
    const focus = detail[i] * (1 - ease(t, lift - 1.8, lift + 0.4))
    const tilt = pivot ? mix(59, low, Math.max(weight, focus * 0.88)) : 70 - 14 * focus
    const { empty, include, fit } = frame(art, orientation, tilt)
    const bounds = empty()
    const from = Math.floor(clamp((t - window) / approval) * samples)
    const to = Math.ceil(clamp((t + window) / approval) * samples)
    for (let j = from; j <= to; j++) {
      const p = poses[j]
      include(bounds, p.x, p.y, 0, Math.max(48, p.r))
      if (!pivot) continue
      const rise = Math.max(0, p.z + (p.extension ?? 0) - 42)
      const head = path.scout ? visorZ(p, 22) + 52 : 218 + rise
      include(bounds, p.x, p.y, head, 80)
      include(bounds, p.x + (wheel ? hopperReach : -hopperReach), p.y + (wheel ? 0 : 17), 246 + rise, 48)
    }
    const close = fit(bounds, true)
    if (pivot) {
      include(bounds, shoulder.x, shoulder.y, 12, 120)
      include(bounds, shoulder.x, shoulder.y, 260, 88)
      for (let j = from; j <= to; j++) {
        const p = poses[j]
        include(bounds, p.ex, p.ey, 258 + Math.max(0, p.z - 42), 90)
      }
    }
    // Open with Mica and the rack. Make room for the whole drawing as
    // the first line starts, then hold that context through tool changes.
    const opening = fit(bounds, orientation === 'landscape')
    for (const x of [box.x0, box.x1]) for (const y of [box.y0, box.y1]) include(bounds, x, y, 0, 16)
    const full = fit(bounds)
    const approach = pivot && first > 0 ? 1 - ease(t, first - 1.5, first + 1.8) : 0
    close.distance = Math.max(close.distance, full.distance * 0.59)
    for (const k of ['x', 'y', 'distance'] as const)
      full[k] = mix(mix(full[k], opening[k], approach), close[k], focus)
    return full
  })
  // Average twice to ease into each move. Clamp the endpoints so
  // seeking straight to a camera key gives the same view as playback.
  function smooth(values: View[]) {
    return values.map((v, i) => {
      const result = { ...v }
      for (const k of ['x', 'y', 'tilt', 'distance'] as const) {
        let sum = 0
        for (let j = i - radius; j <= i + radius; j++) sum += values[clamp(j, 0, count)][k]
        result[k] = sum / (2 * radius + 1)
      }
      return result
    })
  }
  const track = smooth(smooth(keys))
  const end = { ...art }
  for (const k of ['x', 'y', 'tilt', 'distance'] as const) end[k] = mix(keys[count][k], art[k], room)
  const start = Math.min(approval, finish - Math.min(4.8, seconds * 0.3))
  return (progress: number) => {
    if (progress * seconds >= finish) return { ...end }
    const f = clamp(progress) * count
    const i = Math.min(count - 1, Math.floor(f))
    const reveal = ease(progress * seconds, start, finish)
    const view = { ...art }
    for (const k of ['x', 'y', 'tilt', 'distance'] as const)
      view[k] = mix(mix(track[i][k], track[i + 1][k], f - i), end[k], reveal)
    return view
  }
}

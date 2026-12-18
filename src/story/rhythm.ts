import { hasChapters, preparation, preparing } from './actionCut.ts'
import { clamp, ease, mix, type Clock, type PivotPath } from '../robot/pivot.ts'
import type { SandChange } from './sandChange.ts'
import type { Scout } from '../robot/scout.ts'
import type { Cue } from './story.ts'

const pulse = (x: number, centre: number, width: number) => Math.exp(-(((x - centre) / width) ** 2))

function smooth(values: number[], radius: number) {
  return values.map((_, i) => {
    let sum = 0
    for (let j = -radius; j <= radius; j++)
      sum += values[clamp(i + j, 0, values.length - 1)] * (radius + 1 - Math.abs(j))
    return sum / (radius + 1) ** 2
  })
}

// A stylus can uncover new glass while repeating the same figure. Count
// complete turns of similar length and duration within a single stroke.
function turns(samples: PivotPath['samples'], first: number, dt: number, count: number) {
  const out = []
  let cursor = 0, angle = 0, distance = 0, start = 0, repeats = 0
  let prior: { length: number; seconds: number } | undefined
  for (let i = 0; i < count; i++) {
    while (cursor < samples.length && samples[cursor].t + first <= dt * i) {
      const p = samples[cursor], prev = samples[cursor - 1]
      cursor++
      if (p.start || !prev || p.action) {
        angle = distance = repeats = 0
        prior = undefined
        start = p.t
        continue
      }
      distance += Math.hypot(p.x - prev.x, p.y - prev.y)
      const turn = p.heading - prev.heading
      angle += Math.atan2(Math.sin(turn), Math.cos(turn))
      if (Math.abs(angle) >= Math.PI * 2) {
        const seconds = p.t - start
        const similar = prior && Math.abs(prior.length - distance) < 0.24 * distance &&
          Math.abs(prior.seconds - seconds) < 0.25 * seconds
        repeats = similar ? repeats + 1 : 0
        prior = { length: distance, seconds }
        distance = 0
        angle -= Math.sign(angle) * Math.PI * 2
        start = p.t
      }
    }
    out.push(clamp(repeats / 3))
  }
  return smooth(out, 9)
}

// Bake the responses in source order. A seek or export can then sample
// any pose without advancing either Mica's state or the grain simulation.
export function storyRhythm(scan: SandChange, path: PivotPath, clock: Clock, shots: Cue[]) {
  const { duration, firstContact } = clock
  const { samples, approval } = path
  const { dt } = scan
  const linked = hasChapters(shots)
  const amount = smooth(scan.amount, 3)
  const fresh = smooth(scan.fresh, 3)
  const cleared = smooth(scan.cleared, 3)
  const maximum = amount.reduce((a, b) => Math.max(a, b), 1)
  const changes = (i: number) => amount[clamp(i, 0, amount.length - 1)]
  const repetition = turns(samples, firstContact, dt, amount.length)
  const final = scan.amount.findLastIndex(value => value > 50)
  const last = final < 0 ? path.lastContact : final * dt
  const starts = samples.filter(p => p.start).map(p => firstContact + p.t - 0.18)
  const beds = preparation(path, clock)
  let start = 0, index = 0
  let interest = 0.78, focus = 0, joy = 0
  const follow = (x: number, y: number, rise: number, fall: number) =>
    mix(x, y, 1 - Math.exp(-dt / (x < y ? rise : fall)))

  const keys = amount.map((area, i) => {
    const t = i * dt
    while (index + 1 < shots.length && t >= shots[index].end * duration) index++
    while (start + 1 < starts.length && t > (starts[start] + starts[start + 1]) / 2) start++
    const { name, insert, adaptive } = shots[index]
    const detail = name === 'Detail'
    const work = clamp(area / 120)
    const newEdge = fresh[i] / Math.max(area, 1)
    const lift = cleared[i] / Math.max(area, 1)
    const change = clamp(0.7 * Math.sqrt(area / maximum) + 0.45 * newEdge + 0.25 * lift)
    const anticipation = clamp(changes(i + 7) / 160) * (1 - work)
    const jolt = clamp((area - changes(i - 4)) / (maximum * 0.52))
    const ready = starts.length ? pulse(t, starts[start], 0.24) : 0
    const wake = insert === 'Mica wakes', lock = insert === 'Tool lock'
    const fine = insert === 'Fine line' || insert === 'Carve'
    const done = ease(t, last - 0.08, last + 0.24)
    const curious = Math.max(wake ? 0.97 : 0, insert === 'Mica looks' ? 0.86 : 0, jolt, anticipation,
      ready * 0.64, lock ? 0.58 : 0)
    const concentrating = Math.max(work * (fine ? 1 : 0.78), work * lift, ready * 0.76, anticipation * 0.5)
    interest = follow(interest, curious * (1 - done), 0.09, 0.74)
    focus = follow(focus, concentrating * (1 - done), 0.14, 0.76)
    joy = follow(joy, done * (1 - ease(t, approval + 0.75, approval + 1.7)), 0.28, 0.67)

    // Linger on new edges and cleared glass. Only a bed being laid, seen
    // on the whole drawing, plays faster than life. Travel, tool changes
    // and the hand on the sand keep their real pace.
    let speed = 1
    if (adaptive && t >= firstContact && name !== 'Reveal') {
      if (name === 'Mica') speed = wake ? 0.83 : 0.94
      else if (lock) speed = 0.89
      else if (!detail && beds.some(b => t >= b.begin && t < b.finish)) speed = preparing
      else if (!work && !detail) speed = 1
      else {
        const tactile = insert === 'Cleanup' || insert === 'Fine line'
        speed = clamp(2.08 - 1.82 * change - (tactile ? 0.49 : 0) - 0.48 * pulse(t, last - 0.2, 0.4), 0.53, 2.1)
        if (insert === 'Fine line') speed = Math.min(speed, 0.94)
        const repeat = repetition[i] * (1 - ease(t, last - 2.1, last - 0.62))
        speed = mix(speed, detail ? 0.93 : 1.95, repeat)
        // Give a compact pass time to read even when the wrist is moving fast.
        if (linked && detail && insert) {
          const length = (shots[index].end - shots[index].start) * duration
          speed = Math.min(speed, clamp(length / 1.85, 0.53, 1.35))
        }
        // Linger, but never hurry the hand while it touches the sand.
        speed = Math.min(speed, 1)
      }
    }
    return { speed, interest, focus, joy, jolt, ready }
  })

  function pose(base: Scout, t: number, shot: Cue): Scout {
    const k = clamp(t / dt, 0, keys.length - 1)
    const i = Math.floor(k), a = keys[i], b = keys[i + 1] ?? a
    const blend = (key: keyof typeof a) => mix(a[key], b[key], k - i)
    const interest = blend('interest'), focus = blend('focus'), joy = blend('joy')
    const jolt = blend('jolt'), ready = blend('ready')
    const u = clamp((t / duration - shot.start) / (shot.end - shot.start))
    const looking = shot.insert === 'Mica looks'
    const greeting = looking || shot.insert === 'Mica wakes' ? ease(u, 0.01, 0.24) * (1 - ease(u, 0.77, 1)) : 0
    const acknowledge = shot.insert === 'Mica smiles'
      ? ease(t, approval - 0.26, approval + 0.03) * (1 - ease(t, approval + 0.78, approval + 1.08)) : 0
    const turn = greeting * 0.97
    const blink = looking ? pulse(u, 0.46, 0.045) : 0
    const nod = pulse(t, approval - 0.14, 0.16)
    const p = { ...base }
    p.viewer = mix(p.viewer, 1, Math.max(turn, acknowledge))
    p.ears = clamp(p.ears + 0.34 * focus - 0.38 * interest - 0.28 * jolt - 0.27 * joy, 0.03, 1.16)
    p.asymmetry += interest * 0.36
    p.pitch = mix(p.pitch - 0.14 * focus + 0.19 * jolt - 0.31 * nod, 0.08, turn)
    p.tilt += 0.22 * interest - 0.11 * focus + 0.08 * ready + turn * 0.23 * Math.sin(2 * Math.PI * u)
    p.gaze = mix(p.gaze, 0, turn)
    p.down = mix(p.down + focus * 3, 0, turn)
    p.open = clamp(p.open * (1 - 0.42 * focus + 0.3 * interest + 0.27 * jolt) *
      (1 - 0.87 * blink) * (1 - 0.57 * nod), 0.08, 1.42)
    p.forward += 6 * focus - 8 * jolt + 4 * interest
    p.sway += 4 * interest - 3 * focus + 4 * acknowledge * Math.sin(9 * (t - approval))
    p.lift += 6 * jolt + 4 * turn + acknowledge * 3 * Math.sin((t - approval) * 12)
    p.smile = base.smile || (joy > 0.68 && acknowledge > 0.58)
    return p
  }

  const pace = { rates: smooth(keys.map(key => key.speed), 5), approval }
  return { pace, pose, reveals: scan.reveals }
}

export type Rhythm = ReturnType<typeof storyRhythm>

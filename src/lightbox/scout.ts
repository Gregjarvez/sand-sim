import { ease } from './pivot.ts'

export const reactions = {
  auto: 'Automatic',
  curious: 'Curious tilt',
  focus: 'Concentrate',
  surprise: 'Startled perk',
  celebrate: 'Smile and bounce',
  sleepy: 'Sleepy eyes',
  blink: 'Double blink',
  nod: 'Nod',
} as const
export type Reaction = keyof typeof reactions

// Absolute film time keeps each reaction reproducible on seeks and camera cuts.
export function scoutAt(time: number, finish: number, clicks: number[], firstContact: number) {
  const pulse = (age: number, width: number) => Math.exp(-((age / width) ** 2))
  const age = time - finish
  const happy = ease(age, 0, 0.12) * (1 - ease(age, 1.05, 1.45))
  const bounce = pulse(age - 0.18, 0.1) + 0.64 * pulse(age - 0.46, 0.11)
  const awake = ease(time, 0.04, 0.28)
  const curious = 1 - ease(time, 0.7, 1.35)
  // Mechanical clicks are sorted and relative to first contact.
  const t = time - firstContact
  let lo = 0, hi = clicks.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (clicks[mid] < t - 0.25) lo = mid + 1
    else hi = mid
  }
  const click = pulse(t - (clicks[lo] ?? Infinity), 0.14) * (1 - happy)
  const blink = pulse((time + 0.84) % 3.1 - 1.55, 0.064)
  const focus = (1 - curious) * (1 - happy) * (1 - click)
  return {
    pitch: 0, sway: 0, asymmetry: 0,
    smile: happy > 0.45,
    open: 0.13 + awake * (1 - blink) * (0.9 - 0.38 * focus + 0.36 * click),
    gaze: 7 * curious * Math.sin(time * 5) + 2 * focus * Math.sin(time * 2),
    down: 5 * focus - 3 * click,
    tilt: 0.19 * curious * Math.sin(time * 5) + 0.22 * click - 0.16 * happy,
    ears: 0.68 - 0.46 * happy - 0.54 * click + 0.21 * curious * Math.sin(time * 10) - 0.16 * bounce,
    lift: 22 * bounce + 8 * click,
  }
}
export type Scout = ReturnType<typeof scoutAt>

// The first beat runs once, even on a long hold. Short cuts compress it
// to fit. A small ease at each end returns control to the automatic pose.
export function perform(base: Scout, reaction: Reaction, elapsed: number, seconds: number): Scout {
  if (reaction === 'auto' || seconds <= 0) return base
  const t = elapsed / Math.min(1, seconds)
  const pulse = (at: number, width: number) => Math.exp(-(((t - at) / width) ** 2))
  const beat = pulse(0.24, 0.11) + 0.64 * pulse(0.55, 0.12)
  let weight = ease(t, 0, 0.13) * ease((seconds - elapsed) / Math.min(1, seconds), 0, 0.15)
  const face = { smile: false, open: 1, gaze: 0, down: 0, tilt: 0, ears: 0.6, lift: 0 }
  switch (reaction) {
    case 'curious':
      face.tilt = 0.24 * Math.cos(t * 4)
      face.gaze = 8 * Math.sin(t * 4)
      face.ears = 0.36 + 0.18 * Math.sin(t * 7)
      break
    case 'focus':
      face.open = 0.48
      face.down = 6
      face.ears = 0.86
      break
    case 'sleepy':
      face.open = 0.22 + 0.1 * Math.cos(t * 4)
      face.tilt = -0.17
      face.down = 4
      face.ears = 1.1
      break
    case 'surprise':
      face.open = 1.42
      face.ears = 0.08
      face.lift = 15 * pulse(0.27, 0.14)
      face.tilt = 0.14
      weight *= 1 - ease(t, 0.6, 1)
      break
    case 'celebrate':
      face.smile = true
      face.ears = 0.24 - 0.14 * beat
      face.lift = 22 * beat
      face.tilt = -0.16 + 0.1 * beat
      weight *= 1 - ease(t, 1, 1.4)
      break
    case 'blink':
      face.open = 1 - 0.94 * (pulse(0.26, 0.073) + pulse(0.54, 0.073))
      weight *= 1 - ease(t, 0.67, 0.95)
      break
    case 'nod':
      face.lift = 13 * (pulse(0.19, 0.12) + pulse(0.65, 0.13))
      face.down = 8 * pulse(0.42, 0.14)
      face.open = 1 - 0.72 * pulse(0.42, 0.12)
      weight *= 1 - ease(t, 0.72, 1)
      break
  }
  const result = { ...base, smile: weight > 0.5 ? face.smile : base.smile }
  for (const key of ['open', 'gaze', 'down', 'tilt', 'ears', 'lift'] as const)
    result[key] += (face[key] - base[key]) * weight
  return result
}

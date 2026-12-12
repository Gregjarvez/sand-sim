import type { Shot } from './contract.ts'

const tau = Math.PI * 2

/** Position and tooth axis in tray radii. Negative time leads into the first frame. */
export function pose(shot: Shot, seconds: number) {
  const { turns, motion, teeth, duration } = shot
  const u = (seconds + .75) / (duration + .75)
  const phase = u * turns * tau
  const a = phase - 1.1
  const radius = teeth === 1 ? .062 : .027
  const pitch = motion === 'orbit' ? .127 : .077
  const reach = 1 - (teeth - 1) * pitch / 2 - radius - .035
  let x: number, y: number, angle: number
  switch (motion) {
    case 'wave': {
      // Meander down a bed, turning the comb normal to the path.
      const t = u * 2 - 1
      const envelope = Math.sqrt(1 - .78 * t * t)
      x = reach * .76 * Math.sin(phase) * envelope
      y = reach * .87 * t
      const dx = .76 * (Math.cos(phase) * tau * turns * envelope - 1.56 * t * Math.sin(phase) / envelope)
      angle = Math.atan2(1.74, dx) - Math.PI / 2
      break
    }
    case 'bloom': {
      // Interlacing petals with the tool rotating smoothly through the centre.
      const b = u * tau
      const c = b - phase
      x = reach * (.54 * Math.cos(b) + .46 * Math.cos(c))
      y = reach * (.54 * Math.sin(b) + .46 * Math.sin(c))
      angle = c
      break
    }
    case 'spiral':
    case 'orbit': {
      const r = motion === 'spiral' ? reach * (1 - .92 * u) : .52 + .022 * Math.sin(phase * 5)
      x = r * Math.cos(a)
      y = r * Math.sin(a)
      angle = a
    }
  }
  return { x, y, angle, pitch, radius }
}

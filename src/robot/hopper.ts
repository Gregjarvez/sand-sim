import { hopperReach, type Head } from '../tools/dispenser.ts'
import { ease, shoulder, type Pivot } from './pivot.ts'

// The hopper hangs on the side of the wrist away from the elbow, so the
// forearm never sweeps through it. On the way past the column it swings
// around the spindle, towards the viewer. Its place depends on the pose
// alone, so the cameras and both drawings of the arm agree.
export function hopperAt(p: Pick<Pivot, 'x' | 'y'> & Partial<Pick<Pivot, 'joint'>>, head: Head = 'sleeve') {
  const side = (p.joint ?? -1) < 0 ? -1 : 1
  const x = side * hopperReach,
    y = head === 'wheel' ? 0 : 17
  const near = Math.hypot(p.x + x - shoulder.x, p.y + y - shoulder.y)
  const turn = side * 0.72 * (1 - ease(near, 70, 175))
  const c = Math.cos(turn),
    s = Math.sin(turn)
  return { side, turn, x: p.x + x * c - y * s, y: p.y + x * s + y * c }
}

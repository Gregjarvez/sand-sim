import { Box3, type Object3D } from 'three'
import { bowl, shiftDown, frameWidth } from '../tools/film.ts'
import { supplyOffset } from '../robot/pivot.ts'

// Where the loose objects stand around the tray. The arm needs room to fold
// into the space between the glass and the objects on the far side, so it
// has its own arrangement. Positions are in the world frame, y away.
export type Objects = { corner: Object3D; supply: Object3D; foliage: Object3D }
export function arrange({ corner, supply, foliage }: Objects, pivot: boolean) {
  // Move the flame and its light together. The rails need less room: just
  // enough for the stowed blade to pass in front.
  corner.position.set(pivot ? -104 : 0, pivot ? 192 : 50, 0)
  supply.position.set(bowl.x + (pivot ? supplyOffset.x : 0), -bowl.y - (pivot ? supplyOffset.y : 0), 0)
  // The sprig lies behind the tool rack rather than across it.
  foliage.position.set(frameWidth, -shiftDown + (pivot ? 134 : 0), 0)
}

// An imported object can be any shape. One that fits under the links stands
// with the other props. A taller one goes to the right, beyond the reach of
// either elbow and the end of the bridge's travel. `model` is inside `corner`.
export const headroom = { pivot: 100, bridge: 180 }
const beyond = { x: 1704, y: -290 }
const heights = new WeakMap<Object3D, number>()
export function standModel(model: Object3D, corner: Object3D, pivot: boolean) {
  let tall = heights.get(model)
  if (tall === undefined) {
    const { min, max } = new Box3().setFromObject(model, true)
    heights.set(model, (tall = max.z - min.z))
    model.userData.home = model.position.clone()
  }
  model.position.copy(model.userData.home)
  if (tall > (pivot ? headroom.pivot : headroom.bridge))
    model.position.set(beyond.x - corner.position.x, beyond.y - corner.position.y, 0)
}

import { Float32BufferAttribute, RingGeometry, Vector3 } from 'three'

// A short scooping stroke compresses a bank on the far side and draws
// three shallow furrows towards the near rim. Coordinates are bowl-local.
export function mound(x: number, y: number, removed: number) {
  const r = Math.hypot(x, y) / 131
  const along = 0.57 * x - 0.82 * y
  const across = 0.82 * x + 0.57 * y
  const d = Math.hypot(across / 69, (along - 7) / 91) + 0.018 * Math.sin(x * 0.2 + y * 0.04)
  const bank = 6 * Math.exp(-((d - 0.98) ** 2) * 49)
  const scoop = 36 * Math.max(0, 1 - d * d) ** 1.45
  const fingers = 1.5 * Math.sin(0.23 * across + 0.032 * along - 0.001 * along ** 2) * Math.exp(-1.7 * d * d)
  const ripple =
    2.25 * Math.sin(0.061 * x - 0.038 * y + Math.sin(y / 31)) +
    1.5 * Math.cos(0.11 * x + 0.04 * y + 1.7 * Math.sin(y / 19)) +
    0.8 * Math.cos(y * 0.17 - x * 0.08 + Math.sin(x / 14))
  return 53 + 22 * (1 - r * r) + ripple + removed * (bank - scoop + fingers)
}

// The visible mound and the hand depth pass share the same surface.
export function bowlSurface() {
  const geometry = new RingGeometry(0, 132, 160, 55)
  const pos = geometry.attributes.position
  // The two terrain states share UVs. Morph both position and slope so
  // the side light tracks the changing hollow on every seek.
  for (const removed of [0, 1]) {
    const p = pos.clone()
    const normal = geometry.attributes.normal.clone()
    const n = new Vector3()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i)
      p.setZ(i, mound(x, y, removed))
      n.set(
        mound(x - 1, y, removed) - mound(x + 1, y, removed),
        mound(x, y - 1, removed) - mound(x, y + 1, removed),
        2,
      ).normalize()
      normal.setXYZ(i, n.x, n.y, n.z)
    }
    if (removed) {
      geometry.morphAttributes.position = [p]
      geometry.morphAttributes.normal = [normal]
    } else {
      geometry.setAttribute('position', p)
      geometry.setAttribute('normal', normal)
    }
  }
  const color = []
  for (let i = 0; i < pos.count; i++) {
    const edge = Math.hypot(pos.getX(i), pos.getY(i)) / 132
    const occlusion = 1 - 0.84 * edge ** 6
    color.push(occlusion, occlusion, occlusion)
  }
  geometry.setAttribute('color', new Float32BufferAttribute(color, 3))
  return geometry
}

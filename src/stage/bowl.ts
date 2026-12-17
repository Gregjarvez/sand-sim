import { Float32BufferAttribute, RingGeometry, Vector3, type Mesh } from 'three'

const stages = 6
const clamp = (x: number) => Math.max(0, Math.min(1, x))

// A short scooping stroke compresses a bank on the far side and draws
// three shallow furrows towards the near rim. Coordinates are bowl-local.
export function mound(x: number, y: number, progress: number) {
  const r = Math.hypot(x, y) / 131
  const along = 0.57 * x - 0.82 * y
  const across = 0.82 * x + 0.57 * y
  const d = Math.hypot(across / 69, (along - 7) / 91) + 0.018 * Math.sin(x * 0.2 + y * 0.04)
  const cut = Math.min(1, progress * 1.5)
  const steep = 1 - clamp(3 * progress - 2)
  const ridge = 0.98 - 0.13 * steep
  const bank = (6 + 7 * steep) * Math.exp(-((d - ridge) ** 2) * 49)
  const scoop = (36 + 9 * steep) * Math.max(0, 1 - d * d) ** 1.45
  const fingers =
    (1.5 + 2 * steep) * Math.sin(0.23 * across + 0.032 * along - 0.001 * along ** 2) * Math.exp(-1.7 * d * d)
  const ripple =
    2.25 * Math.sin(0.061 * x - 0.038 * y + Math.sin(y / 31)) +
    1.5 * Math.cos(0.11 * x + 0.04 * y + 1.7 * Math.sin(y / 19)) +
    0.8 * Math.cos(y * 0.17 - x * 0.08 + Math.sin(x / 14))
  const lip = 23 * cut * (1 - cut) * Math.exp(-(((along + 75 - 130 * cut) / 25) ** 2 + (across / 65) ** 2))
  return 53 + 22 * (1 - r * r) + ripple + lip + cut * (bank - scoop + fingers)
}

// The fingers sweep the surface along their path. Then the loose grains
// on the exposed bank slide down into the hollow at slightly different rates.
export function slide(x: number, y: number, progress: number, salt = 0.5) {
  const radius = Math.hypot(x, y)
  const edge = Math.max(0, 1 - (radius / 131) ** 2) ** 2
  const dig = clamp(1.5 * progress)
  const delay = 0.29 * salt + 0.16 * Math.sin(0.074 * x + 0.052 * y)
  const t = clamp((progress * 3 - 1.85 - delay) / 0.69)
  const roll = t * t * (3 - 2 * t)
  const drift = (0.17 + 0.31 * salt) * roll * edge
  const push = edge * dig * (16 - 4 * roll)
  return { x: 0.57 * push - x * drift, y: -0.82 * push - y * drift, hop: 13 * edge * t * (1 - t) * salt }
}

export function shapeBowl(mesh: Mesh, progress: number) {
  const weights = mesh.morphTargetInfluences!
  const t = progress * stages
  for (let i = 0; i < stages; i++) weights[i] = Math.max(0, 1 - Math.abs(t - i - 1))
}

// The visible mound and the hand's depth pass use the same surface.
export function bowlSurface(small = false) {
  const geometry = new RingGeometry(0, 132, small ? 64 : 144, small ? 20 : 48)
  const pos = geometry.attributes.position
  geometry.morphAttributes.position = []
  geometry.morphAttributes.normal = []
  for (let stage = 0; stage <= stages; stage++) {
    const progress = stage / stages
    const p = pos.clone()
    const normal = geometry.attributes.normal.clone()
    const n = new Vector3()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i)
      p.setZ(i, mound(x, y, progress))
      n.set(
        mound(x - 1, y, progress) - mound(x + 1, y, progress),
        mound(x, y - 1, progress) - mound(x, y + 1, progress),
        2,
      ).normalize()
      normal.setXYZ(i, n.x, n.y, n.z)
    }
    if (stage) {
      geometry.morphAttributes.position.push(p)
      geometry.morphAttributes.normal.push(normal)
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

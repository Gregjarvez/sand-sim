import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Shot } from '../contract.ts'
import { altitude, pitch, radius, smooth, tau } from './score.ts'

const rows = 9
const step = 0.312
const thickness = 0.46
const tiers = 4
const pose = new T.Object3D()
const tint = new T.Color()
const pearl = new T.Color('#fff3df')
const axisY = new T.Vector3(0, 1, 0)

// Bend a filleted key onto an annulus, preserving the rounded top edges
// and tapering the sides so adjacent keys fit together at rest.
function makeKey(r: number, n: number) {
  const g = new RoundedBoxGeometry((tau * r) / n - 0.018, thickness, step - 0.014, 2, 0.046)
  const { position, normal } = g.attributes
  const colors = []
  for (let i = 0; i < position.count; i++) {
    const a = position.getX(i) / r
    const h = position.getY(i)
    const z = position.getZ(i) + r
    const x = normal.getX(i),
      nz = normal.getZ(i)
    const sin = Math.sin(a),
      cos = Math.cos(a)
    position.setXYZ(i, z * sin, h, z * cos - r)
    normal.setXYZ(i, x * cos + nz * sin, normal.getY(i), nz * cos - x * sin)
    // Recessed lower faces receive much less of the overhead fill.
    const value = 0.3 + 0.7 * smooth((h + 0.21) / 0.42)
    colors.push(value, value, value)
  }
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  return g
}

export function iris(scene: T.Scene) {
  const enamel = new T.MeshStandardMaterial({ roughness: 0.29, metalness: 0.19, vertexColors: true })
  const gold = new T.MeshStandardMaterial({ roughness: 0.285, metalness: 0.85, vertexColors: true })
  const rings = Array.from({ length: rows }, (_, i) => {
    const r = 0.21 + i * step
    const count = 4 + i * 6
    const keys = new T.InstancedMesh(makeKey(r, count), i === 0 || i === rows - 1 ? gold : enamel, tiers * count)
    keys.instanceMatrix.setUsage(T.DynamicDrawUsage)
    keys.castShadow = keys.receiveShadow = true
    keys.frustumCulled = false
    scene.add(keys)
    return { r, count, keys }
  })
  const base = new T.Color(),
    accent = new T.Color(),
    glaze = new T.Color()
  const brass = new T.Color('#f5b863')
  function animate(shot: Shot, t: number, level: number) {
    base.set(shot.sand)
    accent.set(shot.accent)
    const index = Math.floor(t)
    for (const [row, { r, count, keys }] of rings.entries()) {
      const u = row / (rows - 1)
      let slot = 0
      for (let j = index; j <= index + 3; j++) {
        const age = t - j
        const stage = ((j % shot.turns) + shot.turns) % shot.turns
        const ph = (tau * stage) / shot.turns + shot.seed * 0.013
        const rest = -j * pitch - level
        if (rest < -14.5) continue
        // Each landing has a distinct glaze and a traveling lighter band.
        glaze.copy(base).offsetHSL(0.087 * Math.sin(ph) * shot.mix, 0, 0)
        const gap = altitude(t) + j * pitch - radius
        const d = age - u * 0.285
        const shock =
          smooth(d / 0.045) *
          (-0.68 * Math.exp(-(((d - 0.056) / 0.055) ** 2)) + 0.53 * Math.exp(-(((d - 0.175) / 0.082) ** 2)))
        const wave = shock * (1 - 0.43 * u) * (0.58 + 0.58 * shot.depth)
        const breathe = 0.024 * Math.sin(tau * age + u * 4)
        for (let k = 0; k < count; k++) {
          const a = (tau * k) / count + row * 0.087 + ph
          const sweep = Math.sin(shot.teeth * a - u * 2.8 + ph)
          const peel = smooth((age - 0.29 - 0.11 * u - 0.046 * sweep) / 0.49)
          if (peel >= 1) continue
          const rotation = a + 0.19 * age + (0.18 + 0.26 * u) * smooth(d * 3) + 0.86 * peel
          const dilation = smooth((age - 0.34) / 0.54)
          const radial = r + (3.45 + 0.21 * u) * dilation
          const center = gap
          const y = age < 0.3 ? Math.min(wave + breathe, center + 0.48 * r * r) : wave + breathe
          const rise = Math.sin(peel * Math.PI) * (0.95 + 0.96 * sweep) * shot.depth
          pose.position.set(
            radial * Math.sin(rotation),
            rest + y + rise - thickness / 2,
            radial * Math.cos(rotation),
          )
          pose.quaternion.setFromAxisAngle(axisY, rotation)
          pose.rotateX(peel * 2.25 + 0.14 * wave)
          pose.rotateZ(peel * (0.75 + sweep * 0.55))
          const scale = 1 - smooth((peel - 0.55) / 0.45)
          pose.scale.setScalar(scale)
          pose.updateMatrix()
          keys.setMatrixAt(slot, pose.matrix)
          const edge = 0.5 + 0.5 * Math.cos(shot.teeth * a - u * 4.25 + ph + 1.65 * smooth(d * 3.5))
          const band = 0.5 + 0.5 * Math.sin(u * 4.4 + ph)
          tint.copy(glaze).lerp(accent, shot.mix * (0.8 * edge ** 1.95 + 0.2 * band))
          tint.lerp(pearl, 0.42 * shot.mix * Math.pow(edge, 4))
          if (row === 0 || row === rows - 1) tint.copy(brass)
          const h = Math.max(0, gap - y)
          const contact = 1 - 0.955 * Math.exp(-radial * radial * 0.95 - h * 2.15)
          const ao = contact * (1 - 0.69 * smooth((-rest - 2.6) / 5.1))
          const glow = 1 + 0.64 * Math.exp(-(((d - 0.15) / 0.077) ** 2))
          tint.multiplyScalar(ao * glow * (0.96 + 0.045 * Math.cos(k * 13 + row)))
          keys.setColorAt(slot++, tint)
        }
      }
      keys.count = slot
      keys.instanceMatrix.needsUpdate = true
      if (keys.instanceColor) keys.instanceColor.needsUpdate = true
    }
  }
  return animate
}

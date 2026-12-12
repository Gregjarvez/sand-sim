import * as T from 'three'
import { tau, pitch, smooth } from './score.ts'
import type { Shot } from '../contract.ts'

// A fluted well surrounds the sculpture. Always place the wall relative to
// the camera carriage so the repeat is a translation by exactly one storey.
export function stage(scene: T.Scene) {
  const shell = new T.Group()
  scene.add(shell)
  const metal = new T.MeshStandardMaterial({ color: 0x143037, metalness: 0.36, roughness: 0.56 })
  const satin = new T.MeshStandardMaterial({ color: 0x34535b, metalness: 0.62, roughness: 0.34 })
  const luminous = new T.MeshBasicMaterial({ color: 0xb57642 })
  const wall = new T.Mesh(new T.CylinderGeometry(6.9, 6.9, 54, 144, 1, true), metal)
  metal.side = T.BackSide
  shell.add(wall)
  const ribs = new T.InstancedMesh(new T.CylinderGeometry(0.19, 0.19, 48, 12), satin, 72)
  const strips = new T.InstancedMesh(new T.CylinderGeometry(0.016, 0.016, 48, 8), luminous, 3)
  const pose = new T.Object3D()
  for (let i = 0; i < 72; i++) {
    const a = (tau * (i + 36)) / 144
    pose.position.set(6.89 * Math.sin(a), 0, 6.89 * Math.cos(a))
    pose.updateMatrix()
    ribs.setMatrixAt(i, pose.matrix)
    if (i % 24 === 0) {
      pose.position.multiplyScalar(0.971)
      pose.updateMatrix()
      strips.setMatrixAt(i / 24, pose.matrix)
    }
  }
  shell.add(ribs, strips)
  for (const y of [-3, -2, -1, 0, 1, 2, 3]) {
    const torus = new T.Mesh(new T.TorusGeometry(6.62, 0.045, 8, 128, Math.PI), satin)
    torus.rotation.x = -Math.PI / 2
    torus.position.y = y * pitch
    shell.add(torus)
  }
  const dust = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshBasicMaterial({ color: '#ffdc9c' }),
    552,
  )
  dust.frustumCulled = false
  scene.add(dust)
  const glint = new T.Color()
  return (shot: Shot, t: number, level: number) => {
    const angle = (shot.light * tau) / 360
    shell.position.y = -level - Math.floor(t) * pitch
    const base = new T.Color(shot.sand).lerp(new T.Color('#1a2235'), 0.68)
    metal.color.copy(base).multiplyScalar(0.57)
    satin.color.copy(base).multiplyScalar(0.4)
    for (let i = 0; i < dust.count; i++) {
      const id = Math.floor(i / 4)
      const az = id * 2.39996 + angle + 0.08 * Math.sin(t * tau + id)
      const r = 3.48 + 2.82 * (0.5 + 0.5 * Math.cos(id * 793.28))
      // Repeat a cloud each storey to match the seam for any drop count.
      const y = ((i % 4) - 2) * pitch + ((Math.floor(i / 4) * 9.437 - level + 96 * pitch) % pitch)
      pose.position.set(r * Math.sin(az), y, r * Math.cos(az))
      pose.scale.setScalar(0.012 * (0.7 + 0.3 * Math.sin(id * 37)) * smooth((9.7 - Math.abs(y)) / 1.8))
      pose.updateMatrix()
      dust.setMatrixAt(i, pose.matrix)
      dust.setColorAt(i, glint.setScalar(0.38 + 0.34 * Math.cos(id * 13 + t * tau)))
    }
    dust.instanceMatrix.needsUpdate = true
    if (dust.instanceColor) dust.instanceColor.needsUpdate = true
  }
}

// A few small glass beads lift from the rim, following ballistic arcs with
// staggered launch times. All the variation is a fixed function of bead ID.
export function spray(scene: T.Scene) {
  const beads = new T.InstancedMesh(
    new T.SphereGeometry(1, 10, 7),
    new T.MeshStandardMaterial({
      metalness: 0.56,
      roughness: 0.21,
    }),
    300,
  )
  beads.frustumCulled = false
  scene.add(beads)
  const pose = new T.Object3D()
  const tint = new T.Color()
  return (shot: Shot, t: number, level: number) => {
    let slot = 0
    const phase = t - Math.floor(t)
    const accent = new T.Color(shot.accent)
    for (let i = 0; i < beads.instanceMatrix.count; i++) {
      const a = i * 2.399963 + shot.seed
      const v = 0.5 + 0.5 * Math.cos(i * 138.27)
      const u = phase - 0.14 - 0.18 * v
      if (u < 0 || u > 0.62) continue
      const size = (0.011 + 0.043 * (0.5 + 0.5 * Math.cos(i * 18.34)) ** 3) * (0.62 + shot.coarseness)
      const r = 0.85 + 1.63 * v + u * (2.2 + 1.7 * Math.sin(a * 7))
      const y = -Math.floor(t) * pitch - level + 0.1 + u * (3.1 + 5.6 * (0.5 + 0.5 * Math.sin(i * 97.12)) - 15 * u)
      pose.position.set(r * Math.sin(a + u * 0.41), y, r * Math.cos(a + u * 0.41))
      pose.scale.setScalar(size * smooth(u / 0.05) * smooth((0.62 - u) / 0.24))
      pose.updateMatrix()
      beads.setMatrixAt(slot, pose.matrix)
      beads.setColorAt(slot++, tint.set('#ffcc78').lerp(accent, i % 4 === 0 ? 0.83 : 0))
    }
    beads.count = slot
    beads.instanceMatrix.needsUpdate = true
    if (beads.instanceColor) beads.instanceColor.needsUpdate = true
  }
}

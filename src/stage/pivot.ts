import { visorRotation } from '../camera/camera.ts'
import { dock, slots, pours, type Tool } from '../tools/changer.ts'
import { hopperReach, wheelOffset } from '../tools/dispenser.ts'
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { flight, lead } from '../tools/quill.ts'
import { fallTime } from '../tools/gesture.ts'
import { left, top, type Material } from '../tools/film.ts'
import { clamp, links, shoulder, visorZ, type Pivot, type PivotPath, type Spindle, ease, mix } from '../robot/pivot.ts'
import { mineral } from '../sand/mineral.ts'
import { friction } from '../tools/throw.ts'
import { feltEdge, bristleDepth } from '../engine/blade.ts'
import { mouthRadius, sprays, tineSpacing, tineRadius, type Nozzle } from '../sand/tips.ts'
import { height, randomSource, surface, width } from '../sand/sand.ts'
import { hopperAt } from '../robot/hopper.ts'
import { contact, texture } from './model.ts'
import { grainTone, sandMaps } from './supply.ts'

const pi = Math.PI,
  tau = 2 * pi
function group(parent: T.Group, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
function material(color: string, metalness: number, roughness: number) {
  return new T.MeshStandardMaterial({ color, metalness, roughness })
}

// Sample short hops beside the moving contact. Each grain has a fixed
// phase, so scrubbing and export give identical positions without a cache.
export type Trail = (age: number) => Spindle | undefined
function scatter(parent: T.Group) {
  const random = randomSource(7124)
  const grains = Array.from({ length: 560 }, (_, i) => ({
    phase: random(),
    angle: random() * tau,
    density: random(),
    side: i % 2 ? 1 : -1,
    run: random(),
    drift: random() - 0.5,
    height: 1 + random() * 4,
  }))
  const hops = grains.slice(0, 96)
  // Landed grains that still skip along behind the moving outlet.
  const skips = Array.from({ length: 360 }, () => ({
    phase: random(), angle: random() * tau, density: random(), run: random(), speed: 0.4 + 0.6 * random(), height: 3 + 19 * random() ** 2,
  }))
  const capacity = grains.length + hops.length + skips.length
  const positions = new T.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(T.DynamicDrawUsage)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', positions)
  // Backlit grains show a mix of dark silhouettes and glints. Keep
  // each grain's shade stable when neighbours enter or leave the stream.
  const colours = new T.BufferAttribute(new Float32Array(capacity * 3), 3).setUsage(T.DynamicDrawUsage)
  geometry.setAttribute('color', colours)
  // The airborne specks are big enough to resolve in the macro lens.
  // Give them a lit face and a chipped silhouette instead of square points.
  const sprite = surface(32, 32)
  const face = sprite.createLinearGradient(4, 4, 25, 30)
  face.addColorStop(0, '#ffffff')
  face.addColorStop(0.38, '#fff8e4')
  face.addColorStop(0.42, '#c3b69d')
  face.addColorStop(1, '#574c45')
  sprite.fillStyle = face
  sprite.fill(new Path2D('M2 14 L7 5 L19 1 L28 7 L31 19 L21 30 L10 29 Z'))
  const material = new T.PointsMaterial({
    map: texture(sprite.canvas),
    transparent: true,
    depthWrite: false,
    opacity: 0.97,
    vertexColors: true,
    toneMapped: false,
  })
  const grainsInFlight = new T.Points(geometry, material)
  let pitch = 1
  grainsInFlight.onBeforeRender = (_, __, camera) => {
    material.size = pitch * camera.projectionMatrix.elements[5]
  }
  grainsInFlight.frustumCulled = false
  parent.add(grainsInFlight)
  return (
    time: number, kind: Material, trail?: Trail, head?: Pivot['head'], impact?: ReturnType<PivotPath['impact']>,
  ) => {
    grainsInFlight.visible = !!trail
    if (!trail) return
    const metered = head === 'wheel'
    const drop = head === 'sleeve' ? flight : fallTime
    // Loose grains are lit through the sand below them, so they take the
    // colour the lamp keeps after passing through a thin layer.
    const [red, green, blue] = mineral[kind].extinction
    material.color.set(grainTone[kind])
    material.color.g *= Math.exp(red - green)
    material.color.b *= Math.exp(red - blue)
    pitch = mineral[kind].pitch * 1.24
    let count = 0
    // Every grain leaves with the speed the outlet had at that instant. The
    // stream is as dense as the dose which the solver lays down there.
    const leaving = (nozzle: Spindle, age: number) => {
      const before = trail(age + 0.006)
      const trickle = 60 * nozzle.r * (nozzle.flow ?? 0)
      const moving = before?.flow && !before.service
      const dose = Math.max(trickle, moving ? ((nozzle.dose ?? 0) - (before.dose ?? 0)) / 0.006 : 0)
      return {
        x: moving ? (nozzle.x - before.x) / 0.006 : 0, y: moving ? (nozzle.y - before.y) / 0.006 : 0,
        dense: Math.sqrt(dose / (dose + 24000)),
      }
    }
    const tipOf = (p: Spindle) => {
      const tool = p.changer?.mounted
      return tool && tool in sprays ? tool as keyof typeof sprays : 'precision'
    }
    for (const [i, grain] of grains.entries()) {
      const shade = 0.1 + 0.95 * grain.phase ** 2
      colours.setXYZ(count, shade, shade, shade)
      // Follow the same release through free fall and a small rebound.
      // The jet stays narrow and keeps pace with the arm on the way down.
      const hop = 0.026 + grain.height * 0.004
      const elapsed = ((time / (drop + hop) + grain.phase) % 1) * (drop + hop)
      const nozzle = trail(elapsed)
      if (nozzle?.service) {
        if (i >= 168) continue
        const returnSand = nozzle.service < 0
        const u = elapsed / (drop + hop)
        const spread = (returnSand ? 3 + 7 * u : 25 * (1 - u)) * grain.run
        const x = nozzle.x + (metered ? wheelOffset : 0) + spread * Math.cos(grain.angle)
        const y = nozzle.y + spread * Math.sin(grain.angle)
        const z = returnSand ? nozzle.z - 37 * u * u : 32 + 13 * Math.sin(Math.PI * u)
        positions.setXYZ(count++, x, -y, z)
        continue
      }
      if (nozzle?.flow) {
        const v = leaving(nozzle, elapsed)
        if (grain.density > v.dense) continue
        const fall = Math.min(1, elapsed / drop)
        const bounce = Math.max(0, (elapsed - drop) / hop)
        // It fills the mouth and fans out evenly to the sand that lands.
        const tool = tipOf(nozzle)
        const mouth = 0.86 * mouthRadius(tool, nozzle.r) * Math.sqrt(grain.run)
        const print = nozzle.r * sprays[tool] * Math.sqrt(-2 * Math.log(1 - 0.94 * grain.run))
        const d = mouth + (print - mouth) * fall + 0.1 * nozzle.r * bounce * grain.run
        const z = nozzle.z * (1 - fall * fall) + 4 * bounce * (1 - bounce) * grain.height
        const carried = Math.min(elapsed, drop) + (0.4 + 0.6 * grain.run) * Math.max(0, elapsed - drop)
        const x = nozzle.x + v.x * carried + (metered ? wheelOffset : 0) + d * Math.cos(grain.angle)
        const y = nozzle.y + v.y * carried + d * Math.sin(grain.angle)
        if (x >= 0 && x <= width && y >= 0 && y <= height) positions.setXYZ(count++, x, -y, z)
        continue
      }
      if (i >= 56) continue
      const f = (time * 8.5 + grain.phase) % 1
      const p = trail(f / 8.5)
      if (!p || p.z > 0.03) continue
      if (p.pickup) {
        // The air draws each grain from the glass into the mouth, which has
        // moved on by then, and up to the cup.
        const now = trail(0) ?? p
        const u = f * f * (3 - 2 * f)
        const out = p.r * Math.sqrt(grain.run) * (1 - u) + 0.5 * mouthRadius('suction', now.r) * grain.run * u
        positions.setXYZ(
          count++,
          p.x + (now.x - p.x) * u + out * Math.cos(grain.angle),
          -(p.y + (now.y - p.y) * u) + out * Math.sin(grain.angle),
          12 * f * f,
        )
        continue
      }
      const edge = p.tip === 'rake' ? tineSpacing(p.r) + tineRadius(p.r) : p.r
      const offset = grain.side * (edge * 0.9 + f * (1 + 14 * grain.run))
      const x = p.x - offset * Math.sin(p.heading) + f * grain.drift * 8
      const y = p.y + offset * Math.cos(p.heading) + f * grain.drift * 8
      if (x < 0 || x > width || y < 0 || y > height) continue
      positions.setXYZ(count++, x, -y, 1 + 4 * f * (1 - f) * grain.height)
    }
    // Friction slows the landed grains. The quickest still skip clear of
    // the sliding bed, each bounce lower than the last.
    for (const grain of skips) {
      const period = 0.36
      const age = ((time / period + grain.phase) % 1) * period
      const nozzle = trail(drop + age)
      if (!nozzle?.flow || nozzle.service) continue
      const v = leaving(nozzle, drop + age)
      if (grain.density > v.dense) continue
      const stop = (grain.speed * Math.hypot(v.x, v.y)) / friction
      if (age >= stop) continue
      const left = 1 - age / stop
      const carried = drop + grain.speed * age * (1 + left) / 2
      const d = nozzle.r * (0.08 + 0.6 * (1 - left * left)) * grain.run
      const x = nozzle.x + v.x * carried + (metered ? wheelOffset : 0) + d * Math.cos(grain.angle)
      const y = nozzle.y + v.y * carried + d * Math.sin(grain.angle)
      if (x < 0 || x > width || y < 0 || y > height) continue
      const shade = 0.1 + 0.95 * grain.phase ** 2
      colours.setXYZ(count, shade, shade, shade)
      positions.setXYZ(count++, x, -y, 0.8 + grain.height * left * left * Math.abs(Math.sin(34 * age + grain.angle)))
    }
    // A single tap has no path to sample. Kick loose grains off the
    // newly formed rim, including while the tip is already lifting.
    if (impact?.rim && impact.age < 0.23) {
      for (const grain of hops) {
        if (grain.density > impact.strength) continue
        const age = impact.age - 0.035 * grain.phase
        const f = age / (0.065 + 0.12 * grain.run)
        if (f <= 0 || f >= 1) continue
        const radius = impact.rim + (3 + 36 * grain.run) * impact.strength * f * (2 - f)
        const x = impact.x + radius * Math.cos(grain.angle)
        const y = impact.y + radius * Math.sin(grain.angle)
        if (x < 0 || x > width || y < 0 || y > height) continue
        const shade = 0.22 + 0.9 * grain.phase
        colours.setXYZ(count, shade, shade, shade)
        positions.setXYZ(count++, x, -y, 1 + 12 * f * (1 - f) * grain.height * impact.strength)
      }
    }
    geometry.setDrawRange(0, count)
    positions.needsUpdate = true
    colours.needsUpdate = true
  }
}

// All dimensions are in glass pixels. +Y points away from the camera.
// Link lengths and the wrist transform come from the same inverse solution.
export function pivotArm() {
  const brass = material('#c99c62', 0.88, 0.255),
    edge = material('#ffd294', 0.9, 0.21)
  const copper = material('#bd8148', 0.77, 0.31),
    steel = material('#dedee1', 0.93, 0.235)
  const black = material('#111113', 0.56, 0.43),
    slate = material('#242426', 0.64, 0.285)
  const ceramic = material('#ffeacf', 0.26, 0.26),
    rubber = material('#111113', 0.03, 0.77)
  const hot = new T.MeshBasicMaterial({ color: '#ffdfb4', toneMapped: false })
  const geoms = new Map<string, T.BufferGeometry>()
  function geometry(key: string, create: () => T.BufferGeometry) {
    if (!geoms.has(key)) geoms.set(key, create())
    return geoms.get(key)!
  }
  function mesh(parent: T.Group, geom: T.BufferGeometry, mat: T.Material, x: number, y: number, z: number) {
    const obj = new T.Mesh(geom, mat)
    obj.position.set(x, y, z)
    obj.castShadow = obj.receiveShadow = true
    parent.add(obj)
    return obj
  }
  function box(
    g: T.Group,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
    mat: T.Material,
    bevel = 0,
  ) {
    return mesh(
      g,
      geometry(['box', w, d, h, bevel].join(), () =>
        bevel ? new RoundedBoxGeometry(w, d, h, 2, bevel) : new T.BoxGeometry(w, d, h),
      ),
      mat,
      x,
      y,
      z,
    )
  }
  function drum(
    g: T.Group,
    x: number,
    y: number,
    z: number,
    r: number,
    h: number,
    mat: T.Material,
    rTop = r,
    n = 40,
  ) {
    const obj = mesh(
      g,
      geometry(['lathe', rTop, r, h, n].join(), () => new T.CylinderGeometry(rTop, r, h, n).rotateX(pi / 2)),
      mat,
      x,
      y,
      z,
    )
    return obj
  }
  function ball(g: T.Group, x: number, y: number, z: number, r: number, mat: T.Material) {
    return mesh(
      g,
      geometry('ball' + r, () => new T.SphereGeometry(r, 36, 22)),
      mat,
      x,
      y,
      z,
    )
  }
  function ring(g: T.Group, x: number, y: number, z: number, r: number, wire: number, mat: T.Material) {
    return mesh(
      g,
      geometry(['ring', r, wire].join(), () => new T.TorusGeometry(r, wire, 8, 48)),
      mat,
      x,
      y,
      z,
    )
  }
  function rod(
    g: T.Group,
    ax: number,
    ay: number,
    az: number,
    bx: number,
    by: number,
    bz: number,
    r: number,
    mat: T.Material,
  ) {
    const v = new T.Vector3(bx - ax, by - ay, bz - az)
    const o = drum(g, (ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, r, v.length(), mat, r, 20)
    o.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), v.normalize())
    return o
  }
  function screw(g: T.Group, x: number, y: number, z: number, r = 4.2) {
    drum(g, x, y, z, r, 2.5, steel, r * 0.95, 16)
    drum(g, x, y, z + 1.34, r * 0.52, 0.42, black, r * 0.52, 6)
  }
  function coil(
    g: T.Group,
    x: number,
    y: number,
    z: number,
    r: number,
    wire: number,
    n: number,
    h: number,
    mat: T.Material,
  ) {
    const pts = []
    for (let i = 0; i <= n * 18; i++) {
      const angle = (tau * i) / 18
      pts.push(new T.Vector3(r * Math.cos(angle), r * Math.sin(angle), (h * i) / (n * 18)))
    }
    return mesh(g, new T.TubeGeometry(new T.CatmullRomCurve3(pts), n * 18, wire, 6, false), mat, x, y, z)
  }
  // Group the ridges into one instanced draw. The spacing reads as fine
  // knurling on the collet and as individual teeth on the exposed wheels.
  function teeth(g: T.Group, r: number, z: number, w: number, d: number, h: number, n: number, mat: T.Material) {
    const object = new T.InstancedMesh(new T.BoxGeometry(w, d, h), mat, n)
    const transform = new T.Object3D()
    for (let i = 0; i < n; i++) {
      const t = (tau * i) / n
      transform.position.set(Math.cos(t) * r, Math.sin(t) * r, z)
      transform.rotation.z = t
      transform.updateMatrix()
      object.setMatrixAt(i, transform.matrix)
    }
    object.castShadow = object.receiveShadow = true
    g.add(object)
  }
  function wheel(g: T.Group, x: number, y: number, z: number, r: number, n: number, mat = brass) {
    const hub = group(g, x, y, z)
    drum(hub, 0, 0, 0, r * 0.91, 9, mat)
    teeth(hub, r * 0.94, 0, r * 0.135, (r * 2.95) / n, 8, n, mat)
    ring(hub, 0, 0, 4.5, r * 0.775, 1.2, edge)
    drum(hub, 0, 0, 4.8, r * 0.68, 0.65, black)
    for (let i = 0; i < 3; i++) box(hub, 0, 0, 5.5, r * 1.4, r * 0.13, 2.3, mat, 1).rotation.z = (i * pi) / 3
    drum(hub, 0, 0, 7, r * 0.32, 6, brass)
    screw(hub, 0, 0, 10, r * 0.19)
    return hub
  }

  const root = new T.Group()
  root.position.set(left, -top, 0)
  const sprayGroup = new T.Group()
  sprayGroup.position.copy(root.position)
  const spray = scatter(sprayGroup)
  const base = group(root, shoulder.x, -shoulder.y)
  contact(base, 131, 0.86, 0.55)
  const platform = group(root),
    upper = group(platform, shoulder.x, -shoulder.y),
    fore = group(platform)
  // The column telescopes during pickup, taking the entire linkage up
  // with the hopper. A shorter sprung slide handles drawing travel.
  const column = drum(base, 0, 0, 181, 61, 1, steel)
  drum(base, 0, 0, 9, 116, 18, black, 111)
  drum(base, 0, 0, 23, 109, 11, brass, 102)
  ring(base, 0, 0, 28, 94, 3, edge)
  drum(base, 0, 0, 44, 88, 34, slate, 76)
  drum(base, 0, 0, 93, 68, 71, copper, 65)
  teeth(base, 66, 95, 5, 5, 60, 54, brass)
  drum(base, 0, 0, 139, 78, 20, black, 83)
  drum(base, 0, 0, 154, 83, 11, edge, 80)
  drum(base, 0, 0, 175, 76, 33, slate)
  for (let i = 0; i < 8; i++) screw(base, 97 * Math.cos((i * pi) / 4), 97 * Math.sin((i * pi) / 4), 28, 6)
  function link(shaft: T.Group, len: number, z: number, w: number) {
    // Flanged plates, kept apart by machined cross ties. A toothed belt
    // links the drive wheels, leaving the sand visible through the slot.
    for (const side of [-1, 1]) {
      const y = w * side
      box(shaft, len / 2, y, z, len - 35, 18, 32, brass, 6)
      box(shaft, len / 2, y, z + 16, len - 78, 13, 4, edge, 1.5)
      box(shaft, len / 2, y, z + 18, len - 140, 5, 2, copper)
      box(shaft, len / 2, y * 0.62, z + 6, len - 96, 4, 12, rubber, 1)
      rod(shaft, 47, y * 1.31, z + 3, len - 32, y * 1.31, z + 3, 3.8, steel)
    }
    for (const x of [67, len - 67]) {
      box(shaft, x, 0, z, 39, w * 2 + 33, 39, slate, 5)
      for (const y of [-w, w]) screw(shaft, x, y, z + 20, 5)
    }
    box(shaft, len * 0.45, 0, z - 9, 48, w * 2 + 17, 12, black, 4)
    for (const y of [-w, w]) screw(shaft, len * 0.45, y, z + 20, 3.7)
    rod(shaft, 66, 0, z - 5, len - 66, 0, z - 5, 5, brass)
  }
  link(upper, links.upper, 215, 36)
  link(fore, links.fore, 142, 27)
  drum(upper, 0, 0, 211, 80, 45, brass, 76)
  drum(upper, 0, 0, 238, 72, 10, black)
  const driver = wheel(upper, 0, 0, 250, 68, 46)
  const idler = wheel(upper, 96, 0, 250, 29, 21, copper)
  drum(upper, 96, 0, 233, 19, 26, steel)
  const elbow = group(upper, links.upper)
  drum(elbow, 0, 0, 178, 58, 83, black)
  drum(elbow, 0, 0, 209, 62, 37, brass, 60)
  ring(elbow, 0, 0, 192, 59, 3, edge)
  drum(elbow, 0, 0, 232, 55, 10, slate)
  const elbowWheel = wheel(elbow, 0, 0, 243, 49, 36)
  drum(fore, 0, 0, 143, 52, 55, brass)
  drum(fore, 0, 0, 173, 54, 5, edge)
  ring(fore, 0, 0, 119, 50, 3, slate)
  drum(fore, links.fore, 0, 140, 41, 37, brass)
  ring(fore, links.fore, 0, 159, 39, 2, edge)

  // The outer bearing stays with the forearm while the chuck slides.
  const carriage = group(platform)
  // A swivelling display above the wrist. Its own short telescoping post
  // lets Scout bounce without transferring any motion to the drawing tip.
  const scout = group(carriage)
  // A captive ball in the wrist drives the angled sleeve. Only the
  // polished piston travels, leaving the collars and seals rigid.
  drum(scout, 0, 0, 197, 19, 8, slate, 17)
  ring(scout, 0, 0, 200, 16, 1.8, edge)
  ball(scout, 0, 0, 204, 14, steel)
  const neck = group(scout, 0, 0, 204)
  const up = new T.Vector3(0, 0, 1), neckAxis = new T.Vector3()
  drum(neck, 0, 0, 21, 12, 26, slate, 10)
  for (const z of [11, 30]) ring(neck, 0, 0, z, z === 11 ? 12 : 11, 1.8, brass)
  for (const z of [16, 20, 24]) ring(neck, 0, 0, z, 11.3, 1.1, rubber)
  drum(neck, 0, 0, 34, 11, 5, copper)
  const post = drum(neck, 0, 0, 0, 7.5, 1, steel)
  const socket = group(neck)
  drum(socket, 0, 0, -2, 10, 8, brass, 14)
  ball(socket, 0, 0, 5, 13, slate)
  const visor = group(scout)
  box(visor, 0, 0, -2, 120, 80, 44, slate, 21)
  box(visor, 0, 0, 2, 118, 78, 42, brass, 20)
  box(visor, 0, 0, 4, 110, 70, 44, black, 21)
  const glass = new T.MeshBasicMaterial({ color: '#111113', toneMapped: false })
  // Flat display under a rounded bezel. Thin LEDs stay flush in profile.
  const display = box(visor, 0, 0, 25, 102, 62, 36, glass, 17)
  display.scale.z = 1 / 9
  // The hinge caps and rear vents are visible when Mica turns away.
  box(visor, 0, 0, -24, 66, 36, 5, slate, 2)
  for (const x of [-18, -9, 0, 9, 18]) box(visor, x, 0, -27, 4, 18, 2, rubber, 1)
  const eyes = [-1, 1].map(side => {
    const hub = group(visor, side * 58, 0, -2)
    hub.rotation.y = side * pi / 2
    drum(hub, 0, 0, 0, 13, 6, slate)
    ring(hub, 0, 0, 3, 10, 1.6, brass)
    screw(hub, 0, 0, 3, 5)
    const ear = group(visor, side * 35, 22)
    box(ear, 0, 16, 0, 18, 40, 16, edge, 8)
    box(ear, 0, 21, 6, 10, 22, 6, slate, 3)
    const eye = group(visor, side * 21, 0, 27.2)
    eye.scale.z = 0.12
    const led = box(eye, 0, 0, 0, 11, 28, 10, hot, 5)
    const smile = mesh(eye, geometry('smile', () => new T.TorusGeometry(10, 3.2, 10, 24, pi)), hot, 0, -3, 0)
    return { ear, eye, led, smile, side }
  })
  const piston = group(carriage)
  const toolGroup = group(root)
  drum(carriage, 0, 0, 142, 35, 64, brass)
  drum(carriage, 0, 0, 176, 37, 7, edge)
  drum(carriage, 0, 0, 183, 31, 10, black, 28)
  drum(carriage, 0, 0, 190, 25, 5, steel)
  ring(carriage, 0, 0, 193, 21, 2, black)
  drum(carriage, 0, 0, 194, 16, 4, brass)
  drum(carriage, 0, 0, 197, 9, 4, slate, 8, 6)
  drum(carriage, 0, 0, 113, 37, 9, steel, 36)
  ring(carriage, 0, 0, 107, 30, 3, brass)
  drum(carriage, 0, 0, 103, 26, 7, slate)
  drum(carriage, 0, 0, 97, 25, 4, hot)
  drum(piston, 0, 0, 82, 12, 77, steel)
  drum(piston, 0, 0, 51, 23, 12, slate)
  teeth(piston, 23, 51, 1.8, 1.5, 10, 42, edge)
  ring(piston, 0, 0, 44, 20, 2, black)
  drum(piston, 0, 0, 36, 13, 15, copper, 21)
  drum(piston, 0, 0, 29, 14, 5, edge)
  // The screw stays on the wrist. Both linear bearings and the captive
  // nut ride the piston so the chuck never rotates with the screw.
  // The whole frame fits between the forearm above and the rim of the tray
  // below, so the motor stands beside the screw.
  const drive = group(carriage)
  const slider = group(piston)
  const shaft = group(drive, 32, -16, 46)
  drum(shaft, 0, 0, 24, 3.6, 48, steel)
  coil(shaft, 0, 0, 2, 4.2, 1.1, 2.5, 2.5 * lead, edge)
  drum(drive, 50, -16, 83, 9, 20, slate)
  ring(drive, 50, -16, 74, 8, 1.5, brass)
  box(drive, 41, -16, 95.5, 30, 11, 3.6, slate, 1)
  for (const x of [-32, 32]) {
    const y = 16
    drum(drive, x, y, 71, 3.2, 50, steel)
    drum(slider, x, y, 67, 6, 10, copper)
    for (const z of [62, 72]) ring(slider, x, y, z, 5.6, 1, edge)
    rod(slider, x, y, 67, 0, 0, 67, 5, slate)
  }
  for (const z of [46, 95.5]) {
    box(drive, 0, 29, z, 76, 7, 4, slate, 1)
    box(drive, -34, 22, z, 7, 18, 4, slate, 1)
    box(drive, 34, 6, z, 7, 51, 4, slate, 1)
    for (const x of [-32, 32]) drum(drive, x, 16, z, 6, 5, brass)
    drum(drive, 32, -16, z, 6, 5, brass)
  }
  drum(slider, 32, -16, 67, 7, 11, brass)
  box(slider, 16, -16, 67, 32, 9, 7, slate, 1)
  const guides = group(carriage)
  // Behind and in front of the spindle, clear of the feed on either side.
  const twins = [-1, 1].map((side) => {
    const y = side * 27
    drum(guides, 0, y, 82.5, 4, 27, steel)
    drum(guides, 0, y, 94, 10, 6, brass)
    return coil(guides, 0, y, 69, 7.5, 1.2, 3, 24, copper)
  })
  const yoke = box(piston, 0, 0, 66, 19, 70, 6, brass, 2)
  const bearing = group(platform)
  drum(bearing, 0, 0, 149, 37.6, 16, copper)
  ring(bearing, 0, 0, 157, 36.5, 1.45, edge)
  ring(bearing, 0, 0, 141, 36.5, 1.45, steel)
  const nib = group(toolGroup),
    marble = group(toolGroup),
    rake = group(toolGroup)
  // The foot of the stylus and the belly of the burnisher are as wide as the
  // mark that they cut. The model draws both at a radius of one.
  drum(nib, 0, 0, 17, 4.5, 22, brass, 12)
  const foot = group(nib)
  drum(foot, 0, 0, 2.2, 1, 4.4, ceramic, 0.94)
  drum(foot, 0, 0, 6.2, 0.94, 3.6, ceramic, 0.5)
  const belly = ball(marble, 0, 0, 16, 16, edge)
  drum(marble, 0, 0, 26, 13, 8, slate, 12)
  box(rake, 0, 0, 23, 54, 12, 11, brass, 3)
  for (const i of [-1, 0, 1]) drum(rake, 20 * i, 0, 10, 2.8, 20, steel, 4.1)
  const guide = group(bearing, 0, -37, 149)
  box(guide, 0, 0, 0, 18, 4, 29, black, 2)
  const dot = ball(guide, 0, -2.8, 0, 3, hot)

  // A concentric brass sleeve drops around the nib during preparation.
  // The upper cup empties according to the number of grains released.
  const funnel = group(carriage, 0, 0, 192)
  // Scale the cup and its contents together, keeping the feed axis fixed.
  funnel.scale.set(0.82, 0.82, 0.74)
  const shell = new T.LatheGeometry(
    [
      [0, 0],
      [28, 0],
      [44, 47],
      [46, 49],
      [46, 54],
      [42, 54],
      [40, 48],
      [24, 6],
      [0, 6],
    ].map(([r, h]) => new T.Vector2(r, h)),
    64,
  ).rotateX(pi / 2)
  mesh(funnel, shell, brass, 0, 0, 0)
  ring(funnel, 0, 0, 52, 44, 2.4, edge)
  ring(funnel, 0, 0, 8, 30, 2, copper)
  const contents = texture(sandMaps.river)
  // The texture already carries the sand's colour, as in the dishes. A
  // further tint would turn every warm sand red, so only shade the hopper.
  const grain = new T.MeshStandardMaterial({ map: contents, roughness: 0.88 })
  grain.color.setScalar(0.9)
  const load = mesh(funnel, new T.CircleGeometry(1, 48), grain, 0, 0, 0)
  load.castShadow = false
  const nozzle = group(piston)
  drum(nozzle, 0, 0, 17, 12, 27, brass, 17)
  drum(nozzle, 0, 0, 3, 14, 6, edge)
  drum(nozzle, 0, 0, 0.2, 11, 1, black)
  // A captive shutter runs across the sleeve below the retracted nib.
  const gate = group(nozzle, 0, 0, 1.5)
  box(gate, 0, -13, 8, 38, 7, 4, steel, 1)
  box(gate, 17, -13, 9, 7, 9, 9, copper, 1)
  screw(gate, 17, -13, 13, 3)
  box(nozzle, -17, -10, 13, 8, 12, 7, brass, 1)

  // Feed the fixed upper barrel downhill from the hopper. Only the
  // inner quill slides, leaving the diagonal clear of both rear guides.
  // It turns about the spindle as one piece, above the forearm.
  const swing = group(carriage)
  // Its pipe drops beside the forearm's hub, then runs in underneath to a
  // collar around the spindle.
  function feed(hopper: T.Group, y: number) {
    const knee = 74, u = hopperReach / Math.hypot(hopperReach, y), v = y / Math.hypot(hopperReach, y)
    const x = hopperReach - knee * u, across = y - knee * v
    ball(hopper, 0, 0, 164, 10, copper)
    rod(hopper, 0, 0, 164, x, across, 94, 6, brass)
    ball(hopper, x, across, 93, 5, copper)
    rod(hopper, x, across, 94, hopperReach - 12 * u, y - 12 * v, 94, 4, brass)
    drum(hopper, hopperReach, y, 96, 16, 5, brass)
  }
  const supply = group(swing, -hopperReach, -17)
  box(supply, hopperReach / 2, 20, 182, hopperReach, 12, 10, slate, 2)
  screw(supply, 34, 20, 187)
  screw(supply, hopperReach - 44, 20, 187)
  drum(supply, 0, 0, 179, 20, 26, brass, 26)
  ring(supply, 0, 0, 181, 24, 2, edge)
  drum(supply, 0, 0, 168, 10, 12, copper, 22)
  feed(supply, 17)

  // The metering head hangs below the forearm, which passes over the
  // outlet. The reservoir stands above it, and a low pipe brings its sand
  // round behind the spindle when it is on the other side.
  const feeder = group(carriage, wheelOffset)
  const tank = group(swing, -hopperReach)
  box(tank, hopperReach / 2, 0, 182, hopperReach, 23, 10, slate, 3)
  screw(tank, 36, 0, 187)
  screw(tank, hopperReach - 44, 0, 187)
  drum(tank, 0, 0, 178, 20, 30, copper, 27)
  for (const z of [165, 182, 191]) ring(tank, 0, 0, z, z === 165 ? 21 : 27, 3, edge)
  // Sand runs down to the feeder. With the reservoir on the other side it
  // arrives through a collar around the spindle.
  const across = group(swing, -hopperReach)
  feed(across, 0)
  const inlet = rod(carriage, 14, 0, 94, wheelOffset - 12, 0, 94, 4, brass)
  const pipe = drum(carriage, 0, 0, 0, 7, 1, brass, 7, 20)
  drum(feeder, 0, 0, 87, 18, 18, slate)
  ring(feeder, 0, 0, 95.5, 17, 2, edge)
  const chute = group(feeder)
  // The upper tube slides into the fixed drum.
  const tube = drum(chute, 0, 0, 0, 12, 1, brass, 13)
  drum(chute, 0, 0, 5, 14, 9, steel)
  drum(chute, 0, 0, 0.4, 10, 1, black)
  box(feeder, 0, -20, 82, 15, 24, 18, slate, 3)
  const housing = group(feeder, 0, -41, 70)
  housing.rotation.x = pi / 2
  drum(housing, 0, 0, -3, 28, 15, slate)
  ring(housing, 0, 0, 5, 26, 2, edge)
  const rotor = group(housing, 0, 0, 6)
  drum(rotor, 0, 0, 0, 24, 5, brass)
  for (let i = 0; i < 6; i++) {
    const a = (i * pi) / 3
    const x = 15.5 * Math.sin(a),
      y = -15.5 * Math.cos(a)
    drum(rotor, x, y, 2.6, 6, 1, black)
    ring(rotor, x, y, 3.3, 6, 1, copper)
  }
  screw(rotor, 0, 0, 3, 6)
  // A fork supports each flange, leaving the stem and working end
  // visible. Each cartridge exists once, even while the chuck is open.
  const rack = group(root)
  const first = dock(slots[0])
  const centre = first.x + 28 * (slots.length - 1)
  box(rack, centre, -first.y, 3, slots.length * 56 + 12, 76, 8, black, 3)
  box(rack, centre, -first.y + 27, 15, slots.length * 56 + 8, 13, 25, slate, 2)
  box(rack, centre, -first.y + 27, 28, slots.length * 56 + 8, 12, 3, brass, 1)
  box(rack, centre, -first.y - 35, 7, slots.length * 56 + 6, 4, 5, copper, 1)
  // Each removable pouring tip carries a shutter immediately at its lip.
  // The actuator stays on the chuck while the blade docks with the tip.
  const shutters = new Map<Tool, T.Group>()
  const gates = new Map<Tool, T.Object3D>()
  const catchment = new T.Group()
  catchment.position.z = 16.3
  const vial = new T.MeshStandardMaterial({ color: '#fff4df', metalness: 0, roughness: 0.12, transparent: true, opacity: 0.26, depthWrite: false })
  const actuator = group(root)
  actuator.rotation.z = -pi / 4
  rod(actuator, 19, 0, 3, 37, 0, 3, 5, brass)
  for (const x of [20, 35]) rod(actuator, x - 1, 0, 3, x + 1, 0, 3, 5.7, slate)
  box(actuator, 24, 0, 21, 5, 8, 37, copper, 1)
  const cartridges = new Map<Tool, T.Group>()
  // A felt strip with round ends folds over the lip for soft banks. Plain
  // marks use a round felt pad. All three are as large as their contact.
  const lip = new T.Group(), felt = new T.Group(), pad = new T.Group(), tuft = new T.Group()
  const wool = material('#8f8274', 0, 1)
  const strip = box(felt, 0, 0, 4.5, 1, 2, 9, wool)
  const ends = [-1, 1].map(() => drum(felt, 0, 0, 4.5, 1, 9, wool))
  drum(pad, 0, 0, 3.5, 1, 7, wool, 0.97, 56)
  drum(pad, 0, 0, 8, 0.9, 2, brass, 0.88, 56)
  // A spout whose mouth opens with the mark. Only its lower rim moves.
  // The diffuser's fluted collar opens with the bell. Drive its rotation
  // from dispensed sand so paused frames and scrubbing stay in sync.
  const flutes = new T.Group()
  const mouths = new Map<Tool, { rest: number; open(r: number): void }>()
  function spout(parent: T.Group, z: number, h: number, top: number, rest: number, mat: T.Material) {
    const cone = mesh(parent, new T.CylinderGeometry(top, 2, h, 40).rotateX(pi / 2), mat, 0, 0, z + h / 2)
    cone.frustumCulled = false
    const rim = group(parent)
    drum(rim, 0, 0, z - 0.4, 1, 4.6, copper)
    drum(rim, 0, 0, z - 2.8, 0.84, 0.6, black)
    const { position } = cone.geometry.attributes
    let last = 2
    return {
      rest,
      open(r: number) {
        if (Math.abs(r - last) < 0.02) return
        for (let i = 0; i < position.count; i++) {
          if (position.getZ(i) > 0) continue
          const x = position.getX(i), y = position.getY(i), d = Math.hypot(x, y)
          if (d > 1e-6) position.setXY(i, x / d * r, y / d * r)
        }
        position.needsUpdate = true
        cone.geometry.computeVertexNormals()
        rim.scale.set(r, r, 1)
        last = r
      },
    }
  }
  const wings: { tool: 'brush' | 'blade'; rail: T.Group; side: number; stage: number }[] = []
  // Rows of bristles leave a narrow ferrule and splay into an oval on the
  // sand. A unit hair stands on its tip, with its root one up and one along Y.
  // It bows outwards on the way down, as hair does under a light load.
  const hair = material('#e5bd8e', 0.04, 0.88)
  const hairs = { rows: 10, across: 54 }
  const fibre = new T.CylinderGeometry(0.42, 0.62, 1, 5, 6).rotateX(pi / 2).translate(0, 0, 0.5)
  const bow = fibre.getAttribute('position')
  for (let i = 0; i < bow.count; i++) bow.setY(i, bow.getY(i) * 0.02 + bow.getZ(i) ** 1.9)
  fibre.computeVertexNormals()
  const bristles = new T.InstancedMesh(fibre, hair, hairs.rows * hairs.across)
  bristles.castShadow = bristles.receiveShadow = true
  bristles.frustumCulled = false
  // Every hair differs a little in shade, length and place.
  const vary = (i: number, k: number) => Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453) % 1
  const [pale, dark] = [new T.Color('#f6d3ab'), new T.Color('#b98457')]
  for (let i = 0; i < bristles.count; i++) bristles.setColorAt(i, pale.clone().lerp(dark, vary(i, 1) ** 2))
  const strand = new T.Matrix4()
  let combed = ''
  // `near` and `far` are the ends of the oval along the ferrule.
  function splay(near: number, far: number, depth: number) {
    const key = [near, far, depth].map(v => v.toFixed(2)).join()
    if (key === combed) return
    combed = key
    const middle = (near + far) / 2, half = (far - near) / 2
    const thick = clamp(half / 60, 0.8, 1.6)
    for (let i = 0; i < bristles.count; i++) {
      const row = i % hairs.rows, column = Math.floor(i / hairs.rows)
      const u = (2 * (column + 0.15 + 0.7 * vary(i, 2)) / hairs.across - 1) * 0.985
      const v = (2 * row / (hairs.rows - 1) - 1) * Math.sqrt(1 - u * u) * (1 - 0.1 * vary(i, 3))
      const x = middle + half * u, y = depth * v
      const dx = -x * 0.07, dy = 3.6 * v - y
      const along = Math.hypot(dx, dy) || 1
      strand.set(
        thick * dy / along, dx, 0, x,
        -thick * dx / along, dy, 0, y,
        0, 0, 15, 0,
        0, 0, 0, 1)
      bristles.setMatrixAt(i, strand)
    }
    bristles.instanceMatrix.needsUpdate = true
  }
  const jaws = [-1, 1].map((side) => {
    const jaw = group(root)
    box(jaw, 0, 0, 33, 6, 17, 15, steel, 1)
    box(jaw, -side * 2, 0, 26, 8, 16, 4, brass, 1)
    screw(jaw, 0, 0, 41, 2.7)
    return jaw
  })
  for (const tool of slots) {
    const pos = dock(tool)
    const socket = group(rack, pos.x, -pos.y)
    drum(socket, 0, 0, 7, 22, 2, slate)
    ring(socket, 0, 0, 8, 20, 1.3, edge)
    for (const side of [-1, 1]) {
      box(socket, side * 16, 7, 29, 7, 39, 5, brass, 1)
      screw(socket, side * 16, 23, 31, 2.6)
    }
    const part = group(toolGroup)
    cartridges.set(tool, part)
    drum(part, 0, 0, 26, 19, 5, steel)
    drum(part, 0, 0, 30, 11, 5, black)
    ring(part, 0, 0, 32, 12, 1.7, edge)
    ring(part, 0, 0, 24, 18, 1.4, pours(tool) ? copper : ceramic)
    if (tool === 'stylus') part.add(nib)
    else if (tool === 'ball') part.add(marble)
    else if (tool === 'rake') {
      part.add(rake)
      for (const offset of [-7, 0, 7]) drum(part, offset, -18, 26, 1.4, 6, copper)
    }
    else if (tool === 'blade' || tool === 'brush') {
      box(part, 0, 0, 20, 48, 11, 9, brass, 2)
      if (tool === 'blade') {
        for (const side of [-1, 1]) rod(part, 0, -5.6, 17, side * 19, -5.6, 22, 1.2, copper)
        lip.add(box(part, 0, 0, 8, 47, 1.4, 16, steel, 0.5))
        part.add(lip, felt, pad)
      } else {
        // The packed heart of the tuft shows between the hairs.
        tuft.add(drum(part, 0, 0, 6, 0.7, 9, hair, 0.16))
        part.add(bristles, tuft)
      }
      // Three nested leaves slide out either side of the shoe. They
      // overlap even at full reach and fold inside the 48 px cartridge.
      for (const side of [-1, 1]) for (let stage = 1; stage <= 3; stage++) {
        const rail = group(part, side * 4, side * (0.8 + 1.1 * stage), 0)
        if (tool === 'blade') {
          box(rail, 0, 0, 8, 39, 1, 13, steel, 0.4)
          box(rail, 0, 0, 1.4, 39, 1, 2.8, rubber, 0.4)
        }
        box(rail, 0, 0, 15, 39, 1.6, 4, stage === 3 ? edge : brass, 0.6)
        drum(rail, side * 16, 0, 17.5, 1.15, 1.1, slate)
        wings.push({ tool, rail, side, stage })
      }
    } else if (tool === 'suction') {
      // The air leaves through the spindle. The sand stays in a glass cup.
      // Its neck is slim, so that the cup passes over the rail at the edge.
      mouths.set(tool, spout(part, 3, 8, 3.2, 11, slate))
      drum(part, 0, 0, 12.6, 3, 5, slate)
      drum(part, 0, 0, 15.8, 13, 1, copper)
      drum(part, 0, 0, 20, 13, 7.4, vial).castShadow = false
      drum(part, 0, 0, 20, 2.4, 7.4, steel)
      catchment.add(drum(part, 0, 0, 0.5, 11.6, 1, grain))
      part.add(catchment)
    } else {
      const r = tool === 'micro' ? 2 : tool === 'precision' ? 5 : tool === 'gravel' ? 11 : 19
      mouths.set(tool, spout(part, 3, 21, 13, r, tool === 'micro' ? steel : brass))
      if (tool === 'diffuser') {
        part.add(flutes)
        for (let i = 0; i < 6; i++) {
          const vane = group(flutes)
          vane.rotation.z = i * pi / 3
          rod(vane, 16, -5, 9, 18, 7, 4, 1.4, i === 0 ? ceramic : copper)
        }
      }
      const carrier = group(part)
      carrier.rotation.z = actuator.rotation.z
      const shutter = group(carrier)
      shutters.set(tool, shutter)
      // A small mouth closes at its lip, a wide one across its throat.
      shutter.position.z = r > 8 ? 13 : 0
      gates.set(tool, box(shutter, 0, 0, 0, 15, 15, 1.4, steel, 0.5))
      rod(shutter, 7, 0, 0, 10, 0, 3, 1.4, steel)
      rod(shutter, 10, 0, 3, 22, 0, 3, 1.4, steel)
    }
  }
  const collar = group(root)
  drum(collar, 0, 0, 39, 21, 9, brass)
  ring(collar, 0, 0, 43, 20, 1.4, steel)
  teeth(collar, 21, 39, 2, 1.2, 7, 28, edge)
  const disc = (r: number) => [r, r, 1] as const
  function mount(p: Pivot, twist = 0) {
    const state = p.changer
    const tool = state?.mounted
    rack.visible = toolGroup.visible = !!state
    collar.visible = !!state
    const x = p.x + (p.head === 'wheel' ? wheelOffset * p.nozzle : 0)
    const lock = state?.lock ?? 0
    collar.position.set(x, -p.y, p.z + 4 * (1 - lock))
    // Holding a lightbox knob, the whole chuck turns with it.
    collar.rotation.z = lock * 1.2 - twist
    jaws.forEach((jaw, i) => {
      jaw.visible = !!state
      const reach = (2 * i - 1) * (26 - 6 * lock)
      jaw.position.set(x + reach * Math.cos(twist), -p.y - reach * Math.sin(twist), p.z)
      jaw.rotation.z = -twist
    })
    actuator.visible = p.head !== 'wheel' && !!tool && pours(tool)
    gate.visible = !actuator.visible
    actuator.position.set(x, -p.y, p.z)
    for (const [name, blade] of shutters) {
      blade.visible = p.head !== 'wheel'
      blade.position.x = name === tool ? 15 * (p.service === -1 ? 1 : p.gate) : 0
    }
    for (const [name, part] of cartridges) {
      const seat = dock(name)
      if (name === tool) {
        part.position.set(x, -p.y, p.z)
        part.rotation.z = name === 'blade' || name === 'brush' ? pi / 2 - p.heading : 0
      } else {
        part.position.set(seat.x, -seat.y, seat.z)
        part.rotation.z = 0
      }
    }
    // Deploy while lowering onto the glass. The width follows the same
    // contact samples as the sand, including a seek in mid-turn.
    const near = p.y >= 0 ? lock * clamp(1 - p.z / 46) : 0
    const down = near * near * (3 - 2 * near)
    // No part slides out past the edge of the glass into the frame. The
    // outer leaf lies a little to the side of the shoe's own line.
    const across = { x: Math.sin(p.heading), y: -Math.cos(p.heading) }
    const room = (at: number, d: number, size: number, thick: number) =>
      Math.max(0, (d > 0 ? size - at : at) - thick * Math.sqrt(Math.max(0, 1 - d * d))) / (Math.abs(d) + 0.02)
    const reach = (side: number, u: { x: number; y: number }, thick: number) =>
      Math.min(room(x, side * u.x, width, thick), room(p.y, side * u.y, height, thick))
    const rest = 23.5
    // Nothing has to fold once the tool is higher than the rail.
    const above = p.y < 0 ? 200 : 3 * Math.max(0, p.z - 15.5)
    const ahead = { x: across.y, y: -across.x }
    const thickness = (d: number) => Math.max(1.5, Math.min(d, reach(1, ahead, 0), reach(-1, ahead, 0)))
    const half = (name: Tool, side: number, thick: number) => name !== tool ? rest
      : Math.min(mix(rest, Math.min(p.r, 140.5), down), Math.max(3, reach(side, across, thick) - 1.5 + above))
    const plain = p.edge === 'pad'
    for (const { tool: name, rail, side, stage } of wings) {
      let out = half(name, side, 5.5)
      if (name === 'blade' && plain) out = Math.min(rest, out)
      else if (name === 'blade' && p.edge === 'felt') out -= 4 * down
      // A leaf keeps its length until the rail leaves no room for it.
      const tip = Math.min(rest, out) + stage * Math.max(0, out - rest) / 3
      const heel = Math.max(-half(name, -side, 5.5), tip - 39)
      rail.scale.x = Math.max(0.05, (tip - heel) / 39)
      rail.position.x = side * (tip + heel) / 2
    }
    const middle = [-1, 1].map(side => Math.min(rest, half('blade', side, 5.5)))
    lip.scale.x = (middle[0] + middle[1]) / (2 * rest)
    lip.position.x = (middle[1] - middle[0]) / 2
    felt.visible = tool === 'blade' && p.edge === 'felt' && down > 0.02
    if (felt.visible) {
      const fold = thickness(feltEdge(p.r)) * down
      const left = half('blade', -1, fold), right = half('blade', 1, fold)
      const round = Math.min(fold, left, right)
      strip.scale.set(left + right - 2 * round, fold, 1)
      strip.position.x = (right - left) / 2
      ends.forEach((end, i) => {
        end.position.x = i ? right - round : round - left
        end.scale.set(round, fold, 1)
      })
    }
    pad.visible = tool === 'blade' && plain && down > 0.02
    // The rim of a round pad rides above the sand and hardly touches it.
    const free = Math.min(x, width - x, p.y, height - p.y) + above
    if (pad.visible) pad.scale.set(...disc(mix(8, Math.min(0.9 * p.r, Math.max(3, free)), down)))
    const depth = tool === 'brush' ? mix(4, thickness(bristleDepth(p.r)), down) : 4
    const left = half('brush', -1, depth), right = half('brush', 1, depth)
    splay(-left, right, depth)
    tuft.position.x = (right - left) / 2
    tuft.scale.set(0.5 * (left + right), Math.max(3, depth), 1)
    // Open over the glass. A mouth stays drawn in above the rack and the dishes.
    const open = lock * clamp((p.y + 100) / 80)
    const bell = tool === 'diffuser' ? mix(19, Math.min(mouthRadius('diffuser', p.r), Math.max(2, free - 1)), open) : 19
    flutes.rotation.z = tool === 'diffuser' ? (p.dose ?? 0) / 5400 : 0
    flutes.scale.set(bell / 19, bell / 19, 1)
    for (const [name, mouth] of mouths) mouth.open(name !== tool ? mouth.rest
      : mix(mouth.rest, Math.min(mouthRadius(name as Nozzle, p.r), Math.max(2, free - 1)), open))
    for (const [name, gate] of gates) gate.scale.x = gate.scale.y = name === 'precision' && name === tool ? mix(1, Math.max(1, mouthRadius(name, p.r) / 6.5), open) : 1
    catchment.scale.z = 0.01 + 6.8 * (p.cup ?? 0)
    catchment.visible = !!p.cup
    foot.scale.set(...disc(tool === 'stylus' ? Math.min(mix(7, p.r, down), Math.max(2, free)) : 7))
    belly.scale.set(...disc(tool === 'ball' ? Math.min(mix(16, 1.08 * p.r, down), Math.max(3, free)) / 16 : 1))
    rake.rotation.z = tool === 'rake' ? pi / 2 - p.heading : pi / 2
    rake.scale.x = tool === 'rake' ? tineSpacing(p.r) / 20 : 1
    for (let i = 1; i < rake.children.length; i++) {
      const factor = tool === 'rake' ? tineRadius(p.r) / 2.8 : 1
      rake.children[i].scale.set(factor / rake.scale.x, factor, 1)
      // A tooth past the edge of the glass rides up over the low rail.
      const d = tool === 'rake' ? (i - 2) * tineSpacing(p.r) : 0, thick = 1.5 * tineRadius(p.r)
      const u = x + d * across.x, v = p.y + d * across.y
      const over = tool === 'rake' ? Math.max(0, thick - u, u + thick - width, thick - v, v + thick - height) : 0
      rake.children[i].position.z = 10 + Math.min(16, 4 * over) * down
    }
  }
  let previous: Material | undefined
  const from = new T.Vector3(), to = new T.Vector3()

  function move(p: Pivot, held: number, kind: Material, camera: T.Camera, twist = 0) {
    upper.rotation.z = p.base
    fore.position.set(p.ex, -p.ey, 0)
    fore.rotation.z = p.base + p.joint
    driver.rotation.z = -p.base
    idler.rotation.z = (p.base * 46) / 21
    elbowWheel.rotation.z = p.joint
    const extension = p.extension ?? 0
    const wrist = p.z + extension
    const rise = Math.max(0, wrist - 42)
    platform.position.z = rise
    column.scale.z = rise + 48
    column.position.z = 174 + rise / 2
    const advance = wrist - rise
    const slide = Math.min(advance + p.compression, 20) - extension
    const metered = p.head === 'wheel'
    bearing.position.set(p.x, -p.y, 0)
    carriage.position.set(p.x, -p.y, advance - slide - extension)
    const face = p.scout
    scout.visible = !!face
    if (face) {
      const height = visorZ(p) - rise - carriage.position.z
      visor.position.set(face.sway, -face.forward, height)
      neckAxis.subVectors(visor.position, neck.position)
      const reach = neckAxis.length()
      neck.quaternion.setFromUnitVectors(up, neckAxis.normalize())
      socket.position.z = reach - 24
      post.scale.z = socket.position.z - 30
      post.position.z = 30 + post.scale.z / 2
      // The swivel is anchored to the table. Only deliberate eye contact
      // (a directed beat or the final smile) turns the visor to the lens.
      visorRotation(visor.quaternion, face, camera.quaternion)
      for (const { ear, eye, led, smile, side } of eyes) {
        ear.rotation.z = -side * face.ears - face.asymmetry
        eye.position.set(side * 21 + face.gaze, -face.down, 27.2)
        smile.visible = face.smile
        led.visible = !face.smile
        led.scale.y = face.open
      }
    }
    piston.position.z = slide
    const hopper = hopperAt(p, p.head)
    // Everything that faces the hopper is mirrored with it.
    swing.scale.x = drive.scale.x = slider.scale.x = -hopper.side
    swing.rotation.z = -hopper.turn
    drive.visible = slider.visible = supply.visible = !metered
    shaft.rotation.z = -tau * slide / lead
    guides.visible = yoke.visible = feeder.visible = tank.visible = metered
    across.visible = inlet.visible = metered && hopper.side < 0
    pipe.visible = metered && hopper.side > 0
    for (const coil of twins) {
      coil.position.z = 69 + slide
      coil.scale.z = (24 - slide) / 24
    }
    if (pipe.visible) {
      from.set(hopper.x - p.x, p.y - hopper.y, 165)
      to.set(wheelOffset + 8, 0, 90)
      pipe.position.addVectors(from, to).multiplyScalar(0.5)
      pipe.scale.z = from.distanceTo(to)
      pipe.quaternion.setFromUnitVectors(up, from.sub(to).normalize())
    }
    rotor.rotation.z = p.rotor
    gate.position.x = 12 * (p.service === -1 ? 1 : p.gate)
    funnel.position.set(hopper.x - p.x, p.y - hopper.y, 192)
    dot.visible = p.z < 1
    mount(p, twist)
    nozzle.visible = !metered
    // Leave room below the shutter for the removable cartridge.
    nozzle.position.z = p.changer?.phase || p.changer?.mounted ? 34 : 32 * (1 - p.nozzle)
    // Without a rack the chute carries its own lip down to the sand. With
    // one it waits above the chuck until that has crossed to the outlet.
    if (metered) {
      const low = p.changer?.phase || p.changer?.mounted ? 34.6 : 0
      const raised = p.changer ? mix(51, low, ease(p.nozzle, 0.95, 1)) : 42 * (1 - p.nozzle)
      chute.position.z = slide + raised
      tube.scale.z = 86 - chute.position.z
      tube.position.z = tube.scale.z / 2
    }
    if (previous !== kind) {
      contents.image = sandMaps[kind]
      contents.needsUpdate = true
      previous = kind
    }
    load.visible = held > 0.001
    const fraction = Math.sqrt(clamp(held))
    load.position.z = 7 + 42 * fraction
    load.scale.setScalar(24 + 16 * fraction)
  }
  // Name the moving parts, so the collision check can say what met what.
  const named = {
    column: base, 'upper arm': upper, elbow, forearm: fore, wrist: carriage, bearing, neck: scout, visor,
    piston, drive, slider, nozzle, hopper: swing, funnel, feeder, guides, rack, collar, actuator,
  }
  for (const [name, part] of Object.entries(named)) part.name = name
  gate.name = 'gate'
  yoke.name = 'guides'
  pipe.name = 'hopper'
  inlet.name = 'feeder'
  for (const jaw of jaws) jaw.name = 'jaws'
  for (const [name, part] of cartridges) part.name = name
  return { group: root, move, spray, sprayGroup }
}

import './stage-loader.mjs'
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera } from 'three'
import { body, overlap, place, solid } from './solids.mjs'

const load = path => import('../../src/' + path)
const [
  { act, fins, gestures: gestureNames, gazes }, { reactions, scoutPerformance }, { aim, views, landscapeViews }, { gestures },
  { pivotPath, pourHeight }, { timeline }, { schedule, park, slots }, { dialVisit }, { left, top, bowl, shiftDown, shiftRight }, { width, height },
  { pivotArm }, { arrange, standModel }, { supplyBowl, supplyTurntable }, { candle }, { tea }, { foliage }, { deskProps }, { windowView },
  { lightboxConsole, twist }, { rails }, { machine }, { drive },
] = await Promise.all([
  'robot/acting.ts', 'robot/scout.ts', 'camera/camera.ts', 'tools/gesture.ts', 'robot/pivot.ts', 'tools/prelude.ts', 'tools/changer.ts', 'tools/dial.ts', 'tools/film.ts', 'sand/sand.ts',
  'stage/pivot.ts', 'stage/layout.ts', 'stage/supply.ts', 'stage/candle.ts', 'stage/tea.ts', 'stage/foliage.ts',
  'stage/desk.ts', 'stage/window.ts', 'stage/console.ts', 'stage/model.ts', 'stage/machine.ts', 'robot/machine.ts',
].map(load))

const meshes = (root, keep = () => true) => {
  const out = []
  root.traverse(node => {
    if (solid(node) && keep(node)) out.push(node)
  })
  return out
}
const within = (node, test) => {
  for (; node; node = node.parent) if (test(node)) return true
  return false
}

// Each mesh of the arm belongs to its nearest named group.
function robotBodies(arm) {
  const lists = new Map()
  for (const mesh of meshes(arm.group)) {
    let node = mesh
    while (node && !node.name) node = node.parent
    const name = node?.name ?? 'unnamed'
    if (!lists.has(name)) lists.set(name, [])
    lists.get(name).push(mesh)
  }
  return [...lists].map(([name, list]) => body(name, list))
}

// Everything that can stand on the table, in the place the set gives it.
// Objects that never share a film are still checked together.
export function table(pivot = true, model, obstacle) {
  const corner = new Group(), supply = supplyBowl(), sprig = foliage()
  const props = { candle: candle({ position: { set() {} } }), tea: tea() }
  corner.add(props.candle.group, props.tea.group)
  if (model) corner.add(model)
  arrange({ corner, supply: supply.group, foliage: sprig.group }, pivot)
  if (model) standModel(model, corner, pivot)
  const row = supplyTurntable(), desk = deskProps(), device = lightboxConsole()
  const frame = new Group().add(...rails(true))
  const fire = []
  props.candle.group.traverse(node => {
    if (node.material?.uniforms?.lean) {
      // The flame leans and stretches in its shader.
      const { position } = node.geometry.attributes
      node.geometry = node.geometry.clone()
      for (let i = 0; i < position.count; i++)
        node.geometry.attributes.position.setY(i, position.getY(i) + 35 * position.getZ(i) / 47)
      node.geometry.type = 'Flame'
      fire.push(node)
    }
  })
  // The sand in a dish is there to be touched. The vessel around it is not.
  const sand = mesh => mesh.geometry.type === 'RingGeometry' || mesh.geometry.type === 'IcosahedronGeometry'
  const list = {
    candle: meshes(props.candle.group), flame: fire, tea: meshes(props.tea.group), 'olive sprig': meshes(sprig.group),
    'sand bowl': meshes(supply.group, m => !sand(m)),
    dishes: meshes(row.group, m => !sand(m) && within(m, n => n.scale.x < 1)),
    turntable: meshes(row.group, m => !sand(m) && !within(m, n => n.scale.x < 1)),
    plant: meshes(desk.morning.children[0]), linen: meshes(desk.morning.children[1]), notebook: meshes(desk.rain),
    console: meshes(device.group, m => !within(m, n => n.parent === device.group && n.children.length > 4 && n.position.z > 20)),
    knobs: meshes(device.group, m => within(m, n => n.parent === device.group && n.children.length > 4 && n.position.z > 20)),
    'tray frame': meshes(frame),
    ...(model ? { model: meshes(model) } : {}),
    ...(obstacle ? { obstacle: meshes(obstacle) } : {}),
  }
  const roots = [corner, supply.group, sprig.group, row.group, desk.morning, desk.rain, device.group, frame, ...(obstacle ? [obstacle] : [])]
  function update(t = 0, glow) {
    sprig.move(t)
    device.update(undefined, glow)
    for (const root of roots) root.updateMatrixWorld(true)
  }
  update(0, 1)
  const bodies = Object.entries(list).map(([name, m]) => place(body(name, m)))
  return { bodies, update, find: name => bodies.find(b => b.name === name), windowView }
}

// Robot parts that are built into each other, by design.
const joints = [
  ['column', 'upper arm'], ['upper arm', 'elbow'], ['elbow', 'forearm'], ['forearm', 'wrist'], ['forearm', 'bearing'],
  ['wrist', 'bearing'], ['wrist', 'neck'], ['neck', 'visor'], ['wrist', 'piston'], ['wrist', 'drive'], ['piston', 'slider'],
  ['drive', 'slider'], ['slider', 'nozzle'], ['nozzle', 'gate'], ['piston', 'gate'], ['collar', 'gate'],
  ['wrist', 'hopper'], ['hopper', 'funnel'], ['wrist', 'feeder'], ['hopper', 'feeder'], ['wrist', 'guides'], ['piston', 'guides'],
  ['piston', 'nozzle'], ['piston', 'collar'], ['collar', 'jaws'], ['collar', 'nozzle'], ['collar', 'actuator'], ['jaws', 'nozzle'],
  ['jaws', 'actuator'], ['piston', 'jaws'], ['hopper', 'bearing'], ['upper arm', 'forearm'], ['neck', 'piston'], ['wrist', 'nozzle'],
  ['piston', 'actuator'], ['nozzle', 'actuator'], ['bearing', 'piston'], ['bearing', 'neck'],
  ['forearm', 'piston'], ['piston', 'hopper'], ['nozzle', 'hopper'],
]
const fixed = new Set(joints.flatMap(([a, b]) => [a + '|' + b, b + '|' + a]))
const grip = ['piston', 'collar', 'jaws', 'nozzle', 'actuator', 'feeder', 'guides']

export function robot() {
  const arm = pivotArm()
  const bodies = robotBodies(arm)
  const still = new Set(['column', 'rack'])
  const pairs = []
  for (let i = 0; i < bodies.length; i++)
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i], b = bodies[j]
      if (fixed.has(a.name + '|' + b.name) || (still.has(a.name) && still.has(b.name))) continue
      // The removable tools sit in the chuck, or in the rack beside each other.
      if (slots.includes(a.name) && slots.includes(b.name)) continue
      pairs.push([a, b])
    }
  return { arm, bodies, pairs, still }
}

// The same plan the player makes for a drawing and its settings.
export function film(strokes, options = {}) {
  const { head = 'sleeve', elbow = 'right', scout = true, pour = false, cue, glow = false, clearance = 14, rack = true } = options
  const motion = gestures(strokes)
  let dial = cue === 'opening' ? dialVisit(0, park) : undefined
  const glows = glow ? [dialVisit(dial ? dial.end + 0.3 : 0, park, true, ['glow'])] : []
  const opened = Math.max(dial?.end ?? 0, glows[0]?.end ?? 0)
  const tools = rack && motion.samples.length ? schedule(motion.samples, head, pourHeight, 'river', false, opened) : undefined
  let extra = 0
  if (cue === 'reveal') {
    dial = dialVisit(tools.end + 0.45, park)
    extra = dial.end - dial.start + 0.6
  }
  if (glow) {
    const turn = dialVisit(cue === 'reveal' ? dial.end + 0.3 : tools.end + 0.45, park, true, ['glow'])
    glows.push(turn)
    extra = turn.end - (cue === 'reveal' ? dial.start : turn.start) + 3.1
  }
  const clock = timeline(motion, pour, true, 1, tools, dial, extra, glows)
  const path = pivotPath(motion.samples, clock, { head, elbow, clearance, scout, vibration: 0.4 })
  const acting = scout ? scoutPerformance(path, clock) : undefined
  return { path, clock, tools, acting, options: { head, elbow, scout, pour, ...options }, duration: clock.duration }
}

const lenses = [views.crane, views.near, views.side, views.low, { ...views.low, orbit: 130 }, landscapeViews.low]
  .map(view => aim(new PerspectiveCamera(), view).clone())

// Contact that the film needs. Everything else has to stay apart.
function allowed(a, b, p) {
  const { changer, knob } = p
  const tool = changer?.mounted
  // The tool works on the glass and inside the dish it is filling from.
  if (b === 'dishes' || b === 'sand bowl') return false
  if (b === 'knobs') return knob ? grip.includes(a) : false
  // A cartridge belongs in its own rack slot. The open chuck drops over it.
  // The metering head's chute drops into the chuck that holds its tool.
  if ((a === 'feeder' || b === 'feeder') && p.head === 'wheel' && p.nozzle > 0.95) {
    const other = a === 'feeder' ? b : a
    if (other === 'collar' || other === 'jaws') return true
  }
  const seated = changer && p.y < -100 && p.x > 600 && ['Seat', 'Lock', 'Release', 'Lift'].includes(changer.phase)
  if (seated && (a === 'rack' || b === 'rack')) return grip.includes(a) || grip.includes(b) || slots.includes(a) || slots.includes(b)
  if (slots.includes(a) && b === 'rack') return a !== tool
  if (slots.includes(a) || slots.includes(b)) {
    const name = slots.includes(a) ? a : b
    const other = name === a ? b : a
    if (name === tool && ['piston', 'collar', 'jaws', 'nozzle', 'gate', 'actuator', 'feeder'].includes(other)) return true
    if (seated) return grip.includes(a) || grip.includes(b)
    // A mark can lie right at the edge. The foot folds up against the frame,
    // and only a slim stem may lean over its low face.
    const { x, y } = p
    if (name === tool && other === 'tray frame')
      return Math.min(x + (p.head === 'wheel' ? 86 * p.nozzle : 0), width - x, y, height - y) < 25 && 3.5
  }
  return false
}

export function sweep(machine, scene, { path, clock, acting, options, duration }, { step = 1 / 10, reach = 0, from = 0, to = duration, onto } = {}) {
  const found = onto ?? new Map()
  const { arm, bodies, pairs, still } = machine
  for (const b of bodies) if (still.has(b.name)) arm.group.updateMatrixWorld(true), place(b)
  let i = 0
  for (let t = from; t <= to; t += step, i++) {
    const p = path.pose(t)
    if (acting) p.scout = acting.at(t)
    check(machine, scene, p, t, found, options, reach, lenses[i % lenses.length])
  }
  return found
}

export function check(machine, scene, p, t, found, options = {}, reach = 0, lens = lenses[0]) {
  const { arm, bodies, pairs, still } = machine
  arm.move(p, 0.7, 'river', lens, twist(p.knob, undefined, 0, 0))
  arm.group.updateMatrixWorld(true)
  for (const b of bodies) if (!still.has(b.name) || !b.placed) {
    place(b)
    b.placed = true
  }
  function note(a, b) {
    const name = a.name + ' × ' + b.name
    const free = allowed(a.name, b.name, p) || pairs.allowed?.(a.name, b.name, p)
    if (free === true) return
    const hit = overlap(a, b, reach)
    if (free && hit?.depth < free) return
    if (hit && !(hit.depth <= (found.get(name)?.depth ?? -Infinity)))
      found.set(name, { ...hit, t, p: { x: p.x, y: p.y, z: p.z, phase: p.changer?.phase, mounted: p.changer?.mounted }, ...options,
        count: (found.get(name)?.count ?? 0) + 1 })
    else if (hit) found.get(name).count++
  }
  for (const [a, b] of pairs) note(a, b)
  for (const a of bodies) for (const b of scene.bodies) note(a, b)
}

export { act, gestureNames, gazes, reactions, place, body, meshes, left, top, park, slots, overlap, bowl, machine, drive }

// Where the head meets its neighbours: over the marks, at the rack, dishes
// and knobs, beside the column and folded away.
export function stations(plan) {
  const { clock, path } = plan
  const times = [0, clock.duration - 0.05]
  for (const { start, end, stops } of plan.tools.exchanges) for (const s of [...stops, { t: start }, { t: end }]) times.push(clock.firstContact + s.t)
  for (let t = clock.duration - 2.4; t < clock.duration; t += 0.2) times.push(t)
  for (const s of path.samples) if (s.start) times.push(clock.firstContact + s.t)
  return times
}

// Every gesture Mica can be given, held at its widest, against the arm and
// the props. Reactions and ears take turns, so each pairs with the rest.
export function perform(machine, scene, plan, times, found = new Map()) {
  const { arm, bodies } = machine
  const head = bodies.filter(b => b.name === 'visor' || b.name === 'neck')
  const others = [...bodies.filter(b => ['wrist', 'bearing', 'drive', 'feeder', 'funnel', 'hopper', 'forearm', 'upper arm', 'elbow', 'column'].includes(b.name)),
    ...scene.bodies]
  let i = 0
  for (const t of times) {
    const p = plan.path.pose(t)
    const face = plan.acting.at(t)
    let first = true
    for (const gesture of Object.keys(gestureNames)) for (const gaze of Object.keys(gazes)) for (const u of [0.27, 0.5, 0.72]) {
      const beat = { gesture, gaze, reaction: Object.keys(reactions)[i % 8], ears: Object.keys(fins)[i % 5], start: 0 }
      p.scout = act(face, { beat, elapsed: 2 * u, seconds: 2 })
      arm.move(p, 0.7, 'river', lenses[i++ % lenses.length])
      arm.group.updateMatrixWorld(true)
      if (first) for (const b of bodies) place(b)
      else for (const b of head) place(b)
      first = false
      for (const a of head) for (const b of others) {
        if (fixed.has(a.name + '|' + b.name)) continue
        const hit = overlap(a, b)
        const name = a.name + ' × ' + b.name
        if (hit && hit.depth > (found.get(name)?.depth ?? 0)) found.set(name, { ...hit, t, beat, ...plan.options, p: { x: p.x, y: p.y, z: p.z } })
      }
    }
  }
  return found
}

// A closed box standing on the table, as an imported model would.
export function crate(width, depth, tall) {
  const mesh = new Mesh(new BoxGeometry(width, depth, tall), new MeshStandardMaterial())
  mesh.position.z = tall / 2
  const model = new Group().add(mesh)
  model.position.set(899 + shiftRight, -113 - shiftDown, 0)
  return model
}

// The bridge machine and its plan, as far as they can be told apart.
export function bridge() {
  const rig = machine()
  const lists = new Map()
  for (const mesh of meshes(rig.group)) {
    let node = mesh
    while (!node.name) node = node.parent
    if (!lists.has(node.name)) lists.set(node.name, [])
    lists.get(node.name).push(mesh)
  }
  return { rig, bodies: [...lists].map(([name, list]) => body(name, list)) }
}
export function sweepBridge({ rig, bodies }, scene, strokes, { pour = false, step = 0.2 } = {}, found = new Map()) {
  const motion = gestures(strokes)
  const tools = pour ? undefined : schedule(motion.samples, 'sleeve', pourHeight, 'river', true)
  const clock = timeline(motion, pour, false, 1, tools)
  // The carriage rides the beam, and both tools slide through the carriage.
  const joined = new Set(['bridge|carriage', 'carriage|blade', 'carriage|dipper', 'rails|bridge', 'bridge|cable'])
  for (let t = 0; t < clock.duration; t += step) {
    const pose = drive(clock.pose, t)
    rig.move(pose, 0.6, 'river')
    rig.group.updateMatrixWorld(true)
    for (const b of bodies) place(b)
    const pairs = bodies.flatMap((a, i) => [...scene.bodies, ...bodies.slice(i + 1)].map(b => [a, b]))
    for (const [a, b] of pairs) {
      if (joined.has(a.name + '|' + b.name) || (a.name === 'rails' && b.name === 'tray frame')) continue
      // The long blade cannot reach into a corner of the glass without one
      // end over the frame, or follow its edge without its own thickness.
      const x = pose.bridge - 70, y = pose.carriage
      const aside = Math.min(x, width - x), up = Math.min(y, height - y)
      if ((a.name + b.name).includes('blade') && pose.lift < 1 && ((aside < 100 && up < 100) || Math.min(aside, up) < 8)) continue
      const hit = overlap(a, b)
      const name = a.name + ' × ' + b.name
      if (hit && hit.depth > (found.get(name)?.depth ?? 0)) found.set(name, { ...hit, t, p: pose })
    }
  }
  return found
}

// No part of the robot may pass through itself or anything on the table.
// The shapes come from the meshes that the film renders, so a new prop, a
// reshaped part or a new route is checked as soon as it is added. For a list
// with times and depths, run tests/fixtures/collisions-report.mjs.
import assert from 'node:assert/strict'
import test from 'node:test'
import { around, park, schedule } from '../src/lightbox/changer.ts'
import { gestures } from '../src/lightbox/gesture.ts'
import { pivotPath, pourHeight, shoulder } from '../src/lightbox/pivot.ts'
import { timeline } from '../src/lightbox/prelude.ts'
import { films } from './fixtures/films.mjs'
import { bridge, check, crate, film, overlap, perform, robot, stations, sweep, sweepBridge, table } from './fixtures/scene.mjs'

const machine = robot(), scene = table()
const layouts = ['sleeve', 'wheel'].flatMap(head => ['right', 'left'].map(elbow => ({ head, elbow })))

function clear(found, label) {
  const list = [...found].map(([pair, { depth, t, name, p }]) =>
    `${pair} by ${depth.toFixed(1)} px at ${t?.toFixed(2)} s ${name ?? ''} ${JSON.stringify(p)}`)
  assert.deepEqual(list, [], label)
}

test('the check finds a prop in the way of the arm and measures the overlap', () => {
  const box = crate(200, 200, 150)
  box.position.set(76 + 680, -620 - 462, 0)
  const found = new Map()
  const plan = film(films.bloom())
  const blocked = { bodies: [table(true, undefined, box).find('obstacle')] }
  check(machine, blocked, plan.path.pose(4), 4, found)
  assert.ok(found.get('wrist × obstacle').depth > 20, 'a box on the glass goes unnoticed')
  const near = crate(40, 40, 40), candle = scene.find('candle')
  near.position.set(candle.box[3] + 15, (candle.box[1] + candle.box[4]) / 2, 0)
  const beside = table(true, undefined, near)
  assert.ok(Math.abs(overlap(beside.find('candle'), beside.find('obstacle')).depth - 5) < 1)
  assert.equal(overlap(beside.find('console'), beside.find('obstacle')), undefined)
})

for (const layout of layouts)
  test(`${layout.head}, elbow ${layout.elbow}: nothing meets in any film`, () => {
    const found = new Map()
    for (const [name, strokes] of Object.entries(films)) {
      const pour = ['bloom', 'river', 'paris'].includes(name)
      const cue = name === 'tour' || name === 'storyboard' ? 'opening' : 'reveal'
      const plan = film(strokes(), { ...layout, name, cue, pour, glow: true, scout: name !== 'crescent' })
      // Long drawings repeat themselves. Look closely at the ones made to
      // reach every corner, tool and dish.
      const step = name === 'tour' || plan.duration < 60 ? 0.12 : 0.34
      sweep(machine, scene, plan, { step, onto: found })
      // The rise and the fold at the end are quick.
      sweep(machine, scene, plan, { step: 0.04, from: plan.duration - 2.6, onto: found })
    }
    clear(found, 'overlaps')
  })

test('Mica can play every gesture anywhere without touching the arm or a prop', () => {
  const found = new Map()
  for (const layout of layouts) {
    const plan = film(films.tour(), { ...layout, cue: 'reveal', glow: true })
    perform(machine, scene, plan, stations(plan).filter((_, i) => i % 7 === 0), found)
  }
  clear(found, 'gestures')
})

test('the props stand clear of each other and on the wood', () => {
  // Built into each other, or never on the table together.
  const choices = ['candle', 'flame', 'tea', 'olive sprig']
  const apart = (a, b) => (choices.includes(a) && choices.includes(b)) ||
    [['sand bowl', 'dishes'], ['sand bowl', 'turntable'], ['dishes', 'turntable'], ['console', 'knobs'], ['console', 'tray frame']]
      .some(pair => pair.includes(a) && pair.includes(b))
  for (const { bodies } of [scene, table(false)]) {
    for (const [i, a] of bodies.entries()) {
      assert.ok(a.box[2] > -2, a.name + ' is sunk into the table')
      for (const b of bodies.slice(i + 1))
        if (!apart(a.name, b.name)) assert.equal(overlap(a, b)?.depth, undefined, a.name + ' × ' + b.name)
    }
  }
})

test('an imported model of any height stays out of the way', () => {
  const found = new Map()
  // The footprint of an import is 216 px across, and it can be 308 tall.
  const arm = { ...machine, pairs: [] }
  for (const tall of [99, 101, 308]) {
    const crowded = { bodies: [table(true, crate(152, 152, tall)).find('model')] }
    for (const layout of layouts)
      sweep(arm, crowded, film(films.tour(), { ...layout, name: tall + ' px', cue: 'reveal' }), { step: 0.15, onto: found })
  }
  clear(found, 'model')
})

test('the bridge clears the table, and its cable drags over nothing', () => {
  const rails = bridge(), found = new Map()
  for (const name of ['bloom', 'valley', 'Night Watch'])
    for (const props of [table(false), table(false, crate(152, 152, 308))])
      sweepBridge(rails, props, films[name](), { pour: name === 'bloom', step: 0.3 }, found)
  clear(found, 'bridge')
})

test('transfers pass round the column without a jump or a change of elbow', () => {
  const strokes = films.tour()
  for (const { head, elbow } of layouts) {
    const { path, clock, tools } = film(strokes, { head, elbow, cue: 'opening' })
    let last, speed, fastest = 0, jolt = 0
    for (let t = 0; t <= clock.duration; t += 1 / 120) {
      const p = path.pose(t)
      assert.equal(p.joint < 0, elbow === 'right')
      assert.ok(Math.hypot(p.x - shoulder.x, p.y - shoulder.y) > 154, `too close to the column at ${t}`)
      if (last) {
        const v = [p.x - last.x, p.y - last.y]
        fastest = Math.max(fastest, Math.hypot(...v))
        if (speed) jolt = Math.max(jolt, Math.hypot(v[0] - speed[0], v[1] - speed[1]))
        speed = v
      }
      last = p
    }
    assert.ok(fastest < 52 && jolt < 12, `${fastest} ${jolt}`)
    for (const { stops } of tools.exchanges) for (const [i, b] of stops.entries())
      if (i && b.bow) assert.ok(b.bow < 260, 'a detour as long as the trip itself')
  }
  // The planner keeps its own copy of where the column stands.
  assert.equal(around({ x: shoulder.x - 400, y: shoulder.y + 158 }, { x: shoulder.x + 400, y: shoulder.y + 158 }), 0)
  assert.ok(around({ x: 850, y: -143 }, park) > 20)
})

test('a mark that runs off the glass stops the tool at the edge and keeps its time', () => {
  const marks = over => [{ tool: 'finger', radius: 12, points: [[300, 800], [340, 924 + over]] }]
  const motion = gestures(marks(30))
  const tools = schedule(motion.samples, 'sleeve', pourHeight)
  const clock = timeline(motion, false, true, 1, tools)
  const path = pivotPath(motion.samples, clock)
  for (const s of motion.samples) {
    const p = path.pose(clock.firstContact + s.t)
    assert.ok(Math.abs(p.y - Math.min(s.y, 924)) < 1e-9 && Math.abs(p.x - s.x) < 1e-9 && p.z === 0)
  }
})

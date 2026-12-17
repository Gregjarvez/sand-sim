// node --experimental-strip-types tests/fixtures/collisions-report.mjs [near]
// Sweep every built-in film on every machine and list what touches what.
import { films } from './films.mjs'
import { film, robot, sweep, table } from './scene.mjs'

const reach = Number(process.argv[2] ?? 0)
const only = process.argv[3]
const machine = robot(), scene = table()
const found = new Map()
for (const head of ['sleeve', 'wheel'])
  for (const elbow of ['right', 'left']) {
    const mine = new Map()
    for (const [name, strokes] of Object.entries(films)) {
      if (only && !name.includes(only)) continue
      const start = performance.now()
      const plan = film(strokes(), { head, elbow, name, cue: name === 'tour' ? 'opening' : 'reveal', glow: true, pour: ['bloom', 'river', 'paris'].includes(name) })
      sweep(machine, scene, plan, { step: Number(process.argv[4] ?? 1 / 8), reach, onto: mine })
      console.error(name, head, elbow, plan.duration.toFixed(1) + ' s', (performance.now() - start).toFixed(0) + ' ms')
    }
    console.log('\n' + head + ', elbow ' + elbow)
    for (const [pair, hit] of [...mine].sort((a, b) => b[1].depth - a[1].depth))
      console.log(hit.depth.toFixed(1).padStart(7), pair.padEnd(28), hit.name.padEnd(18), hit.t.toFixed(2).padStart(7) + ' s',
        hit.meshes.map(m => m.geometry.type.replace('Geometry', '') + '(' + [...m.getWorldPosition(m.position.clone())].map((v, i) => Math.round(v + [-76, 620, 0][i]) * (i === 1 ? -1 : 1)) + ')').join(' '),
        JSON.stringify(hit.p, (k, v) => typeof v === 'number' ? Math.round(v) : v), hit.count)
  }

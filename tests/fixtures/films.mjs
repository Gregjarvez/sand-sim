import { compose } from '../../src/story/composition.ts'
import { crescent } from '../../src/drawing/examples/crescent.ts'
import { lotus } from '../../src/drawing/examples/lotus.ts'
import { nightWatch } from '../../src/drawing/examples/nightWatch.ts'
import { firstDrawing, pattern } from '../../src/drawing/patterns.ts'
import { performanceScenes, performanceTitle } from '../../src/drawing/examples/performance.ts'
import { height, width } from '../../src/sand/sand.ts'
import { valley } from '../../src/drawing/examples/valley.ts'
import { examples } from '../../src/storyboard/sequenceExamples.ts'
import { compileSequence } from '../../src/ai/sequence.ts'
import { threeTools } from './three-tools.ts'

const kinds = [
  {}, { tip: 'ball' }, { tip: 'rake' }, { tool: 'blend', radius: 90 }, { tool: 'palm', radius: 90 }, { action: 'lift' },
  { action: 'pour', radius: 42 }, { action: 'pour' }, { action: 'pour', radius: 4 }, { action: 'pour', clump: true },
]
const spots = [[6, 6], [width - 6, 6], [width - 6, height - 6], [6, height - 6], [width / 2, 6], [6, height / 2], [width - 6, height / 2]]

// Every tool at every corner, with a different sand on each pass, so the
// arm sees all ten dishes, every rack slot and both ends of its reach.
export function tour() {
  const sands = ['river', 'ivory', 'basalt', 'garnet', 'marble', 'desert', 'quartz', 'gravel', 'coral', 'starry']
  return kinds.flatMap((kind, i) => spots.map(([x, y], j) => ({
    tool: 'finger', radius: 12, material: sands[(i + j) % sands.length],
    points: [[x, y], [x + (x > width / 2 ? -60 : 60), y + (y > height / 2 ? -40 : 40)]], ...kind,
  })))
}
export const films = {
  bloom: () => pattern(firstDrawing),
  river: () => pattern({ ...firstDrawing, pattern: 'river' }),
  paris: () => pattern({ ...firstDrawing, pattern: 'paris' }),
  valley, crescent, lotus, threeTools, tour,
  'Night Watch': () => compose('Night Watch', nightWatch()),
  'The Last Light': () => compose(performanceTitle, performanceScenes()),
  storyboard: () => compileSequence(examples[0]),
  'second storyboard': () => compileSequence(examples[2]),
}

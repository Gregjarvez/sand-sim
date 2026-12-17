import { get } from '../dom.ts'
import type { Art } from '../editor.ts'

const grains = (count: number) => count ? ' · ' + (count / 1e6).toFixed(1) + 'M grains' : ''

// Name the simulation under the drawing and how many grains it moves.
export function showSolver(art: Pick<Art, 'layered' | 'grainCount' | 'backend'>) {
  const label = get('solver')
  if (art.layered) {
    label.textContent = 'Layers' + grains(art.grainCount)
    label.title = 'Flat grain simulation on bare glass'
    return
  }
  label.textContent = (art.backend === '3d' ? '3D' : '2D') + grains(art.grainCount)
  label.title =
    art.backend === '3d' ? '3D grain simulation on WebGPU' : label.dataset.reason || '2D grain simulation'
}

import { get } from '../dom.ts'
import type { Art } from '../editor.ts'

// Name the simulation under the drawing and how many grains it moves.
export function showSolver(art: Pick<Art, 'layered' | 'grainCount' | 'backend'>) {
  const label = get('solver')
  if (art.layered) {
    label.textContent = 'Layers · ' + (art.grainCount / 1e6).toFixed(2) + 'M grains'
    label.title = 'Planar grain simulation on bare glass'
    return
  }
  label.textContent = (art.backend === '3d' ? '3D' : '2D') + ' · ' + (art.grainCount / 1e6).toFixed(2) + 'M grains'
  label.title =
    art.backend === '3d' ? 'Kare grain physics on WebGPU' : label.dataset.reason || '2D grain simulation'
}

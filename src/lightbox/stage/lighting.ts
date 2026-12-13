import type { DirectionalLight, HemisphereLight, Scene, WebGLRenderer } from 'three'
import type { Setting } from '../film.ts'

export function illuminate(
  setting: Setting,
  renderer: WebGLRenderer,
  scene: Scene,
  key: DirectionalLight,
  fill: HemisphereLight,
  pivot = false,
) {
  const sun = setting === 'morning'
  const rain = setting === 'rain'
  renderer.toneMappingExposure = sun ? 1.24 : 1.18
  scene.environmentIntensity = pivot ? 0.76 : 0.56
  key.color.set(sun ? '#ffe2b9' : rain ? '#ffcd91' : '#ffdbaf')
  key.intensity = sun ? 4.6 : rain ? 3.2 : 3.9
  key.shadow.radius = sun ? 5 : 10
  fill.color.set(rain ? '#a8d5ff' : sun ? '#fff4df' : '#ffe5ce')
  fill.groundColor.set(rain ? '#896f70' : '#c49066')
  fill.intensity = rain ? 1.85 : sun ? 0.92 : 0.78
}

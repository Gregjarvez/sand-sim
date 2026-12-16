import type { DirectionalLight, HemisphereLight, Scene, SpotLight, WebGLRenderer } from 'three'
import type { Setting } from '../tools/film.ts'
import type { Look } from './scenery.ts'

// The area light needs the average over the whole diffuser. Shrinking
// directly to one pixel can sample just the centre, making the brass
// flash when a stroke crosses it. A small grid suffices on the blurred bed.
export function paneMeter() {
  const meter = document.createElement('canvas').getContext('2d', { alpha: false, willReadFrequently: true })!
  const width = 40, height = 28
  meter.canvas.width = width
  meter.canvas.height = height
  meter.globalCompositeOperation = 'copy'
  return (halo: HTMLCanvasElement) => {
    meter.drawImage(halo, 0, 0, width, height)
    const rgba = meter.getImageData(0, 0, width, height).data
    let total = 0
    for (let i = 0; i < rgba.length; i += 4) {
      total += 0.3 * rgba[i] + 0.6 * rgba[i + 1] + 0.1 * rgba[i + 2]
    }
    return total / (255 * width * height)
  }
}

export interface Lights {
  key: DirectionalLight
  fill: HemisphereLight
  // Low sun through a window, with the sash and leaves in its beam.
  sun?: SpotLight
  // A lamp beyond the far left corner of the table.
  lamp?: SpotLight
}

// Light the table for a setting. With a photographed room the probe does
// the ambient work, so the lamps only add what the room's own windows and
// lamps would throw across the desk.
export function illuminate(
  setting: Setting,
  renderer: WebGLRenderer,
  scene: Scene,
  { key, fill, sun, lamp }: Lights,
  pivot = false,
  look?: Look,
) {
  const morning = setting === 'morning'
  const rain = setting === 'rain'
  if (!look) {
    renderer.toneMappingExposure = morning ? 1.24 : 1.18
    scene.environmentIntensity = pivot ? 0.76 : 0.56
    key.visible = true
    key.color.set(morning ? '#ffe2b9' : rain ? '#ffcd91' : '#ffdbaf')
    key.intensity = morning ? 4.6 : rain ? 3.2 : 3.9
    key.shadow.radius = morning ? 5 : 10
    fill.color.set(rain ? '#a8d5ff' : morning ? '#fff4df' : '#ffe5ce')
    fill.groundColor.set(rain ? '#896f70' : '#c49066')
    fill.intensity = rain ? 1.85 : morning ? 0.92 : 0.78
    if (lamp) {
      lamp.visible = !morning
      lamp.castShadow = false
      lamp.color.set('#ffd39a')
      lamp.intensity = rain ? 2.6e7 : 1.4e7
    }
    if (sun) sun.visible = false
    return
  }
  if (!sun || !lamp) return
  renderer.toneMappingExposure = look.exposure
  scene.environmentIntensity = look.environment
  if (morning) {
    // Hard, warm sun. The room fills the shadows with its own colour.
    key.visible = false
    sun.visible = true
    sun.color.set('#ffdcaa')
    sun.intensity = 5.2
    sun.shadow.radius = 2.5
    fill.color.set('#fff1dc')
    fill.groundColor.set('#a87a52')
    fill.intensity = 0.35
    lamp.visible = false
  } else if (rain) {
    // A grey window behind the table: soft, cool and from the far side,
    // so the brass and the rails catch a rim of sky.
    key.visible = true
    sun.visible = false
    key.color.set('#cfe0ff')
    key.intensity = 2.3
    key.shadow.radius = 16
    fill.color.set('#bcd6ff')
    fill.groundColor.set('#5d5352')
    fill.intensity = 0.45
    lamp.visible = true
    lamp.castShadow = false
    lamp.color.set('#ffb36b')
    lamp.intensity = 0.9e7
  } else {
    // One tungsten lamp over the far left corner pools on the table and
    // leaves the room dark. A weak key keeps the machine's shadow.
    key.visible = true
    sun.visible = false
    key.color.set('#ffc48a')
    key.intensity = 0.9
    key.shadow.radius = 9
    fill.color.set('#ffcf9e')
    fill.groundColor.set('#2a1a12')
    fill.intensity = 0.12
    lamp.visible = true
    lamp.castShadow = true
    lamp.color.set('#ffae5c')
    lamp.intensity = 2.5e7
  }
}

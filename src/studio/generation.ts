import { controls, type Panel } from './controls.ts'

// A new photo drawing starts on layered glass, regardless of the current drawing.
// Offer the same controls in the scene and the response schema.
export const photoControls = controls.filter(id => id !== 'pour' && id !== 'feed')

export function generationScene(scene: { controls: Panel }) {
  return JSON.stringify({
    ...scene,
    surface: 'layered glass',
    controls: Object.fromEntries(photoControls.map(id => [id, scene.controls[id]])),
  })
}

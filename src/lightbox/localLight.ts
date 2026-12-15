// The local light a frame of film is lit with, and how a renderer applies
// it. Kept free of imports so every renderer can use it.

// x, y and sigma in glass pixels, and the gain at the centre.
export type Pool = [number, number, number, number]
export type GlowField = {
  // Brightness of the whole panel, 1 being the table's normal light.
  level: number
  // Under the glass: the pool behind the tool, the swell behind the subject
  // and the slight hold over the detail kept for the reveal.
  pools: [Pool, Pool, Pool]
  // Mica's lamp lights the sand's surface. It never shines through.
  lamp: Pool
}
const none: Pool = [0, 0, 1, 0]
export const evenLight: GlowField = { level: 1, pools: [none, none, none], lamp: none }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))

export function poolAt([px, py, sigma, gain]: Pool, x: number, y: number) {
  return gain && gain * Math.exp(-((x - px) ** 2 + (y - py) ** 2) / (2 * sigma * sigma))
}

// The panel's gain at a point on the glass, kept within 0.6 to 1.35, about 40% either side of normal.
export function panelAt(field: GlowField, x: number, y: number) {
  let gain = 1
  for (const pool of field.pools) gain += poolAt(pool, x, y)
  return clamp(field.level * gain, 0.6, 1.35)
}

// Raise a channel by the panel's extra light without clipping it: the
// excess over the table's normal light rolls off before it reaches white.
export function rollOff(normal: number, lit: number) {
  if (lit <= normal) return lit
  const room = Math.max(1e-3, 1 - normal)
  return normal + room * (1 - Math.exp(-(lit - normal) / room))
}

// The flat uniform block the shaders read: level, three pools, the lamp.
export function glowUniforms(field: GlowField) {
  return [field.level, ...field.pools.flat(), ...field.lamp]
}

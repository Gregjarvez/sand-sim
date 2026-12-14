import { release, streamDuration } from './prelude.ts'

export const heads = { sleeve: 'Guided quill', wheel: 'Metering wheel' }
export type Head = keyof typeof heads
// Reservoir brackets reach past the visor. The metering outlet stays
// on its original axis for tool pickup and deposition.
export const hopperReach = 130
export const wheelOffset = 86
// Six pockets, eight complete turns per hopper. Hold each parcel until
// its pocket reaches the outlet, then empty it over the remaining arc.
const period = streamDuration / 48
export function wheelAngle(t: number) {
  return (Math.PI / 3) * Math.max(0, Math.min(48, (t - release) / period))
}

export function wheelRelease(start: number) {
  const remaining = 1 - (((start - release) / period) % 1)
  return start + 0.38 * remaining * period
}

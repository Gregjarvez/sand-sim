import { scale } from './film.ts'

// Distances on the glass are in table pixels. The screw advances 8 mm per turn.
export const gap = 9 * scale
export const stroke = 14 * scale
export const lead = 8 * scale
export const longMove = 25 * scale
export const strokeTime = 0.24
export const gateTime = 0.045
export const flight = Math.sqrt(2 * 9 / 9810)
export const drain = gateTime + flight

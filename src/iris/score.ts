// Clock in landings. The offset puts a short free fall before the first note.
export const lead = 0.14
export const pitch = 4.9
export const radius = 0.79
export const tau = 2 * Math.PI
export const clamp = (n: number) => Math.min(1, Math.max(0, n))
export function smooth(x: number) {
  const u = clamp(x)
  return u * u * (3 - 2 * u)
}

// One ballistic arc joined to a short, damped spring compression. At the
// join, match both velocities and heights to avoid a pop when the loop wraps.
const contact = 0.093
const compression = 0.34
const lift = 7.65
const drop = pitch + lift - compression
const incoming = (lift - 2 * drop) / (1 - contact)
const outgoing = lift / (1 - contact)

export function altitude(t: number) {
  const floor = Math.floor(t)
  const f = t - floor
  const u = f / contact
  const v = (f - contact) / (1 - contact)
  const height =
    f < contact
      ? -compression * smooth(u) + contact * u * (1 - u) * (incoming * (1 - u) - outgoing * u)
      : -compression + v * (lift - drop * v)
  return radius + height - floor * pitch
}

// Smooth the camera over a small part of the adjacent arcs. Sampling the
// continuous curve keeps the camera identical on a seek and a live run.
export function follow(t: number) {
  let sum = 0
  for (let i = -10; i <= 10; i++) sum += altitude(t + i * 0.023) * (11 - Math.abs(i))
  return sum / 121
}

// RGB contribution from the lamp before the sand absorbs it. The bed
// adds [24, 12, 7] on clear glass. Keep the original warm lamp at 35°.
export type Backlight = readonly [number, number, number]
export const defaultHue = 35
export const defaultTint = 35

export function backlight(hue = defaultHue, tint = defaultTint): Backlight {
  // HSV at fixed peak output, with enough white left at full tint for
  // the fine gradations in thin sand to remain visible.
  const channel = (offset: number) => {
    const k = (offset + hue / 60) % 6
    return Math.floor(268 - 1.8 * tint * Math.max(0, Math.min(k, 4 - k, 1)))
  }
  return [channel(5) - 24, channel(3) - 12, channel(1) - 7]
}

// Colour of the unobstructed diffuser, including the light reflected
// by the glass. Used by the dial swatch and the light on the arm.
export function diffuser([r, g, b]: Backlight): Backlight {
  return [r + 24, g + 12, b + 7]
}

// Smoothly crossfade two backlight colours during blended shot transitions.
export function blendLamp(from: Backlight, to: Backlight, u: number): Backlight {
  const k = Math.max(0, Math.min(1, u))
  const e = k * k * (3 - 2 * k)
  return [
    from[0] + (to[0] - from[0]) * e,
    from[1] + (to[1] - from[1]) * e,
    from[2] + (to[2] - from[2]) * e,
  ]
}

export const warmLight = backlight()

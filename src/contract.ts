export type Motion = 'orbit' | 'spiral' | 'bloom' | 'wave'
export const films = ['sandfall', 'vortex', 'loom', 'blossom'] as const
export type Film = (typeof films)[number]
export interface Shot {
  // The original sand shots omit this discriminator.
  scene?: 'iris' | Film
  motion: Motion
  seed: number
  duration: number // seconds, 4–30
  sand: string // #rrggbb
  accent: string // #rrggbb
  mix: number // 0–1 strength of second colour (two halves of bed)
  coarseness: number // 0–1 share of whole crystals among fine clusters
  teeth: number // 1–7
  depth: number // 0–1
  turns: number // integer 1–12
  zoom: number // 0.8–4, at 1 the circular tray fills 94% of short side
  light: number // degrees
}
export interface Engine {
  readonly name: string
  readonly grains: number
  // Canvas dimensions set by caller BEFORE creation. Never resize in engine.
  // Absolute seconds. Reset automatically on time reversal or when any shot
  // field changes. Same shot + increasing time should advance incrementally.
  // Offline renders can supply a frame interval for shutter integration.
  render(shot: Shot, seconds: number, interval?: number): Promise<void>
  dispose(): void
}
export type CreateEngine = (canvas: HTMLCanvasElement) => Promise<Engine>
export interface Movie {
  width: number
  height: number
  fps: 30 | 60
  audio: boolean
  // Render mono at 48 kHz for the full movie, reserving trim samples at the end for AAC padding.
  customAudio?: (seconds: number, trim: number) => AudioBuffer
  scrapeGain?: Float32Array<ArrayBuffer>
  bounce?: boolean
}
export type Encode = (
  shot: Shot,
  movie: Movie,
  create: CreateEngine,
  progress: (fraction: number) => void,
  signal: AbortSignal,
) => Promise<Blob>

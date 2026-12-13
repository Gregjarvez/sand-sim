// Where a Lightbox film is posted. Every format is cut from the same
// vertical 1080 × 1920 picture, so the camera and drawing never change.
export const formats = {
  vertical: { name: 'Vertical 9:16', width: 1080, height: 1920, platforms: 'TikTok · Reels · Shorts' },
  feed: { name: 'Feed 4:5', width: 1080, height: 1350, platforms: 'Instagram and Facebook feed · centre crop' },
  square: { name: 'Square 1:1', width: 1080, height: 1080, platforms: 'Square posts · centre crop' },
} as const
export type Format = keyof typeof formats

export const qualities = {
  final: { name: '1080p · 60 fps', scale: 1, fps: 60 },
  standard: { name: '1080p · 30 fps', scale: 1, fps: 30 },
  draft: { name: '720p · 30 fps · draft', scale: 2 / 3, fps: 30 },
} as const
export type Quality = keyof typeof qualities

export const timelapse = {
  1: 'Natural time',
  2: 'Time-lapse 2×',
  4: 'Time-lapse 4×',
  8: 'Time-lapse 8×',
} as const
export type Speed = keyof typeof timelapse

// Pixel size of a format at a quality. H.264 needs even dimensions.
export function frameSize(format: Format, quality: Quality) {
  const { width, height } = formats[format]
  const even = (n: number) => 2 * Math.round((n * qualities[quality].scale) / 2)
  return { width: even(width), height: even(height) }
}

// The part of the 1080 × 1920 picture that a format keeps, centred.
export function crop(format: Format) {
  const { width, height } = formats[format]
  return { x: 0, y: (1920 - height) / 2, width, height }
}

// Rough H.264 size for the summary, using the encoder's own bitrate rule.
export function estimateBytes(width: number, height: number, fps: number, seconds: number, audio: boolean) {
  const video = Math.min(80_000_000, Math.max(1_000_000, width * height * fps * 0.4))
  return ((video + (audio ? 192_000 : 0)) * seconds) / 8
}

export function formatBytes(bytes: number) {
  return bytes >= 1e9 ? (bytes / 1e9).toFixed(1) + ' GB' : Math.max(1, Math.round(bytes / 1e6)) + ' MB'
}

export function formatTime(seconds: number) {
  if (seconds < 60) return seconds.toFixed(1) + 's'
  const whole = Math.round(seconds)
  const h = Math.floor(whole / 3600),
    m = Math.floor((whole % 3600) / 60),
    s = String(whole % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

// A file name that sorts by date and says what is inside.
export function fileName(title: string, format: Format, extension: string, date = new Date(), suffix = '') {
  const slug =
    title
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'lightbox'
  const pad = (n: number) => String(n).padStart(2, '0')
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`
  const ratio = { vertical: '9x16', feed: '4x5', square: '1x1' }[format]
  return `sand-${slug}-${ratio}${suffix ? '-' + suffix : ''}-${stamp}.${extension}`
}

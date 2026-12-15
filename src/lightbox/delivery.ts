// Where a Lightbox film is posted. A film is framed either upright or
// across, by its own camera. The feed and square formats are centre crops
// of the film's picture, so the camera and drawing never change between them.
export const orientations = {
  portrait: { name: 'Vertical 9:16', width: 1080, height: 1920 },
  landscape: { name: 'Landscape 16:9', width: 1920, height: 1080 },
} as const
export type Orientation = keyof typeof orientations

// Each format belongs to one orientation, except square, which is cut from
// either. The first format of an orientation is its full picture.
export const formats = {
  vertical: { name: 'Vertical 9:16', width: 1080, height: 1920, platforms: 'TikTok · Reels · Shorts', from: 'portrait' },
  landscape: { name: 'Landscape 16:9', width: 1920, height: 1080, platforms: 'YouTube · desktop, TV and embeds', from: 'landscape' },
  feed: { name: 'Feed 4:5', width: 1080, height: 1350, platforms: 'Instagram and Facebook feed · centre crop', from: 'portrait' },
  square: { name: 'Square 1:1', width: 1080, height: 1080, platforms: 'Square posts · centre crop', from: 'either' },
} as const
export type Format = keyof typeof formats

export const fullFormat = { portrait: 'vertical', landscape: 'landscape' } as const satisfies Record<Orientation, Format>

export function fits(format: Format, orientation: Orientation) {
  const from = formats[format].from
  return from === 'either' || from === orientation
}

// The orientation a format is cut from, given the film's current one.
export function orientationOf(format: Format, current: Orientation): Orientation {
  const from = formats[format].from
  return from === 'either' ? current : from
}

// 4K renders the 3D set at 3840 pixels across its long side. YouTube gives
// 4K uploads a better codec and bitrate, which also helps 1080p viewers.
export const qualities = {
  final: { name: '1080p · 60 fps', scale: 1, fps: 60 },
  standard: { name: '1080p · 30 fps', scale: 1, fps: 30 },
  uhd: { name: '4K · 2160p · 60 fps', scale: 2, fps: 60 },
  uhd30: { name: '4K · 2160p · 30 fps', scale: 2, fps: 30 },
  draft: { name: '720p · 30 fps · draft', scale: 2 / 3, fps: 30 },
} as const
export type Quality = keyof typeof qualities

export const timelapse = {
  1: 'Natural time',
  2: 'Time-lapse 2×',
  4: 'Time-lapse 4×',
  8: 'Time-lapse 8×',
  12: 'Time-lapse 12×',
} as const
export type Speed = keyof typeof timelapse

const even = (n: number) => 2 * Math.round(n / 2)

// Pixel size of a format at a quality. H.264 needs even dimensions.
export function frameSize(format: Format, quality: Quality) {
  const { width, height } = formats[format]
  const { scale } = qualities[quality]
  return { width: even(width * scale), height: even(height * scale) }
}

// The whole picture a format is cut from, at a quality.
export function pictureSize(orientation: Orientation, quality: Quality) {
  const { width, height } = orientations[orientation]
  const { scale } = qualities[quality]
  return { width: even(width * scale), height: even(height * scale) }
}

// The part of the film's 1080p picture that a format keeps, centred.
export function crop(format: Format, orientation: Orientation = orientationOf(format, 'portrait')) {
  const picture = orientations[orientation]
  const { width, height } = formats[format]
  return { x: (picture.width - width) / 2, y: (picture.height - height) / 2, width, height }
}

// The encoder's bitrate rule, shared with the summary's size estimate.
export function videoBitrate(width: number, height: number, fps: number) {
  return Math.round(Math.min(80_000_000, Math.max(1_000_000, width * height * fps * 0.4)))
}

// Rough H.264 size for the summary.
export function estimateBytes(width: number, height: number, fps: number, seconds: number, audio: boolean) {
  return ((videoBitrate(width, height, fps) + (audio ? 192_000 : 0)) * seconds) / 8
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

const ratios: Record<Format, string> = { vertical: '9x16', landscape: '16x9', feed: '4x5', square: '1x1' }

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
  return `sand-${slug}-${ratios[format]}${suffix ? '-' + suffix : ''}-${stamp}.${extension}`
}

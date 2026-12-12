import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny'
import type { Encode, Engine } from '../contract.ts'
import { soundtrack } from '../sound.ts'
import { sampleRate } from '../audio/track.ts'

// Allow for two packets of AAC encoder padding in Chrome on macOS.
const aacPadding = 2 * 1024
const monoQuality = new Quality({ bitrate: 128_000 })
const stereoQuality = new Quality({ bitrate: 192_000 })

async function aacTrack(mix: AudioBuffer) {
  const channels = mix.numberOfChannels
  const quality = channels === 2 ? stereoQuality : monoQuality
  if (await canEncodeAudio('aac', { sampleRate, numberOfChannels: channels, quality })) {
    return { mix, quality }
  }
  if (channels === 2 && (await canEncodeAudio('aac', { sampleRate, numberOfChannels: 1, quality: monoQuality }))) {
    const mono = new AudioBuffer({ sampleRate, numberOfChannels: 1, length: mix.length })
    const channel = mono.getChannelData(0),
      left = mix.getChannelData(0),
      right = mix.getChannelData(1)
    for (let i = 0; i < mix.length; i++) channel[i] = (left[i] + right[i]) / 2
    return { mix: mono, quality: monoQuality }
  }
  throw new Error('AAC audio export is unavailable. Turn off audio or use Chrome on macOS.')
}

export const encode: Encode = async (shot, movie, create, progress, signal) => {
  signal.throwIfAborted()
  const scene = { ...shot }
  const { width, height, fps, audio } = movie
  const forward = Math.round(scene.duration * fps)
  const frames = movie.bounce ? 2 * forward : forward
  if (!Number.isSafeInteger(frames) || frames < 1) throw new Error('Choose a longer shot duration.')
  if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n % 2 === 0)) {
    throw new Error('H.264 requires positive, even pixel dimensions.')
  }
  progress(0)
  signal.throwIfAborted()

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error('MP4 export needs WebCodecs. Open the studio in Chrome over HTTPS or localhost.')
  }
  const bitrate = Math.round(Math.min(80_000_000, Math.max(1_000_000, width * height * fps * 0.4)))
  const quality = new Quality({ bitrate })
  const videoError = `Can't encode H.264 at ${width}×${height}, ${fps} fps. Try a smaller size or 30 fps in Chrome.`
  if (!(await canEncodeVideo('avc', { width, height, frameRate: fps, quality }))) throw new Error(videoError)
  signal.throwIfAborted()
  if (audio && (typeof AudioEncoder === 'undefined' || typeof AudioBuffer === 'undefined')) {
    throw new Error('AAC audio export is unavailable. Turn off audio or use Chrome on macOS.')
  }
  const track = audio
    ? await aacTrack(
        movie.customAudio
          ? movie.customAudio(frames / fps, aacPadding)
          : soundtrack(scene, movie.bounce, aacPadding),
      )
    : undefined
  signal.throwIfAborted()

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const composite = movie.bounce ? document.createElement('canvas') : canvas
  composite.width = width
  composite.height = height
  const ctx = movie.bounce ? composite.getContext('2d', { alpha: false }) : null
  if (movie.bounce && !ctx) throw Error('Unable to create a loop canvas.')
  const stack: VideoFrame[] = []
  const target = new BufferTarget()
  const output = new Output({ format: new Mp4OutputFormat(), target })
  const video = new CanvasSource(composite, { codec: 'avc', quality })
  output.addVideoTrack(video, { frameRate: fps })
  const sound = track ? new AudioBufferSource({ codec: 'aac', quality: track.quality }) : null
  if (sound) output.addAudioTrack(sound)

  let engine: Engine | undefined
  try {
    await output.start()
    if (sound && track) {
      try {
        signal.throwIfAborted()
        await sound.add(track.mix)
        sound.close()
      } catch (cause) {
        signal.throwIfAborted()
        throw new Error('Could not export the soundtrack. Try turning off audio.', { cause })
      }
    }

    signal.throwIfAborted()
    engine = await create(canvas)
    let written = 0
    const write = async () => {
      signal.throwIfAborted()
      try {
        await video.add(written / fps, 1 / fps)
      } catch (cause) {
        signal.throwIfAborted()
        throw new Error(videoError, { cause })
      }
      signal.throwIfAborted()
      progress(++written / (frames + 1))
    }
    for (let i = 0; i < forward; i++) {
      signal.throwIfAborted()
      await engine.render(scene, i / fps, 1 / fps)
      // Capture in this task, before WebGPU can present and clear the texture.
      ctx?.drawImage(canvas, 0, 0)
      await write()
    }
    if (ctx) {
      // Render short runs forwards, then consume them backwards. This trades
      // replay time for a bounded frame cache (about 96 MiB at 1080p).
      // 0..N-1, N..1 visits each turnaround once, even across the loop seam.
      const batch = Math.max(1, Math.min(48, Math.floor((96 * 1024 ** 2) / (width * height * 4))))
      for (let end = forward; end > 0; end -= batch) {
        for (let i = Math.max(1, end - batch + 1); i <= end; i++) {
          signal.throwIfAborted()
          await engine.render(scene, i / fps, 1 / fps)
          stack.push(new VideoFrame(canvas, { timestamp: Math.round((1e6 * i) / fps) }))
        }
        while (stack.length) {
          const frame = stack.pop()!
          try {
            ctx.drawImage(frame, 0, 0)
          } finally {
            frame.close()
          }
          await write()
        }
      }
    }
    signal.throwIfAborted()
    await output.finalize()
    signal.throwIfAborted()
    if (!target.buffer?.byteLength) throw new Error('MP4 export produced an empty file.')
    const blob = new Blob([target.buffer], { type: 'video/mp4' })
    progress(1)
    return blob
  } finally {
    for (const frame of stack) frame.close()
    try {
      if (output.state !== 'finalized') await output.cancel()
    } finally {
      engine?.dispose()
      canvas.width = canvas.height = 0
      composite.width = composite.height = 0
    }
  }
}

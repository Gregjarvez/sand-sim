import {
  AudioSample,
  AudioSampleSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny'
import { sampleRate } from '../audio/track.ts'

// Draws one frame of the film into the canvas it was created for.
export interface Engine {
  // Absolute seconds, increasing frame by frame, with the frame interval for
  // shutter integration.
  render(seconds: number, interval: number): Promise<void>
  dispose(): void
}
export type CreateEngine = (canvas: HTMLCanvasElement) => Promise<Engine>
export interface Movie {
  duration: number // seconds
  width: number
  height: number
  fps: 30 | 60
  // Render 48 kHz mono or stereo planar PCM, reserving trim samples at the
  // end for AAC padding. Leave out for a silent film.
  audio?: (seconds: number, trim: number) => Promise<Float32Array[]>
}

// Allow for two packets of AAC encoder padding in Chrome on macOS.
const aacPadding = 2 * 1024
const monoQuality = new Quality({ bitrate: 128_000 })
const stereoQuality = new Quality({ bitrate: 192_000 })

async function aacTrack(pcm: Float32Array[]) {
  const quality = pcm.length === 2 ? stereoQuality : monoQuality
  if (await canEncodeAudio('aac', { sampleRate, numberOfChannels: pcm.length, quality })) return { pcm, quality }
  if (pcm.length === 2 && (await canEncodeAudio('aac', { sampleRate, numberOfChannels: 1, quality: monoQuality }))) {
    // Fold the right channel into the left in place. A long film's mix is
    // hundreds of megabytes, so avoid a second copy.
    const [left, right] = pcm
    for (let i = 0; i < left.length; i++) left[i] = (left[i] + right[i]) / 2
    return { pcm: [left], quality: monoQuality }
  }
  throw new Error('AAC audio export is unavailable. Turn off audio or use Chrome on macOS.')
}

// Feed the encoder a second at a time, so the soundtrack is never copied
// whole into one more buffer however long the film is.
async function addSound(source: AudioSampleSource, pcm: Float32Array[], signal: AbortSignal) {
  const step = sampleRate
  const length = pcm[0].length
  for (let start = 0; start < length; start += step) {
    signal.throwIfAborted()
    const frames = Math.min(step, length - start)
    const data = new Float32Array(frames * pcm.length)
    pcm.forEach((channel, i) => data.set(channel.subarray(start, start + frames), i * frames))
    const sample = new AudioSample({
      data,
      format: 'f32-planar',
      numberOfChannels: pcm.length,
      sampleRate,
      timestamp: start / sampleRate,
    })
    try {
      await source.add(sample)
    } finally {
      sample.close()
    }
  }
}

// Without a sink the whole MP4 is assembled in memory and returned. With
// one, it is streamed out as it encodes and the sink is closed at the end.
export async function encode(
  movie: Movie,
  create: CreateEngine,
  progress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<Blob>
export async function encode(
  movie: Movie,
  create: CreateEngine,
  progress: (fraction: number) => void,
  signal: AbortSignal,
  sink: WritableStream,
): Promise<void>
export async function encode(
  movie: Movie,
  create: CreateEngine,
  progress: (fraction: number) => void,
  signal: AbortSignal,
  sink?: WritableStream,
): Promise<Blob | void> {
  signal.throwIfAborted()
  const { duration, width, height, fps, audio } = movie
  const frames = Math.round(duration * fps)
  if (!Number.isSafeInteger(frames) || frames < 1) throw new Error('Choose a longer film.')
  if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n % 2 === 0)) {
    throw new Error('H.264 requires positive, even pixel dimensions.')
  }
  progress(0)
  signal.throwIfAborted()

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error('MP4 export needs WebCodecs. Open Sand Studio in Chrome over HTTPS or localhost.')
  }
  const bitrate = Math.round(Math.min(80_000_000, Math.max(1_000_000, width * height * fps * 0.4)))
  const quality = new Quality({ bitrate })
  const videoError = `Can't encode H.264 at ${width}×${height}, ${fps} fps. Try a smaller size or 30 fps in Chrome.`
  if (!(await canEncodeVideo('avc', { width, height, frameRate: fps, quality }))) throw new Error(videoError)
  signal.throwIfAborted()
  if (audio && typeof AudioEncoder === 'undefined') {
    throw new Error('AAC audio export is unavailable. Turn off audio or use Chrome on macOS.')
  }
  const track = audio ? await aacTrack(await audio(frames / fps, aacPadding)) : undefined
  signal.throwIfAborted()

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const target = sink ? new StreamTarget(sink, { chunked: true }) : new BufferTarget()
  // A streamed file can't move its index to the front afterwards, so
  // reserve room for it. Overestimate the packets to stay within it.
  const format = new Mp4OutputFormat({ fastStart: sink ? 'reserve' : 'in-memory' })
  const output = new Output({ format, target })
  const video = new CanvasSource(canvas, { codec: 'avc', quality })
  output.addVideoTrack(video, { frameRate: fps, maximumPacketCount: frames + 16 })
  const sound = track ? new AudioSampleSource({ codec: 'aac', quality: track.quality }) : null
  if (sound && track) output.addAudioTrack(sound, { maximumPacketCount: Math.ceil(track.pcm[0].length / 512) + 16 })

  let engine: Engine | undefined
  try {
    await output.start()
    if (sound && track) {
      try {
        signal.throwIfAborted()
        await addSound(sound, track.pcm, signal)
        sound.close()
      } catch (cause) {
        signal.throwIfAborted()
        throw new Error('Could not export the soundtrack. Try turning off audio.', { cause })
      }
    }

    signal.throwIfAborted()
    engine = await create(canvas)
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted()
      await engine.render(i / fps, 1 / fps)
      try {
        await video.add(i / fps, 1 / fps)
      } catch (cause) {
        signal.throwIfAborted()
        throw new Error(videoError, { cause })
      }
      signal.throwIfAborted()
      progress((i + 1) / (frames + 1))
    }
    signal.throwIfAborted()
    await output.finalize()
    signal.throwIfAborted()
    progress(1)
    if (!(target instanceof BufferTarget)) return
    if (!target.buffer?.byteLength) throw new Error('MP4 export produced an empty file.')
    return new Blob([target.buffer], { type: 'video/mp4' })
  } finally {
    try {
      if (output.state !== 'finalized') await output.cancel()
    } finally {
      engine?.dispose()
      canvas.width = canvas.height = 0
    }
  }
}

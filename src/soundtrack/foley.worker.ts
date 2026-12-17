import { channels, exportMix, playbackTracks, liveScore, type Channel, type Mix, type PortableScore, type Recordings } from './foley.ts'
import type { CameraGains } from './soundCamera.ts'
import { storyTime, type StoryTime } from '../story/storyTime.ts'
import { normalize } from '../audio/loudness.ts'

type Story = NonNullable<StoryTime>['source']
// The preview keeps each channel apart so its levels can move live.
export type FoleyRequest = {
  score: PortableScore
  seconds: number
  clips: Recordings
  story?: Story
  gains?: CameraGains
}
// An export needs one stereo mix at the film's exact length, less the
// samples reserved for AAC padding.
// With a loudness target in LUFS, the mix is brought to it under a -1 dBFS ceiling.
export type MixRequest = FoleyRequest & { kind: 'mix'; trim: number; level: number; mix: Mix; loudness?: number }
export type FoleyReply = { tracks: Partial<Record<Channel, Float32Array<ArrayBuffer>[]>> } | { error: string }
export type MixReply = { pcm: Float32Array<ArrayBuffer>[]; before?: number; gain?: number } | { error: string }

const timingOf = (story?: Story) => story && storyTime(story.markers, story.duration, story.scout, story.pace)
const planes = (track: AudioBuffer) =>
  Array.from({ length: track.numberOfChannels }, (_, i) => track.getChannelData(i) as Float32Array<ArrayBuffer>)

function preview(data: FoleyRequest) {
  const timing = timingOf(data.story)
  const tracks = playbackTracks(liveScore(data.score), timing?.seconds ?? data.seconds, 0, data.clips, timing, data.gains)
  const reply: Partial<Record<Channel, Float32Array<ArrayBuffer>[]>> = {}
  const transfer: ArrayBuffer[] = []
  for (const key of channels) {
    const track = tracks[key]
    if (!track) continue
    const pcm = planes(track)
    reply[key] = pcm
    for (const channel of pcm) transfer.push(channel.buffer)
  }
  self.postMessage({ tracks: reply } satisfies FoleyReply, { transfer })
}

// A long film never holds its separate tracks on the page, nor blocks it
// while they render.
function mix(data: MixRequest) {
  const { seconds, trim, level, mix, clips, story } = data
  const pcm = planes(exportMix(liveScore(data.score), seconds, trim, level, mix, clips, timingOf(story), data.gains))
  const levels = data.loudness === undefined ? {} : normalize(pcm, data.loudness)
  self.postMessage({ pcm, ...levels } satisfies MixReply, { transfer: pcm.map((p) => p.buffer) })
}

self.onmessage = ({ data }: MessageEvent<FoleyRequest | MixRequest>) => {
  try {
    if ('kind' in data && data.kind === 'mix') mix(data)
    else preview(data)
  } catch (error) {
    console.error('Sound synthesis failed', error)
    self.postMessage({
      error: error instanceof Error ? error.message : 'Sound synthesis failed',
    } satisfies FoleyReply)
  }
}

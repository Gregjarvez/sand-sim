import { channels, filmTracks, liveScore, type Channel, type PortableScore, type Recordings } from './foley.ts'
import { storyTime, type StoryTime } from './storyTime.ts'

export type FoleyRequest = {
  score: PortableScore
  seconds: number
  clips: Recordings
  story?: NonNullable<StoryTime>['source']
}
export type FoleyReply = { tracks: Partial<Record<Channel, Float32Array<ArrayBuffer>[]>> } | { error: string }

// Synthesize the preview soundtrack off the page, then hand the PCM back
// without copying it.
self.onmessage = ({ data }: MessageEvent<FoleyRequest>) => {
  try {
    const tracks = filmTracks(liveScore(data.score), data.seconds, 0, data.clips)
    const timing = data.story && storyTime(data.story.markers, data.story.duration, data.story.scout)
    const reply: Partial<Record<Channel, Float32Array<ArrayBuffer>[]>> = {}
    const transfer: ArrayBuffer[] = []
    for (const key of channels) {
      let track = tracks[key]
      if (!track) continue
      if (timing) track = timing.audio(track, timing.seconds, 0, key === 'joints' ? 1 : 0)
      const pcm = Array.from(
        { length: track.numberOfChannels },
        (_, i) => track.getChannelData(i) as Float32Array<ArrayBuffer>,
      )
      reply[key] = pcm
      for (const channel of pcm) transfer.push(channel.buffer)
    }
    self.postMessage({ tracks: reply } satisfies FoleyReply, { transfer })
  } catch (error) {
    console.error('Sound synthesis failed', error)
    self.postMessage({
      error: error instanceof Error ? error.message : 'Sound synthesis failed',
    } satisfies FoleyReply)
  }
}

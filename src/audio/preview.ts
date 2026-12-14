// Share one clock between playback and audible contacts. AudioBuffer
// sources are single-use, so a seek starts a new source at the new offset.
export class AudioPreview {
  private context?: AudioContext
  private source?: { nodes: AudioBufferSourceNode[]; gain: AudioParam }
  private origin = 0
  private rate = 1
  private level = 1
  get time() {
    if (this.context && this.source && this.context.state === 'running')
      return (this.context.currentTime - this.origin) * this.rate
  }
  wrap(duration: number) {
    this.origin += duration
  }
  setLoop(on: boolean) {
    for (const node of this.source?.nodes ?? []) node.loop = on
  }
  setLevel(level: number) {
    this.level = Math.max(0, Math.min(1, level))
    if (!this.context || !this.source) return
    this.ramp(this.source.gain, this.level)
  }
  protected ramp(gain: AudioParam, level: number) {
    if (!this.context) return
    const now = this.context.currentTime
    const value = gain.value
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(value, now)
    gain.linearRampToValueAtTime(level, now + 0.02)
  }
  stop() {
    if (!this.context || !this.source) return
    const { nodes, gain } = this.source
    const now = this.context.currentTime
    // Crossfade seeks and short edits without clicking at a nonzero sample.
    const value = gain.value
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(value, now)
    gain.linearRampToValueAtTime(0, now + 0.005)
    for (const node of nodes) node.stop(now + 0.005)
    this.source = undefined
  }
  // Open the device during the user's gesture. A take that finishes
  // synthesizing later can then start without a pause or an autoplay block.
  protected warm() {
    const context = (this.context ??= new AudioContext())
    if (context.state === 'suspended') void context.resume().catch(() => {})
  }
  protected play(buffer: AudioBuffer, offset: number, loop: boolean, failed?: () => void) {
    this.playTracks([{ buffer, level: 1 }], offset, loop, failed)
  }
  protected playTracks(
    tracks: { buffer: AudioBuffer; level: number }[],
    offset: number,
    loop: boolean,
    failed?: () => void,
    rate = 1,
  ) {
    this.stop()
    const context = (this.context ??= new AudioContext())
    const volume = context.createGain()
    volume.connect(context.destination)
    let remaining = tracks.length
    const gains: AudioParam[] = []
    const nodes = tracks.map(({ buffer, level }) => {
      const node = context.createBufferSource()
      const channel = context.createGain()
      channel.gain.value = level
      gains.push(channel.gain)
      node.buffer = buffer
      node.loop = loop
      node.playbackRate.value = rate
      node.connect(channel).connect(volume)
      node.onended = () => {
        node.disconnect()
        channel.disconnect()
        if (--remaining === 0) volume.disconnect()
      }
      return node
    })
    const now = context.currentTime
    volume.gain.setValueAtTime(0, now)
    volume.gain.linearRampToValueAtTime(this.level, now + 0.005)
    this.rate = rate
    this.origin = now - offset / rate
    for (const node of nodes) node.start(now, offset)
    this.source = { nodes, gain: volume.gain }
    void context.resume().catch(() => {
      if (nodes !== this.source?.nodes) return
      this.stop()
      failed?.()
    })
    return gains
  }
}

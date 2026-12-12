// Share one clock between playback and audible contacts. AudioBuffer
// sources are single-use, so a seek starts a new source at the new offset.
export class AudioPreview {
  private context?: AudioContext
  private source?: { node: AudioBufferSourceNode; gain: AudioParam }
  private origin = 0
  private level = 1
  get time() {
    if (this.context && this.source && this.context.state === 'running')
      return this.context.currentTime - this.origin
  }
  wrap(duration: number) {
    this.origin += duration
  }
  setLoop(on: boolean) {
    if (this.source) this.source.node.loop = on
  }
  setLevel(level: number) {
    this.level = Math.max(0, Math.min(1, level))
    if (!this.context || !this.source) return
    const { gain } = this.source
    const now = this.context.currentTime
    const value = gain.value
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(value, now)
    gain.linearRampToValueAtTime(this.level, now + 0.02)
  }
  stop() {
    if (!this.context || !this.source) return
    const { node, gain } = this.source
    const now = this.context.currentTime
    // Crossfade seeks and short edits without clicking at a nonzero sample.
    const value = gain.value
    gain.cancelScheduledValues(now)
    gain.setValueAtTime(value, now)
    gain.linearRampToValueAtTime(0, now + 0.005)
    node.stop(now + 0.005)
    this.source = undefined
  }
  protected play(buffer: AudioBuffer, offset: number, loop: boolean, failed?: () => void) {
    this.stop()
    const context = (this.context ??= new AudioContext())
    const node = context.createBufferSource()
    const volume = context.createGain()
    node.buffer = buffer
    node.loop = loop
    node.connect(volume).connect(context.destination)
    node.onended = () => {
      node.disconnect()
      volume.disconnect()
    }
    const now = context.currentTime
    volume.gain.setValueAtTime(0, now)
    volume.gain.linearRampToValueAtTime(this.level, now + 0.005)
    this.origin = now - offset
    node.start(now, offset)
    this.source = { node, gain: volume.gain }
    void context.resume().catch(() => {
      if (node !== this.source?.node) return
      this.stop()
      failed?.()
    })
  }
}

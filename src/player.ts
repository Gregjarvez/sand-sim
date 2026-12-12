import type { CreateEngine, Engine, Shot } from './contract.ts'
import { rendererFor } from './renderer.ts'
import { ScorePlayer } from './iris/sound.ts'
import { createRelief } from './relief.ts'

export function dimensions(ratio: string, size: number) {
  const long = Math.round((size * 16) / 9)
  if (ratio === '16:9') return { width: long, height: size }
  return { width: size, height: ratio === '1:1' ? size : long }
}

export class Player {
  shot: Shot
  time = 0
  playing = false
  loop = true
  ratio = '9:16'
  private relief = new URLSearchParams(location.search).has('relief')
  private active?: CreateEngine
  private score = new ScorePlayer()
  get factory() {
    return rendererFor(this.shot, this.relief)
  }
  audio = new Audio('/sand-scrape.wav')
  sound = false
  private last = 0
  private version = 1
  private painted = 0
  private engine?: Engine
  private canvas?: HTMLCanvasElement
  private frame?: (blob: Blob | null) => void
  private host = document.querySelector<HTMLElement>('#screen')!
  private device = document.querySelector<HTMLElement>('#device')!
  private busy = document.querySelector<HTMLElement>('#busy')!

  constructor(
    shot: Shot,
    readonly update: () => void,
    readonly warn: (message: string) => void,
  ) {
    this.shot = shot
    this.audio.loop = true
    this.audio.volume = 0.65
    requestAnimationFrame(this.tick)
    document.addEventListener('visibilitychange', () => {
      this.last = 0
      this.syncAudio()
    })
  }
  private syncAudio() {
    this.score.stop()
    if (this.shot.scene === 'iris') {
      this.audio.pause()
      if (this.sound && this.playing && !document.hidden) this.score.start(this.shot, this.time)
      return
    }
    if (!this.sound || !this.playing || document.hidden) this.audio.pause()
    else
      this.audio.play().catch(() => {
        if (this.audio.error) this.warn('Unable to play sand audio')
      })
  }
  mute() {
    this.sound = !this.sound
    this.syncAudio()
    this.update()
  }
  play(on: boolean) {
    if (on && this.time >= this.shot.duration) this.seek(0)
    this.playing = on
    this.last = 0
    this.syncAudio()
    this.update()
  }
  seek(t: number) {
    this.time = Math.min(this.shot.duration, Math.max(0, t))
    this.version++
    this.last = 0
    this.syncAudio()
    this.update()
  }
  still(callback: (blob: Blob | null) => void) {
    this.frame = callback
    this.version++
  }
  private async setup(width: number, height: number) {
    this.engine?.dispose()
    this.engine = undefined
    const canvas = document.createElement('canvas')
    Object.assign(canvas, { width, height })
    this.active = this.factory
    this.engine = await this.active(canvas)
    this.canvas = canvas
    if (this.active !== createRelief && !this.engine.grains) {
      this.device.classList.add('gpu')
      this.device.textContent = this.device.title = this.engine.name
      return
    }
    this.device.classList.toggle('gpu', !!this.engine.grains)
    this.device.textContent = this.engine.grains
      ? 'WebGPU · ' + this.engine.grains.toLocaleString() + ' grains'
      : 'Relief preview'
    this.device.title = this.engine.grains
      ? this.engine.name
      : 'Simplified height field. Try Chrome with hardware acceleration for individual grains.'
  }

  private tick = async (now: number) => {
    if (this.playing && this.last && this.painted === this.version) {
      // Keep impacts locked to the audio clock even when a frame is missed.
      this.time = this.score.time ?? this.time + Math.min((now - this.last) / 1000, 0.1)
      if (this.time >= this.shot.duration) {
        if (this.loop) {
          this.time %= this.shot.duration
          if (this.score.time !== undefined) this.score.wrap(this.shot.duration)
        } else {
          this.time = this.shot.duration
          this.play(false)
        }
      }
      this.version++
      this.update()
    }
    this.last = now
    if (this.painted !== this.version) {
      const revision = this.version
      const timer = window.setTimeout(() => {
        this.busy.hidden = false
      }, 250)
      try {
        const { width, height } = dimensions(this.ratio, this.factory === createRelief ? 540 : 1080)
        if (
          !this.engine ||
          this.active !== this.factory ||
          this.canvas?.width !== width ||
          this.canvas.height !== height
        )
          await this.setup(width, height)
        if (revision === this.version) {
          await this.engine!.render(this.shot, this.time)
          const canvas = this.canvas!
          if (canvas.parentElement !== this.host) {
            this.host.style.setProperty('--ratio', String(width / height))
            this.host.replaceChildren(canvas)
          }
          if (this.frame && revision === this.version) {
            canvas.toBlob(this.frame)
            this.frame = undefined
          }
          this.painted = revision
        }
      } catch (error) {
        console.error(error)
        if (this.active !== this.factory) return requestAnimationFrame(this.tick)
        if (this.factory === createRelief || this.shot.scene) {
          this.play(false)
          this.painted = revision
          this.warn(
            this.shot.scene
              ? 'This scene needs WebGL 2. Try Chrome with hardware acceleration.'
              : 'Cannot render the scene. Reload the page to retry.',
          )
        } else {
          this.warn('WebGPU unavailable. Using a simplified relief renderer.')
          this.relief = true
          this.engine?.dispose()
          this.engine = undefined
        }
      } finally {
        clearTimeout(timer)
        this.busy.hidden = true
      }
    }
    requestAnimationFrame(this.tick)
  }
}

import { warmLight, type Backlight } from './backlight.ts'
import { evenLight, type GlowField } from './localLight.ts'
import { bareSeed, rollTime } from './grains.ts'
import { clusters, type Clump } from './clumps.ts'
import { createTray } from '../engine/tray.ts'
import { flight } from './quill.ts'
import { fallTime, type gestures } from './gesture.ts'
import { supplyForFilm, transforms, type PourFrame } from './deposition.ts'
import type { Material } from './film.ts'
import { bloom, height, sand, width } from './sand.ts'
import { sweeps } from './sweeps.ts'
import { teeth, tine } from './tips.ts'
import { transmission } from './transmission.ts'

type Samples = ReturnType<typeof gestures>['samples']

export type Edit = 'replace' | 'drag' | 'lift'

export type Bed = {
  backend: '3d' | '2d'
  grainCount: number
  composition?: Float32Array
  pieces?: Clump[]
  canvas: HTMLCanvasElement
  halo: HTMLCanvasElement
  field: Float32Array
  load(samples: Samples, edit: Edit): void
  seek(time: number, frame?: PourFrame, material?: Material, backlight?: Backlight, glow?: GlowField): void
  dispose(): void
}

export function flatBed(bare = false): Bed {
  const { seed, motion } = supplyForFilm()
  const field = transforms()
  const bed = sand(bare ? bareSeed() : seed)
  const clumps = clusters()
  let samples: Samples = []
  const arrives = (s: Samples[number]) => s.t + (s.guided ? flight : s.action === 'pour' ? fallTime : 0)
  let previousTime = -Infinity
  let count = 0
  return {
    backend: '2d',
    pieces: clumps.pieces,
    get composition() { return bed.composition },
    get grainCount() {
      return bed.grainCount
    },
    canvas: bed.canvas,
    halo: bed.halo,
    field,
    load(next, edit) {
      // A rake tap has no heading until the first segment arrives.
      // A live pour includes its exact endpoint. When the path grows,
      // that last point becomes an interior sample, so defer it until lift.
      const last = next.at(-1)
      samples =
        edit === 'drag' && last && ((last.tip === 'rake' && last.start) || (last.action && !last.start))
          ? next.slice(0, -1)
          : next
      if (edit === 'replace' && count) {
        bed.reset()
        clumps.reset()
        count = 0
      }
    },
    seek(time, frame, material = 'river', backlight = warmLight, glow = evenLight) {
      const last = samples[count - 1]
      // Rebuild expired rolls if a seek lands inside their motion.
      const rewinding = time < previousTime && last?.action === 'pour'
      if (last && (arrives(last) > time || (rewinding && time < arrives(last) + rollTime))) {
        bed.reset()
        clumps.reset()
        count = 0
      }
      previousTime = time
      if (frame) motion(frame, field)
      bed.deposit(frame?.landed, frame && field)
      while (count < samples.length && arrives(samples[count]) <= time) {
        const s = samples[count++]
        const prev = s.start ? s : samples[count - 2]
        if (s.clump && s.action === 'pour') clumps.add(s, Math.hypot(s.x - prev.x, s.y - prev.y), count)
        else if (clumps.pieces.length) clumps.disturb(s)
        if (s.action === 'pour') {
          const impact = arrives(s)
          bed.sprinkle(
            s.x, s.y, s.r,
            Math.hypot(s.x - prev.x, s.y - prev.y),
            s.touch, s.attachment,
            time - impact < rollTime ? impact : undefined,
            s.material,
          )
        } else if (s.action === 'lift') {
          bed.push(s.x, s.y, s.r, 0, 0, 'finger', s.touch, true)
        } else if (s.tip === 'rake') {
          for (const index of teeth) {
            const a = tine(prev, index),
              b = tine(s, index)
            bed.push(b.x, b.y, b.r, b.x - a.x, b.y - a.y, s.tool, s.pressure)
          }
        } else bed.push(s.x, s.y, s.r, s.x - prev.x, s.y - prev.y, s.tool, s.pressure)
      }
      bed.paint(material, backlight, time, glow)
    },
    dispose: bed.dispose,
  }
}

export async function physicalBed(onFailure: (error: Error) => void, cache: boolean): Promise<Bed> {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter || adapter.info?.isFallbackAdapter) throw Error('Hardware WebGPU is unavailable')
  const device = await adapter.requestDevice()
  let disposed = false
  let failure: Error | undefined
  function fail(error: Error) {
    if (disposed || failure) return
    failure = error
    onFailure(error)
  }
  try {
    device.pushErrorScope('out-of-memory')
    device.pushErrorScope('validation')
    const { seed, motion } = supplyForFilm()
    const field = transforms()
    const tray = await createTray(device, width, height, seed.packed, cache)
    const glass = await transmission(device, tray.positions, field)
    const { halo, scatter } = bloom(glass.canvas)
    const validation = await device.popErrorScope()
    const allocation = await device.popErrorScope()
    const error = validation ?? allocation
    if (error) throw Error(error.message)
    device.onuncapturederror = (e) => fail(Error(e.error.message))
    void device.lost.then((info) => fail(Error(info.message || 'WebGPU device lost')))

    let plan = sweeps([])
    let count = 0
    let dirty = true
    let visible: number | undefined
    let surface: Material | undefined
    let previousLight: Backlight | undefined
    let previousGlow: GlowField | undefined
    function reset() {
      tray.reset()
      count = 0
      dirty = true
    }
    return {
      backend: '3d',
      grainCount: tray.count,
      canvas: glass.canvas,
      halo,
      field,
      load(samples, edit) {
        plan = sweeps(samples, edit === 'drag')
        if (edit === 'replace') {
          tray.history?.clear()
          if (count) reset()
        }
      },
      seek(time, frame, material = 'river', backlight = warmLight, glow = evenLight) {
        if (failure) throw failure
        const { steps, times, rests } = plan
        let target = count && times[count - 1] > time ? 0 : count
        while (target < steps.length && times[target] <= time) target++
        const pourTime = frame && (frame.landed ? frame.time : 0)
        if (
          target === count &&
          !dirty &&
          pourTime === visible &&
          material === surface &&
          backlight === previousLight &&
          glow === previousGlow
        )
          return
        const restart = tray.history?.restore(target, target < count ? 0 : count)
        if (restart) count = restart
        else if (target < count) reset()
        if (tray.history) {
          for (const rest of rests) {
            if (rest <= count || rest > target) continue
            tray.advance(steps, count, rest)
            tray.history.record(rest)
            count = rest
          }
        }
        tray.advance(steps, count, target)
        count = target
        visible = pourTime
        surface = material
        previousLight = backlight
        previousGlow = glow
        if (frame) motion(frame, field)
        glass.paint(frame?.landed, material, backlight, glow)
        scatter()
        dirty = false
      },
      dispose() {
        disposed = true
        glass.dispose()
        device.destroy()
      },
    }
  } catch (error) {
    disposed = true
    device.destroy()
    throw error
  }
}

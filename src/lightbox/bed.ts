import { createTray } from '../engine/tray.ts'
import type { gestures } from './gesture.ts'
import { pour, supply } from './pour.ts'
import { bloom, height, sand, width } from './sand.ts'
import { sweeps } from './sweeps.ts'
import { transmission } from './transmission.ts'

type Samples = ReturnType<typeof gestures>['samples']

export type Edit = 'replace' | 'drag' | 'lift'

export type Bed = {
  backend: '3d' | '2d'
  grainCount: number
  canvas: HTMLCanvasElement
  halo: HTMLCanvasElement
  load(samples: Samples, edit: Edit): void
  seek(time: number): void
  dispose(): void
}

export function flatBed(): Bed {
  const bed = sand()
  let samples: Samples = []
  let count = 0
  return {
    backend: '2d',
    grainCount: bed.grainCount,
    canvas: bed.canvas,
    halo: bed.halo,
    load(next, edit) {
      samples = next
      if (edit === 'replace' && count) {
        bed.reset()
        count = 0
      }
    },
    seek(time) {
      if (count && samples[count - 1].t > time) {
        bed.reset()
        count = 0
      }
      while (count < samples.length && samples[count].t <= time) {
        const s = samples[count++]
        const prev = s.start ? s : samples[count - 2]
        bed.push(s.x, s.y, s.r, s.x - prev.x, s.y - prev.y, s.tool, s.pressure)
      }
      bed.paint()
    },
    dispose() {},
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
    const packed = new Uint32Array(supply(width, height))
    pour(width, height)((i, x, y) => (packed[i] = x | (y << 16)))
    const tray = await createTray(device, width, height, packed, cache)
    const glass = await transmission(device, tray.positions)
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
      load(samples, edit) {
        plan = sweeps(samples, edit === 'drag')
        if (edit === 'replace') {
          tray.history?.clear()
          if (count) reset()
        }
      },
      seek(time) {
        if (failure) throw failure
        const { steps, times, rests } = plan
        let target = count && times[count - 1] > time ? 0 : count
        while (target < steps.length && times[target] <= time) target++
        if (target === count && !dirty) return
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
        glass.paint()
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

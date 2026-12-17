import { warmLight, type Backlight } from '../sand/backlight.ts'
import { evenLight, type GlowField } from '../sand/localLight.ts'
import { applyContact, bareSeed, runTime } from '../sand/grains.ts'
import { landings } from '../tools/throw.ts'
import { clusters, inFlight, type Clump } from '../tools/clumps.ts'
import { createTray } from '../engine/tray.ts'
import { fallTime, type gestures } from '../tools/gesture.ts'
import { supplyForFilm, transforms, type PourFrame } from '../tools/deposition.ts'
import type { Material } from '../sand/material.ts'
import { bloom, height, sand, width } from '../sand/sand.ts'
import { sweeps } from '../tools/sweeps.ts'
import { transmission } from '../sand/transmission.ts'

type Samples = ReturnType<typeof gestures>['samples']

export type Edit = 'replace' | 'drag' | 'lift'

export type Bed = {
  backend: '3d' | '2d'
  grainCount: number
  // Grains that the suction tip has taken away.
  lifted?: number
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
  // Lumps still falling from the chute, and the pieces around the marks.
  const shown: Clump[] = []
  let lumps: Clump[][] = []
  let samples: Samples = []
  let landed: ReturnType<typeof landings> = []
  const arrives = (i: number) => landed[i]?.at ?? samples[i].t
  let previousTime = -Infinity
  let count = 0
  return {
    backend: '2d',
    pieces: shown,
    get composition() { return bed.composition },
    get grainCount() {
      return bed.grainCount
    },
    get lifted() {
      return bed.lifted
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
      landed = landings(samples)
      const chute = clusters()
      lumps = samples.map((s, i) => {
        if (!s.clump || s.action !== 'pour') return []
        const prev = s.start ? s : samples[i - 1]
        return chute.shed(s, Math.hypot(s.x - prev.x, s.y - prev.y), i + 1, landed[i])
      })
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
      if (last && (arrives(count - 1) > time || (rewinding && time < arrives(count - 1) + runTime))) {
        bed.reset()
        clumps.reset()
        count = 0
      }
      previousTime = time
      if (frame) motion(frame, field)
      bed.deposit(frame?.landed, frame && field)
      while (count < samples.length && arrives(count) <= time) {
        const s = samples[count++]
        const prev = s.start ? s : samples[count - 2]
        if (lumps[count - 1].length) clumps.pieces.push(...lumps[count - 1].map(p => ({ ...p })))
        else if (clumps.pieces.length) clumps.disturb(s)
        const impact = landed[count - 1]
        applyContact(bed, s, prev, impact && time - impact.at < runTime ? impact : undefined)
      }
      shown.length = 0
      for (const p of clumps.pieces) shown.push(inFlight(p, time)!)
      for (let i = count; i < samples.length && arrives(i) - fallTime < time; i++)
        for (const p of lumps[i]) {
          const falling = inFlight(p, time)
          if (falling) shown.push(falling)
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

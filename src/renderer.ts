import type { CreateEngine, Shot } from './contract.ts'
import { createEngine } from './engine/index.ts'
import { createRelief } from './relief.ts'

const kinetic: CreateEngine = async (canvas) => {
  const { createIris } = await import('./iris/index.ts')
  return createIris(canvas)
}

const sandfall: CreateEngine = async (canvas) => {
  const { createSandfall } = await import('./sandfall/index.ts')
  return createSandfall(canvas)
}

export function rendererFor(shot: Shot, relief = false): CreateEngine {
  if (shot.scene === 'sandfall') return sandfall
  if (shot.scene === 'iris') return kinetic
  return relief ? createRelief : createEngine
}

import type { CreateEngine, Shot } from './contract.ts'
import { createEngine } from './engine/index.ts'
import { createRelief } from './relief.ts'

const kinetic: CreateEngine = async (canvas) => {
  const { createIris } = await import('./iris/index.ts')
  return createIris(canvas)
}

export function rendererFor(shot: Shot, relief = false): CreateEngine {
  if (shot.scene === 'iris') return kinetic
  return relief ? createRelief : createEngine
}

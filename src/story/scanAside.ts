import type { SandChange } from './sandChange.ts'
import type { ScanRequest } from './sandChange.worker.ts'

// Measure the sand of a film in a worker, so the page stays usable. Returns
// a way to give up. done gets nothing if the worker could not finish.
export function scanAside(request: ScanRequest, done: (changes?: SandChange) => void) {
  const worker = new Worker(new URL('./sandChange.worker.ts', import.meta.url), { type: 'module' })
  function finish(changes?: SandChange) {
    worker.terminate()
    done(changes)
  }
  worker.onmessage = ({ data }: MessageEvent<SandChange>) => finish(data)
  worker.onerror = () => finish()
  worker.onmessageerror = () => finish()
  worker.postMessage(request)
  return () => worker.terminate()
}

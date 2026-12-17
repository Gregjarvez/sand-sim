import type { PhotoJob } from '../editor.ts'

// Planning a photo, asking the director and reviewing the film share the
// photo's controls, so only one of them runs at a time.
export function photoJob(busy: (on: boolean) => void): PhotoJob {
  let current: { cancel: () => void } | undefined
  return {
    get running() { return !!current },
    start(cancel) {
      current = { cancel }
      busy(true)
      return current
    },
    is: (job) => job === current,
    end() {
      const ended = current
      current = undefined
      ended?.cancel()
      busy(false)
    },
  }
}

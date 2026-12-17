import { availableParallelism } from 'node:os'
import { defineConfig } from '@playwright/test'

function requestedWorkers() {
  if (process.env.SAND_STUDIO_TEST_WORKERS) return Number(process.env.SAND_STUDIO_TEST_WORKERS)
  const args = process.argv.slice(2)
  for (let i = 0; i < args.length; i++) {
    const match = args[i].match(/^(?:--workers|-j)(?:=(\d+))?$/)
    if (match) return Number(match[1] ?? args[i + 1])
  }
  const max = Math.min(8, Math.max(4, Math.floor(availableParallelism() / 2)))
  const specs = args.filter(arg => arg.endsWith('.spec.ts'))
  if (specs.length === 1) return Math.min(2, max)
  if (specs.length > 1 || args.some(arg => arg.startsWith('--project'))) return Math.min(4, max)
  return max
}

// Every worker has its own server, so its own storyboard library. Give each
// worktree its own first port to run suites side by side.
const workers = requestedWorkers() || 4
const port = Number(process.env.SAND_STUDIO_TEST_PORT) || 5193
const url = (worker: number) => `http://127.0.0.1:${port + worker}`
// A request that a test forgets to answer must never reach a paid service.
const fake = Object.fromEntries(['TYPESAFE_API_KEY', 'FAL_KEY', 'PIXABAY_API_KEY', 'UNSPLASH_ACCESS_KEY'].map(name => [name, 'test']))

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  timeout: 90_000,
  // Several films at once keep a page busy for longer.
  expect: { timeout: 15_000 },
  workers,
  fullyParallel: true,
  outputDir: 'test-results/browser',
  // Domain projects let agents run only the affected area (`--project=<name>`).
  // Storyboard is listed first so full runs start the longest specs at t=0.
  projects: [
    { name: 'storyboard', testMatch: ['storyboard.spec.ts', 'sequence.spec.ts'] },
    { name: 'drawing', testMatch: ['composition.spec.ts', 'layers.spec.ts', 'pivot.spec.ts', 'tray.spec.ts'] },
    { name: 'camera', testMatch: ['camera.spec.ts', 'landscape.spec.ts', 'timeline.spec.ts'] },
    { name: 'stage', testMatch: ['stage.spec.ts', 'table.spec.ts', 'dial.spec.ts'] },
    { name: 'media', testMatch: ['film.spec.ts', 'audio.spec.ts'] },
    { name: 'ai', testMatch: ['photo.spec.ts', 'studio.spec.ts', 'vision.spec.ts'] },
  ],
  use: {
    baseURL: url(Number(process.env.TEST_PARALLEL_INDEX) || 0),
    channel: 'chrome',
    reducedMotion: 'reduce',
    viewport: { width: 1280, height: 820 },
  },
  webServer: Array.from({ length: workers }, (_, worker) => ({
    command: `npm run dev -- --port ${port + worker} --strictPort`,
    url: url(worker),
    // Automatic Jev checks are off. Tests that need them answer for Jev.
    env: { ...fake, SAND_STUDIO_LIBRARY: 'test-results/library-' + worker, SAND_STUDIO_JEV_AUTO: 'off' },
  })),
})

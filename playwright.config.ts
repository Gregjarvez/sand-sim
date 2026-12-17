import { defineConfig } from '@playwright/test'

// Every worker has its own server, so its own storyboard library. Give each
// worktree its own first port to run suites side by side.
const workers = Number(process.env.SAND_STUDIO_TEST_WORKERS) || 4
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

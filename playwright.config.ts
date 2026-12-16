import { defineConfig } from '@playwright/test'

// Give each worktree its own port to run suites side by side.
const port = Number(process.env.SAND_STUDIO_TEST_PORT) || 5193
const url = `http://127.0.0.1:${port}`

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  timeout: 90_000,
  workers: 1,
  outputDir: 'test-results/browser',
  use: {
    baseURL: url,
    channel: 'chrome',
    reducedMotion: 'reduce',
    viewport: { width: 1280, height: 820 },
  },
  webServer: {
    command: `npm run dev -- --port ${port} --strictPort`,
    url,
    // Tests use an isolated library and mock automatic Jev checks explicitly.
    env: { SAND_STUDIO_LIBRARY: 'test-results/library', SAND_STUDIO_JEV_AUTO: 'off' },
  },
})

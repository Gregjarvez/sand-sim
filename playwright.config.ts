import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests',
  testMatch: '*.spec.ts',
  timeout: 90_000,
  workers: 1,
  outputDir: 'test-results/browser',
  use: {
    baseURL: 'http://127.0.0.1:5193',
    channel: 'chrome',
    reducedMotion: 'reduce',
    viewport: { width: 1280, height: 820 },
  },
  webServer: {
    command: 'npm run dev -- --port 5193 --strictPort',
    url: 'http://127.0.0.1:5193',
    // Tests use an isolated library and mock automatic Jev checks explicitly.
    env: { SAND_STUDIO_LIBRARY: 'test-results/library', SAND_STUDIO_JEV_AUTO: 'off' },
  },
})

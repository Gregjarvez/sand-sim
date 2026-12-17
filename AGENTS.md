Sand Studio is a standalone browser project built with Vite and TypeScript. Keep the engine independent of the UI and of Kare. Source changes belong here, never in the adjacent Kare checkout.
Read docs/architecture.md before adding or moving a module: it lists the folders, the import order that lint enforces and where new things go.

## Running tests
While working, run only the tests for the domain you changed—do not run the full browser suite on every iteration:
- Unit tests: `node --experimental-strip-types --test tests/<name>.test.mjs`
- Browser tests: `npm run test:studio:<area>` or `npx playwright test tests/<file>.spec.ts`
  - `storyboard` (`storyboard.spec.ts`, `sequence.spec.ts`): boards, library, cut desk, sequences
  - `drawing` (`composition.spec.ts`, `layers.spec.ts`, `pivot.spec.ts`, `tray.spec.ts`): gestures, layers, pivot arm, 2D/3D tray
  - `camera` (`camera.spec.ts`, `landscape.spec.ts`, `timeline.spec.ts`): 3D camera, 16:9 framing, timeline cuts
  - `stage` (`stage.spec.ts`, `table.spec.ts`, `dial.spec.ts`): WebGL2/Canvas stage, table props, lighting
  - `media` (`film.spec.ts`, `audio.spec.ts`): playback, WebAudio, MP4 export, OPFS renders
  - `ai` (`photo.spec.ts`, `studio.spec.ts`, `vision.spec.ts`): photo-to-sand, Studio bridge, Jev review
Before shipping/merging, run `npm run lint`, `npm run typecheck`, `npm test`, `npm run build`, and `npm run test:studio` once.

## Adding tests
- **Prefer unit tests (`tests/*.test.mjs`)** for engine, physics, camera math, timing, AI/contract validation, and server logic. They run in milliseconds and should cover edge cases and error handling.
- **Add a browser test (`tests/*.spec.ts`) only** for high-value paths where a real browser is required to catch a likely regression: WebGPU/WebGL2/Canvas rendering, pointer drawing, playback, WebAudio/WebCodecs MP4 export, IndexedDB/OPFS/localStorage persistence, server-backed storyboard flows, or undo/reload round-trips.
- **Keep browser tests lean and modular:** extend an existing spec in the matching domain when possible. If you add a new `tests/*.spec.ts` file, add it to the matching `projects` entry in `playwright.config.ts` and update the list above. Use `?physics=2d` (and `camera: 'flat'` when 3D isn't under test) to avoid unnecessary GPU/3D stage overhead, and avoid full MP4 exports or heavy built-in examples unless that pipeline is what you are testing.
- **Do not add browser tests** for labels, folds, panel layout, default control values, mocked HTTP error/cancel banners, or permutations already covered by unit tests.
- Keep recorded videos and generated stills out of Git.

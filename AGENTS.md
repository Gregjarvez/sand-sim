Sand Studio is a standalone browser project built with Vite and TypeScript. Keep the engine independent of the UI and of Kare. Source changes belong here, never in the adjacent Kare checkout.
Read docs/architecture.md before adding or moving a module: it lists the folders, the import order that lint enforces and where new things go.
Run npm run lint, npm run typecheck, npm test and npm run build before shipping. Run npm run test:studio once before merging, and only the related browser project (`npm run test:studio:<area>` or `npx playwright test tests/<file>.spec.ts`) while working:
- `storyboard` (`storyboard.spec.ts`, `sequence.spec.ts`): boards, library, cut desk, sequences
- `drawing` (`composition.spec.ts`, `layers.spec.ts`, `pivot.spec.ts`, `tray.spec.ts`): gestures, layers, pivot arm, 2D/3D tray
- `camera` (`camera.spec.ts`, `landscape.spec.ts`, `timeline.spec.ts`): 3D camera, 16:9 framing, timeline cuts
- `stage` (`stage.spec.ts`, `table.spec.ts`, `dial.spec.ts`): WebGL2/Canvas stage, table props, lighting
- `media` (`film.spec.ts`, `audio.spec.ts`): playback, WebAudio, MP4 export, OPFS renders
- `ai` (`photo.spec.ts`, `studio.spec.ts`, `vision.spec.ts`): photo-to-sand, Studio bridge, Jev review
Unit tests cover engine, film and server logic. Browser tests cover what only a browser can prove: drawing, playback, export, saving and undo. Do not test labels, folds or panel layout. Keep recorded videos and generated stills out of Git.

Sand Studio is a standalone browser project built with Vite and TypeScript. Keep the engine independent of the UI and of Kare. Source changes belong here, never in the adjacent Kare checkout.
Read docs/architecture.md before adding or moving a module: it lists the folders, the import order that lint enforces and where new things go.
Run npm run lint, npm run typecheck, npm test and npm run build before shipping. Run npm run test:studio once before merging, and only the related tests while working.
Unit tests cover engine, film and server logic. Browser tests cover what only a browser can prove: drawing, playback, export, saving and undo. Do not test labels, folds or panel layout. Keep recorded videos and generated stills out of Git.

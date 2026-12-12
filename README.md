# Sand Studio

A local browser studio for short kinetic sculptures and sand films. The default frame is vertical. Only the scene and its soundtrack appear in the exported video.

## Open the studio

Use a recent desktop Chrome with hardware acceleration and Node 22.13+ (or Node 24+). For a fresh checkout, run `npm ci`. Start with `npm run dev` or the **Sand Studio** action in T3. Open [the editor](http://127.0.0.1:5180/). Keep the same host and port to access your local scenes.

Open [Iris Drop](http://127.0.0.1:5180/?scene=iris-drop) and press **M** to hear each landing. A gold ball sends a wave through nine rings of ceramic keys. They open beneath it, and the camera follows it to the next level. [Coral Chime](http://127.0.0.1:5180/?scene=coral-chime) uses a warmer glaze, tighter framing and five landings. A fresh profile starts on Iris Drop. Returning profiles resume their draft.

- **Drops** and **Duration** set the rhythm. **Petals** changes the spiral pattern. Try three petals, a high ripple and a low light angle. Adjust the glaze, bead size and zoom while paused to compare the same moment.
- These two scenes use Three.js and need WebGL 2. Their animation is choreographed on a continuous clock, so scrubbing, lighting changes and the chimes stay aligned. They loop in forward playback. Leave **Forward + reverse loop** off for a continuous descent.
- Export defaults to 60 fps with chimes. Each exported frame combines five moments for motion blur, which takes longer than live preview. Use 540 for a quick draft.

## Sand films

Choose **Ember rings** for a two-colour experiment. Try five teeth, 80% depth and a 1.5× zoom. Switch on the speaker to hear the sand scrape. **Export video** renders the entire shot from the beginning at 30 or 60 fps. Select **Forward + reverse loop** to return the grains to their starting positions. This doubles the duration. Each end frame occurs once.

## Studio controls

- Space pauses and plays. The left and right arrows step 1/30 second at a time. F hides the side panels. M toggles sound. The repeat button restarts preview playback only.
- **Coarseness** changes the fraction of visible particles rendered as whole crystals. Lower it for finer sand with more small facets. Try **Zoom** between 2× and 4× for a close look at the grains. These controls preserve the rake path and simulation.
- The camera button saves a preview PNG. The aspect menu sets the preview and export to 9:16, square or 16:9. WebGPU preview uses 1080 pixels on the short side. Relief preview uses 540. The export dialog offers 540, 720 and 1080.
- The draft and **My scenes** live in this browser profile. **Save scene** keeps a named copy. Use **JSON** in the same dialog for a portable scene, then the folder beside **My scenes** to import it. A scene stores the shot settings and seed. Aspect ratio, export options and the current playback position are separate.
- For sand scenes the renderer label should show **WebGPU**. **Relief preview** uses a simpler height field for both preview and export if WebGPU fails. Use `?relief=1` to try it deliberately. Sand thumbnails use relief. Kinetic thumbnails use a shared Three.js renderer.
- H.264 and optional AAC require browser codec support. If AAC is unavailable, uncheck sound. The MP4 stays in memory until download, so long 60 fps loops can use hundreds of megabytes. All rendering stays local.

## Batch render

The CLI starts its own temporary Vite instance and runs the same GPU renderer and MP4 encoder in installed Chrome. It requires WebGL 2 for kinetic scenes and WebGPU for sand. Defaults are portrait 1080×1920, 60 fps, sound on. Existing outputs get a numeric suffix. The default output directory is `renders/`.

```sh
npm run render -- --list
npm run render -- iris-drop coral-chime
npm run render -- golden-spiral porcelain-bloom
npm run render -- ember-rings --loop
npm run render -- ./scene.json --size 720 --fps 30 --silent --out drafts
npm run render -- --all
```

## Working in parallel

The shared interface in [src/contract.ts](src/contract.ts) defines the shot, renderer and encoder. Each renderer owns its canvas and GPU resources. The editor and export each create a separate instance. Keep the interfaces in sync before changing multiple areas.

| Area | Files | Boundary |
| --- | --- | --- |
| Kinetic sculpture | [src/iris](src/iris), [renderer.ts](src/renderer.ts) | WebGL 2 rendering, camera, materials, animation and score. The vertical axis points up. One beat spans one landing. |
| Grain physics and image | [src/engine](src/engine) | WebGPU compute, grain shading, lights, camera and tool. No editor dependencies. |
| Choreography and presets | [motion.ts](src/motion.ts), [shots.ts](src/shots.ts) | Pure functions. Time is in seconds, coordinates are in tray radii, positive Y points down. |
| Playback and editing | [player.ts](src/player.ts), [main.ts](src/main.ts), [view.ts](src/view.ts), [style.css](src/style.css), [index.html](index.html) | Preview clock, controls and local storage. |
| Compatibility renderer | [relief.ts](src/relief.ts) | Canvas 2D height field and thumbnails. |
| Recording | [src/export](src/export), [render.mjs](scripts/render.mjs) | Fixed frame timestamps, sound, cancellation, reverse replay and batch processing. |

The WebGPU implementation adapts Kare’s position-based grain contacts, friction, sleep and height field to the browser. It runs four layers of grains at 60 simulation steps per second, including a 0.75 s lead-in. Grain colour follows its initial half of the bed. Changing the seed or physical path and seeking backwards replay the bed. Changing the light, colour or zoom reuses the existing grain positions. A loop replays small runs forwards and writes them in reverse order to limit memory. There is no dependency on a Kare checkout.

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. The separate `npm run test:studio` exercises persistence, GPU recording and MP4 decoding in Chrome on port 5193. It needs WebGPU and H.264 support.

The former Expo prototype and its local edits are preserved on the local branch `archive/pre-studio`. Studio work lives on `studio`. Use that local base for new worktrees until the branch is published.

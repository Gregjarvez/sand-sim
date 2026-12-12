# Sand Studio

A local browser studio for short sand films. The default frame is vertical. Only the scene and its soundtrack appear in the exported video.

## Open the studio

Use a recent desktop Chrome with hardware acceleration and Node 22.13+ (or Node 24+). For a fresh checkout, run `npm ci`. Start with `npm run dev` or the **Sand Studio** action in T3. Open [the editor](http://127.0.0.1:5180/). Keep the same host and port to access your local scenes.

## Draw on a lightbox

Open [Lightbox](http://127.0.0.1:5180/?lightbox) to move the sand on a backlit tray. **Moon River** and **Paris** demonstrate the technique. Choose **Fresh sand** to start with a full bed. Use a mouse, finger or pressure-sensitive pen.

- **Finger** clears a narrow track. The dislodged grains collect in darker banks on either side.
- **Palm** makes broad sweeps with softer edges. Change the contact width for the heel or side of the hand.
- **Blend** drags loose grains across a clearing. Start on a dark ridge and move into a light patch.

Try **Palm** at 25% **Pressure** for a soft band of light. Use **Finger** at 100% to cut through to the glass. Lift and watch the ridges settle, then drag **Blend** across them. Pressure sets how deeply the pad meets the sand. Contact width and pen pressure set its size.

**Trace a photo** places a temporary guide on the glass. Only the marks you draw appear during replay and export. The guide stays in the tab.

Lightbox keeps one local drawing, separate from the studio draft. Choosing another drawing replaces it. Undo is available until reload. The previous prototype's saved strokes can be reopened with **Replay previous drawing with grains**. They now move the sand, so their appearance changes. The original data stays in a separate storage key.

### Make a Lightbox film

1. Choose **Moon River** or **Paris**, or draw your own scene. With **Pour sand first** on, **Fresh sand** plays the artist gathering sand from the bowl and pouring it onto the glass. Start drawing at any time to skip to the full bed. With a tracing guide, reduced motion or the opening turned off, the bed is ready immediately. To make a film of just the pour, keep the opening on and export before adding any strokes.
2. Under **Scene**, select **Fine quartz**, **River sand** or **Crushed basalt**. The material changes transmitted light, surface highlights, falling grains and sound. Switching materials preserves the strokes, pressure and grain positions.
3. Set **Table object** to **Beeswax candle**, **Olive sprig**, **Steaming tea** or **Bare table**. The flame, leaves and steam move in real seconds even when you speed up the drawing.
4. Use the triangle above the timeline to jump past the 7.6-second opening. The return button takes you to the first frame. **Natural** allows time for the reach, pour, grip changes, bends and taps. A fixed duration fits the whole sequence into that time. Dense drawings can move quickly in a short clip.
5. Click the speaker or press **M** to hear the preview. **Sound level** starts at 35% and controls both playback and export. You can adjust it during playback. **Include sound in MP4** is independent of the preview speaker. The material, tool, pressure and travel speed shape the sound of each gesture.
6. **Export MP4** renders the whole film at 1080 × 1920 and 60 fps, with optional 48 kHz stereo AAC. The encoder can mix down to mono on devices that only support mono AAC. The scene and film settings are saved separately from the drawing on this device.

**Open GLB…** in the table object menu loads a local model. Use a self-contained, uncompressed binary glTF 2.0 file with embedded textures. Choose something that reads well from above. Lightbox fits the default pose on the upper-right corner of the table and lights it with the rest of the scene. The object appears in exported films and stays available in this tab until you replace it. Reloading restores the last built-in choice.

Turn off **Show hand** for an unobstructed view. The hand and local GLB objects need WebGL 2. Without it, the built-in objects use simplified Canvas lighting and the pour, drawing controls, replay and export remain available.

### How the lightbox works

**3D · 1.48M grains** in the header means hardware WebGPU is running the Kare-derived solver. The shallow glass tray holds 1,482,835 grains. Each has a radius, three-dimensional position and momentum. A rounded contact patch follows the hand. The palm loads one edge as it rolls. Four contact passes resolve overlaps with friction. Gravity and the local slope let a bank settle after the hand moves on. The simulation uses spherical grains and an approximate contact patch, so the skin mesh itself never has to collide with every grain.

During pickup the fingers dig into the bowl and the sides of the hollow slide back in. The wrist follows overlapping arcs, and a changing grip releases a stream that splits, falls and bounces. On the glass, the opening simulates a shallow layer in groups of up to 24 grains. They exchange momentum on a grid 60 times a second. Each impact can move earlier grains, and steep banks spread until friction stops them. The sound follows the pickup, release, impacts and remaining motion of the sand.

Lightbox caches the paths of these groups at 30 Hz and interpolates between them for playback, seeking and 60 fps export. The settled positions seed the individual grains for drawing, including when you skip or disable the opening. A given drawing and its sound repeat exactly on replay.

Light passes through the full column of sand above each point on the glass. The top grains catch highlights and ridges shade the side facing away from the key light. The [walnut tray and rigged hand](public/lightbox/credits.md) are bundled locally. The editor caches changes at settled stroke boundaries for faster seeks. MP4 export runs the same physical steps from the initial pour, independently of the preview cache.

If hardware WebGPU is unavailable, Lightbox opens in **2D**. You can also [open the 2D version](http://127.0.0.1:5180/?lightbox&physics=2d) to compare. It uses planar grain motion for drawing and approximates banks with local crowding. WebGL 2 accelerates the backlighting when available, with a Canvas fallback. Both modes use the same saved strokes and starting pour. The resulting marks can differ. Export keeps the active simulation.

The replay planner keeps contacts separate from hand motion. The hand lifts between strokes. The fingers handle short movements, the elbow follows the broader path and the shoulder leans in on long reaches. The upper arm and forearm keep their lengths. Taps use a steeper index finger and broad strokes roll toward the side of the palm as they narrow. The live sand and candlelight illuminate the skin. MP4 export samples multiple poses during fast reaches for motion blur without moving the sand again.

## Make a series

Open [Ideas](http://127.0.0.1:5180/?ideas) for four moving previews. Each set combines one of twelve colour pairs with a motion, timing, lighting, framing and grain size. All previews use local procedural renderers.

| Motion | What to watch | Controls to try |
| --- | --- | --- |
| [Sandfall](http://127.0.0.1:5180/?scene=sandfall) | Coloured layers spill down a mound | Change the ridges and colour cycles |
| [Whirlpool](http://127.0.0.1:5180/?scene=whirlpool) | Spirals accelerate into a dark centre | Try two spiral arms and a deep funnel |
| [Sand Loom](http://127.0.0.1:5180/?scene=sand-loom) | Ribbons of grains weave through one another | Increase twist on a pair of strands |
| [Resonance](http://127.0.0.1:5180/?scene=resonance) | Petals rise out of a vibrating bed | Try seven petals and a slow pulse |

1. **New set** changes the ideas. Use the motion menu to explore one family. **Keep colours** keeps the base, accent and mix. The back arrow returns to a previous set.
2. Heart your favourites. **Remix** in the editor or on a card keeps the scene, palette and duration while varying the motion and lighting. **Edit** opens the full inspector. Heart the edited clip to save a second version.
3. **Shortlist** stores snapshots in this browser across reloads. **Export shortlist** renders every pick in sequence at the editor's aspect ratio. Download one ZIP with a numbered MP4 and matching editable JSON for each pick. Use the folder beside **My scenes** to reopen a JSON file. Start with 540 for a proof, then 1080 at 60 fps for the final set. Large ZIPs need additional browser memory.

The four motions use choreographed Three.js particles and procedural surfaces. They repeat without reversing playback. The rakes use a separate grain simulation. You can also heart a rake scene in the editor. It appears as a still in the shortlist.

## Pouring sand

Open [Sandfall](http://127.0.0.1:5180/?scene=sandfall) and press **M** for the sound of pouring sand. Watch a change of colour travel down the stream, over the ridges and off the rim. [Painted Desert](http://127.0.0.1:5180/?scene=painted-desert) has a closer camera and broader terracotta and cream rings. A fresh profile starts on Sandfall. Returning profiles resume their draft.

- **Colour cycles** and **Duration** set the rhythm of the pour. **Ridges** and **Relief** shape the mound. Adjust the two colours, accent mix and grain size to change the material. Try setting Relief to zero for concentric rings.
- The pour uses a continuous bed with particles following timed paths. Each grain carries its colour from the stream. Airborne grains follow ballistic arcs, while the packed bed and slide speeds are choreographed. This keeps the loop repeatable when scrubbing.
- These scenes use Three.js and require WebGL 2. Export defaults to 60 fps with synthesised sand sound. Each frame combines four samples for motion blur. Leave **Forward + reverse loop** off for a continuous downward flow.

## Raked sand

Choose **Ember rings** for a two-colour experiment. Try five teeth, 80% depth and a 1.5× zoom. Switch on the speaker to hear the sand scrape. Coarseness, depth, tooth travel and rotation shape the friction and individual impacts. **Export video** renders the entire shot from the beginning at 30 or 60 fps. Select **Forward + reverse loop** to return the grains to their starting positions. This doubles the duration. Each end frame occurs once. Return strokes have fresh grain sounds.

## Studio controls

- Space pauses and plays. The left and right arrows step 1/30 second at a time. F hides the side panels. M toggles sound. The repeat button restarts preview playback only.
- **Coarseness** changes the fraction of visible particles rendered as whole crystals. Lower it for finer sand with more small facets. Try **Zoom** between 2× and 4× for a close look at the grains. These controls preserve the rake path and simulation.
- The camera button saves a preview PNG. The aspect menu sets the preview and export to 9:16, square or 16:9. WebGPU preview uses 1080 pixels on the short side. Relief preview uses 540. The export dialog offers 540, 720 and 1080.
- The draft and **My scenes** live in this browser profile. **Save scene** keeps a named copy. Use **JSON** in the same dialog for a portable scene, then the folder beside **My scenes** to import it. A scene stores the shot settings and seed. Aspect ratio, export options and the current playback position are separate.
- For raked sand the renderer label should show **WebGPU**. **Relief preview** uses a simpler height field for both preview and export if WebGPU fails. Use `?relief=1` to try it deliberately. Rake thumbnails use relief. Pour thumbnails share a Three.js renderer.
- H.264 and optional AAC require browser codec support. If AAC is unavailable, uncheck sound. The MP4 stays in memory until download, so long 60 fps loops can use hundreds of megabytes. All rendering stays local.

## Batch render

The CLI starts its own temporary Vite instance and runs the same GPU renderer and MP4 encoder in installed Chrome. It requires WebGL 2 for pours and WebGPU for raked sand. Defaults are portrait 1080×1920, 60 fps, sound on. Existing outputs get a numeric suffix. The default output directory is `renders/`.

```sh
npm run render -- --list
npm run render -- --ideas 8 --seed 73 --size 540 --fps 30 --out drafts
npm run render -- --ideas 8 --seed 73 --out finals
npm run render -- sandfall painted-desert
npm run render -- golden-spiral porcelain-bloom
npm run render -- ember-rings --loop
npm run render -- ./scene.json --size 720 --fps 30 --silent --out drafts
npm run render -- --all
```

Use the same idea count and seed to render the same series at another resolution. Generated clips get a matching scene JSON. Omit the seed for a new set. The command prints the seed for later reuse.

Older [Iris Drop](http://127.0.0.1:5180/?scene=iris-drop) and [Coral Chime](http://127.0.0.1:5180/?scene=coral-chime) studies remain accessible through links and saved scenes. The gallery and shuffle button use sand presets only.

## Working in parallel

The shared interface in [src/contract.ts](src/contract.ts) defines the shot, renderer and encoder. Each renderer owns its canvas and GPU resources. The editor and export each create a separate instance. Keep the interfaces in sync before changing multiple areas.

| Area | Files | Boundary |
| --- | --- | --- |
| Ideas and shortlist | [src/ideas](src/ideas), [batch.ts](src/export/batch.ts) | Seeded variations, preview pool, local picks and ZIP downloads. |
| Three.js motions | [src/loom](src/loom), [src/vortex](src/vortex), [src/blossom](src/blossom) | Each motion supplies an engine with an absolute clock for preview, seeking and export. |
| Sandfall | [src/sandfall](src/sandfall) | Particle paths, packed surface, material, camera and pouring sound. |
| Shared 3D rendering and playback | [lens.ts](src/lens.ts), [sound.ts](src/sound.ts), [renderer.ts](src/renderer.ts) | Depth of field, shutter samples, audio clock and renderer selection. |
| Sound | [audio](src/audio), [foley.ts](src/lightbox/foley.ts) | Seeded grain collisions, friction, tool contacts and preview playback. |
| Kinetic sculpture | [src/iris](src/iris) | WebGL 2 rendering, camera, materials, animation and score. The vertical axis points up. One beat spans one landing. |
| Grain physics and image | [src/engine](src/engine) | Shared grain contacts, circular rake bed, rectangular tray and GPU checkpoints. No editor dependencies. |
| Lightbox | [src/lightbox](src/lightbox) | Hand gestures, tool sweeps, backlighting, drawing controls, fallback and MP4 replay. |
| Table and props | [stage.ts](src/lightbox/stage.ts), [stage](src/lightbox/stage), [model.ts](src/lightbox/model.ts) | Three.js lighting, glass registration, materials, animated objects and local GLB import. |
| Choreography and presets | [motion.ts](src/motion.ts), [shots.ts](src/shots.ts) | Pure functions. Time is in seconds, coordinates are in tray radii, positive Y points down. |
| Playback and editing | [player.ts](src/player.ts), [main.ts](src/main.ts), [view.ts](src/view.ts), [style.css](src/style.css), [index.html](index.html) | Preview clock, controls and local storage. |
| Compatibility renderer | [relief.ts](src/relief.ts) | Canvas 2D height field and thumbnails. |
| Recording | [src/export](src/export), [render.mjs](scripts/render.mjs) | Fixed frame timestamps, sound, cancellation, reverse replay and batch processing. |

The circular rake and Lightbox share [Kare’s position-based grain contacts and friction](src/engine/contacts.ts). The rake runs four layers of grains at 60 simulation steps per second, including a 0.75 s lead-in. Grain colour follows its initial half of the bed. Changing the seed or physical path and seeking backwards replay the bed. Changing the light, colour or zoom reuses the existing grain positions. A loop replays small runs forwards and writes them in reverse order to limit memory. There is no dependency on a Kare checkout.

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. The separate `npm run test:studio` exercises grain conservation, seeking, fallback, device loss, persistence, sound preview and decoded MP4 frames and audio in Chrome on port 5193. It needs WebGPU and H.264 support. The audio export checks also need an AAC encoder.

The former Expo prototype and its local edits are preserved on the local branch `archive/pre-studio`. The Lightbox refinements are integrated on local `main`, based on the unpublished studio history. Use the local integration branch for follow-up worktrees until it is published.

# Sand Studio

A local browser studio for short sand films. The default frame is vertical. Only the scene and its soundtrack appear in the exported video.

## Open the studio

Use a recent desktop Chrome with hardware acceleration and Node 22.13+ (or Node 24+). For a fresh checkout, run `npm ci`. Start with `npm run dev` or the **Sand Studio** action in T3. Open [the editor](http://127.0.0.1:5180/). Keep the same host and port to access your local scenes.

## Draw on a lightbox

Open [Lightbox](http://127.0.0.1:5180/?lightbox) for a backlit 58 × 39 cm tray filmed in portrait. Switch between **Lightbox** and **Studio** in the header.

### The workspace

The film fills the middle. The header names the current drawing, shows that it is saved in this browser and holds undo, redo, the light or dark theme and **Export**. Above the picture, **Guides** (G) overlays the areas that TikTok, Reels and Shorts cover with their own buttons and captions, the 4:5 and 1:1 crops and a rule-of-thirds grid. The guides never appear in an export. **Still** (S) saves the current frame. The transport below the picture holds play, the clock, the timeline with the camera's shots, preview speed, sound and repeat.

The Inspector on the right has seven tabs. Press 1 to 7 to switch.

| Tab | What it holds |
| --- | --- |
| Draw | Example drawings, a blank tray, **Draw a path** and the tool for the next mark |
| Photo | **Image to sand** and manual tracing. Drop a photo anywhere on the window to start |
| Look | Setting, table object, table light, tray and sand |
| Camera | Story timeline, shot settings and manual camera |
| Machine | Pivot arm or rail bridge, the opening pour, head, tool changes and **Inspect** |
| Sound | The mix and local recordings |
| Chat | Optional advice, photo interpretation and camera proposals from Codex or Claude |

Inspecting the arm, drawing a path or loading a photo brings its tab forward. Press ? for every shortcut.

### Studio chat

Run `npm run dev` on this computer. Choose **Chat** in Lightbox, then select **Codex CLI** or **Claude Code CLI**. The selected CLI must be installed on the server PATH and signed in. The integration was tested with Codex 0.177.1 and Claude Code 2.1.332. It uses the CLI account and its usage limits. Chat is optional. Local photo conversion, automatic stories, editing and export keep working without either CLI.

- Open a photo and choose **Ask Studio** to prepare a message with its fitted image. Review the attachment and choose **Send**. Try “Build the silhouette first, leave the eyes for later and give the last pass a close-up.”
- Choose **Ask Studio** in Camera to discuss the cut. In Chat, **Current frame** includes a still of the visible canvas when you send, including any tracing guide. **No image** sends text and scene context only.
- Review the proposed changes. **Apply drawing** replaces the drawing using the current Photo conversion method. Region priorities influence detail and drawing order within each tool pass. **Apply story** adds inserts to Story cut. Their percentages refer to the drawing phase. The editor fits inserts to available intervals and protects tool changes and the reveal. Undo is available after applying.
- Follow up in the same conversation. Reattach a photo for another drawing proposal. Reloading, clearing chat or switching providers clears the conversation in the tab. Applied art and story settings persist separately.

**Privacy.** Importing photos does not contact a generative provider. Sending a chat request shares your message, up to ten recent messages including prior proposal text, film settings, sampled tool positions and cuts, plus the selected attachment with the selected provider. Images are resampled as JPEG with a maximum dimension of 768 pixels. The provider processes requests remotely. The local server uses the AI SDK with CLI adapters, validates structured responses and removes its temporary request directory after each call. The endpoint accepts same-origin requests on HTTP loopback through Vite dev or preview. A static build alone cannot invoke the CLIs.

### Export for social

**Export** (E) opens one sheet for video and stills. Every format is cut from the same vertical picture, so the camera and drawing never change.

| Format | Size | For |
| --- | --- | --- |
| Vertical 9:16 | 1080 × 1920 | TikTok, Instagram and Facebook Reels, YouTube Shorts |
| Feed 4:5 | 1080 × 1350 | Instagram and Facebook feed posts, as a centre crop |
| Square 1:1 | 1080 × 1080 | Square posts, as a centre crop |

Choose **1080p · 60 fps** for the final film, **1080p · 30 fps** for a smaller file or **720p · 30 fps · draft** for a quick check. **Speed** renders a 2×, 4× or 8× time-lapse of long drawings, such as photo conversions. Time-lapses are silent, so add music in your editor. The sheet shows the length, size and file name before you start. Progress and the time left appear in the sheet and the tab title. You can close the sheet while it renders and reopen it from the header. **Cancel export** stops it.

Under **Still**, save **This frame** or the **Finished** drawing as PNG or JPEG in the same formats, or **Copy** it to paste into another tool. Files are named after the drawing, format and time, for example `sand-bloom-9x16-20261213-0905.mp4`.

### Draw

A new session starts muted on **Bloom**. A brass pivot arm picks up its stylus, traces thirteen petals in a single stroke and returns the tool. With reduced motion enabled, Story opens paused at the first shot.

Try **Stylus** for a fine cut, **Ball** for a round track or **Rake** for three parallel grooves. On **Bloom**, **Moon River** and **Paris**, changing the tip, width or pressure redraws the example at the current point in the film.

Choose **Draw a path** to work straight down on the glass with a mouse, finger or pressure-sensitive pen. Lift between strokes and choose **Done drawing** to see the machine follow the path. When starting from Bloom, Moon River or Paris, the first stroke replaces it. Press Escape before the first stroke to keep the example. **Fresh sand** clears the drawing.

For your own drawing, the tip, **Contact width**, **Pressure** and **Stroke** apply to the next mark. Use **Clear** at full pressure to expose the glass, **Soft sweep** at 25% for a faint band of light or **Blend** to drag loose grains back across a clearing.

For layered sand art, choose **Bare glass**. Use **Stroke → Pour sand** to build dark areas with repeated passes. Try 10% flow for mist and 75% for a foreground ridge. Enable **Clump sand** for raised clusters and loose crumbs. Tap to place one cluster or drag to trace a bank. Switch to **Lift sand** to pick up grains and expose the light. **Clear** pushes grains into banks instead. **Valley** demonstrates the sequence and can be extended with **Draw a path**. These drawings skip the full-bed opening and use the planar grain solver with either camera. Export replays the same sequence of deposits and removals.

**Image to sand → Load image** fits the whole photo onto the pane and extends nearby shapes into any margins. Check **Fitted image**, trim unwanted borders and choose **Create drawing**. **AI guided** is the default. Two [bundled models](public/lightbox/credits.md#local-photo-analysis) find the main subject and contours on your device. Open **AI focus and contours** to see the subject in amber and edges in white. Landscapes may have strong edges without a single main subject.

The planner uses those maps on a 680 × 462 grid to steer pours and lifts, prioritise detail and keep highlights clear. It simulates the grains after each pass and corrects differences in the light coming through the glass. **3 passes** with **Detail** above zero adds a final micro nozzle and suction pass along contours. **Classic** uses the original 340 × 231 brightness converter without loading the models. Both modes save real strokes for replay and MP4 export. **Undo** restores the previous drawing.

**Detail** controls how many corrections the robot makes, **Contrast** changes tonal separation and **Texture** emphasises edges. **Foreground relief** adds clumps near bright flecks on dark edges in the lower part of the image. Set it to zero for portraits or lettering. A detailed photo can take many minutes to draw. Reduce **Refinements** or **Detail** for a shorter film.

**Photo → Photo library** keeps imported originals in this browser, including dropped images and tracing guides. Select a thumbnail to reopen it, **Trace** to use it as a guide, or **Delete** to remove the saved copy. Clearing site data also clears the library. Keep your original files as a backup.

**Trace manually** places a temporary guide on the glass. Only your marks appear during replay and export. Choose **Use photo for AI drawing** to send the same guide to the local planner.

Lightbox keeps one local drawing, separate from the studio draft. A drawing saved on the earlier upright tray keeps its coordinates, so marks below the new glass are lost. Choose a demonstration or **Fresh sand** to start again on the wide tray. Choosing another drawing replaces it. Undo is available until reload. The previous prototype's saved strokes can be reopened with **Replay previous drawing with grains**. They now move the sand, so their appearance changes. The original data stays in a separate storage key.

### Make a Lightbox film

1. Choose an example or draw a path. Enable **Pour sand first** to start at the bowl. A telescoping column lifts the arm, a brass nozzle dips into the sand, and the stream sweeps across the glass. With the opening enabled, choose **Fresh sand** to play the preparation on its own. Start a stroke to skip to the prepared bed, or export the pour before adding any strokes.
2. Under **Look**, choose **Morning sun** for low sun through a window on a light oak desk, **Rainy window** for soft grey light in an artist's workshop on weathered planks, or **Lamplight** for a single tungsten lamp on varnished wood in a dark room. Pair the setting with a **Tray material** of **Walnut**, **White oak**, **Brushed brass** or **Ivory ceramic**. Turn the **Table light** dial or use the arrow keys to change the hue of the glass. Set **Tint strength** to zero for white, or try 35° at 60% for a deeper amber. **Reset** restores warm white. These choices are saved with the film and leave the drawing and playback position intact.
3. Choose **Fine quartz**, **River sand** or **Crushed basalt** under **Sand**. The mineral changes transmitted light, grain texture, falling grains and sound. Switching minerals preserves the strokes, pressure and grain positions.
4. Set **Table object** to **Beeswax candle**, **Olive sprig**, **Steaming tea** or **No extra object**. The flame, leaves and steam follow the film clock.
5. Use the triangle above the timeline to jump past the 7.6-second opening. The return button takes you to the first frame. **Preview speed** runs from ¼× to 8× and changes playback and listening speed together. Export uses natural time including travel, tool changes and settling. Apply time-lapse effects after export.
6. Click the speaker or press **M** to hear the preview. Under **Sound**, adjust **Master** (initially 35%), **Sand pour**, **Robot joints** and **Drawing** (initially 30%) during playback. Set a channel to zero to mute it. The mix is saved locally and applies to MP4 export. The pour channel includes pickup and settling. Under **Local recordings**, choose a short, steady sound for any channel. Each clip loops with the action and is included in exports until you reset it or reload the tab. Hiding the machine silences its motors. **Include sound** in the Export sheet is independent of the preview speaker. The material, tool, pressure and travel speed shape the sound of each gesture.
7. **Export** renders the whole film, by default at 1080 × 1920 and 60 fps, with optional 48 kHz stereo AAC. Turn off **Include sound** in the sheet for a silent film. The encoder can mix down to mono on devices that only support mono AAC. The scene, film and export settings are saved separately from the drawing on this device.

### The drawing machine

We chose **B · Pivot arm** from `prototypes/machine-drawing` for the default film. Its two rigid links turn at different speeds and fold away for the reveal. We set aside **A · Rail plotter** because its crossbar covered a strip of the picture. The studio’s earlier **Rail bridge** with a rotating blade and dipper is still available under **Machine**.

Both heads from `prototypes/arm-workshop` are available under **Pivot arm → Head**. **A · Sleeve gate** is the default. A sliding gate feeds a continuous stream down the tool axis and a single spring takes the drawing load. **B · Metering wheel** uses twin springs and six pockets to dispense batches beside the tip. The wrist compensates for the outlet offset. Both leave the same settled bed and follow the same marks.

Choose **Tool demo · Crescent** to see a wide diffuser, suction tip and fine nozzle draw a moon and two stars. **Watch pickup** and **Next change** jump to the rack in Inspect. **Draw and reveal** includes close shots of each exchange in the film. Both heads use the same ten sockets. The wheel uses the offset chute for pours. The latch sound follows the **Robot joints** volume.

On **Bare glass**, select **Pour tool** or adjust contact width. Up to 12 px uses the micro nozzle, 14–44 px uses the fine nozzle and larger widths use the wide diffuser. **Clump sand** uses the clump chute. **Lift sand** uses suction. **Clear** takes the stylus, ball or rake. **Soft sweep** uses the blade and **Blend** uses the brush.

Enable **Pour sand first** under **Machine** to reveal **Feed rate**. A faster sweep empties the same hopper sooner. **Inspect pour** jumps to the moving outlet. Adjust **Vibration** in **Inspect** to change the small spring movements under pressure. The head, feed rate and vibration are saved on this device and used for MP4 export.

**Inspect** pauses on the current pour or a drawing contact. Switch the elbow between **Right** and **Left** to uncover a detail and set **Lift height** for travel between strokes. The readouts show shoulder angle, elbow angle and tip height. **Lift tip** unloads the tip without moving any sand. The close inspection view and this manual lift stay out of the MP4. The selected elbow and travel height carry through to export.

Turn off **Show the machine on film** to film just the sand. The machine steps aside during **Draw a path**. **Flat plate** is an overhead view without the machine. If WebGL 2 is unavailable, the studio can still draw the pivot arm in a simplified overhead view.

Click an example film or press **Space** to play or pause. **←** and **→** step a frame, or a second with Shift. **Home** and **End** seek, **I** inspects, **G** shows the guides, **S** saves a still, **E** exports, **F** isolates the film and **Esc** goes back. Use **Cmd/Ctrl + Z** to undo and add Shift to redo. **Repeat** loops the preview. Export always renders one pass.

### Edit a camera story

New films open in **Camera → Story cut**. The director reads the machine schedule to frame the tool rack during pickup and locking, establish the work area and show brief close-ups as a pass finishes. The opening pour shows the mechanism and the falling grains. Long drawings return to the wider scene between details. The last shot holds on the completed picture.

With **AI guided** photo conversion, the director compares sequences of angles and shot lengths for each tool pass. It favours close-ups where the tool works on the subject or traces a contour, and wider shots for sweeping movements. The image models and camera planner run on this device. Other drawings use the motion, contact and tool data alone.

- During playback, the shot buttons jump to the next matching cut and keep playing. When paused, they preview the shot. Click a segment under the scrubber to pause at its start and open its settings.
- Scrub inside a shot and choose **+ Add marker**. Drag the segment to move its starting cut, or enter its **Source time** in seconds. The first marker anchors the start of the film.
- Choose a shot, zoom, orbit offset, aperture and motion. **Cut** switches angles immediately. **Glide** moves the camera from the previous shot over the selected interval.
- **Speed, sound and light** sets playback speed, relative volume, table colour and brightness for that shot. Speed changes also change sound pitch. The timeline stays aligned to the original drawing. The clock and export duration reflect the edited timing.
- **Reset shot** restores automatic framing at that time. **Delete marker** extends the previous shot. **Reset story** clears manual edits. **Try another cut** explores a different automatic edit. The chosen version stays the same through replay, reload and export. Undo and redo include marker edits. Edits are saved with the current drawing in this browser.

| View | Framing |
| --- | --- |
| Story cut | Editable shots generated from the action. The automatic edit accounts for the selected export speed. |
| Arm study | Keeps the elbow and wrist together from a low side angle. With the machine hidden or the rail bridge selected it follows the marks from the side. |
| Sand detail | Looks across the sand at the tool and the marks it leaves. The camera faces the exposed spring on either pivot head. |
| Draw and reveal | Starts close to the first cut, follows the action, then pulls back to show the finished drawing. |
| Follow the tip | Tracks the spindle throughout the shot and widens ahead of long moves. |
| Above the tray | Looks almost straight down, with the tray across the full width of the picture. |
| Three-quarter | From the near left corner, across the tray. |
| Low across the sand | Close to the table, with the room behind. |
| Flat plate | The original orthographic picture, without the 3D set. |

Choose a fixed view to show the manual sliders. Each slider moves one camera setting. **Orbit** walks around the table and **Height angle** raises the camera until it looks straight down at 90°. **Distance** and **Lens** set how close the camera stands and how much it sees. **Slide right**, **Slide away** and **Aim above glass** move the point the camera looks at, in centimetres from the centre of the glass. **Roll** tips the horizon. **Aperture** sets the depth of field. The lens focuses on the point the camera looks at, so the near and far ends of the table soften at f/2.8 and everything is sharp at f/16. Moving any slider turns the view into **Custom**, which is saved on this device with the other film settings.

Hold Option and drag the picture to orbit. Add Shift to slide the camera along the table. Hold Option and scroll to move in or out. On a custom drawing, the pointer meets the sand through the active camera.

Every view through the 3D set has a fine film grain. **Movement** can add handheld motion, a slow push or an arc to the selected view. Choose **Locked off** for a stationary manual camera. Preview and MP4 follow the same path.

**Open GLB…** in the table object menu loads a local model. Use a self-contained, uncompressed binary glTF 2.0 file with embedded textures. Choose something that reads well from above. Lightbox fits the default pose on the upper-right corner of the table and lights it with the rest of the scene. The object appears in exported films and stays available in this tab until you replace it. Reloading restores the last built-in choice.

### The lightbox and its controls

The tray stands on a dark anodised base. A control deck in front of the near rail carries a power switch, a knurled **Colour** knob ringed by a wheel of LEDs and a smaller **Tint** knob with a level meter. The knobs and lights always show the table light you set under **Look → Table light**.

Set **In the film** to **Dial it in at the reveal** for a colour change at the end of the film. The film opens in warm white. After the arm returns its last tool, it seats its open chuck on the Colour knob and turns it, so the glass sweeps through the hues to your colour, then turns the Tint knob, and parks. Each knob clicks as the chuck locks and releases. The visit adds about nine seconds, whatever colour you choose. With the machine hidden or the rail bridge selected, the knobs turn on their own at the same moments. The Machine tab names the knob the arm is holding. **Hold this light** keeps one colour for the whole film.

### The rooms

Each setting places the table in a photographed room. A CC0 light probe from Poly Haven lights and reflects in every surface, its photograph stands behind the table, softened by the lens, and the desk uses scanned wood with colour, normal and roughness maps. In **Morning sun** a low sun throws the window sash and leaves across the desk, the tray and the machine as real shadows. **Rainy window** lights the table from behind with cool, soft light. **Lamplight** pools one warm lamp on the table and leaves the room dark. Each room also lights the top of the sand, sets the brightness of the pane against the room and applies its own colour grade and bloom. The files are in [public/lightbox/scenes](public/lightbox/scenes), about 13 MB in total, and the sources are listed in the [credits](public/lightbox/credits.md#scenes). If they fail to load, the set falls back to its painted room.

The 3D set and local GLB objects need WebGL 2. Without it, Lightbox uses an overhead Canvas view. The built-in objects use simplified Canvas lighting and the pour, drawing controls, replay and export remain available.

### How the lightbox works

**3D · 1.48M grains** in the header means hardware WebGPU is running the Kare-derived solver. The shallow glass tray holds 1,482,835 grains. Each has a radius, three-dimensional position and momentum. A rounded contact patch follows each stroke. A broad contact loads one edge as it rolls. Four contact passes resolve overlaps with friction. Gravity and the local slope let a bank settle after the contact moves on. The simulation uses spherical grains and an approximate contact patch.

During pickup a hollow is dug into the bowl and its sides slide back in. The pour follows overlapping arcs and releases a stream that splits, falls and bounces. On the glass, the opening simulates a shallow layer in groups of up to 24 grains. They exchange momentum on a grid 60 times a second. Each impact can move earlier grains, and steep banks spread until friction stops them. The sound follows the pickup, release, impacts and remaining motion of the sand.

Lightbox caches the paths of these groups at 30 Hz and interpolates between them for playback, seeking and 60 fps export. The settled positions seed the individual grains for drawing, including when you skip or disable the opening. A given drawing and its sound repeat exactly on replay.

The lit sand is drawn in the plane of the glass and carried into the 3D set as the picture on the pane, together with the shadows of the stream. Close views add procedural grain faces at camera resolution, with finer grains for quartz and coarser ones for basalt. This surface detail fades as the camera pulls back. The grains in the air and the sand in the bowl are placed at their real heights, so the camera can look across them.

Light passes through the full column of sand above each point on the glass. The top grains catch highlights and ridges shade the side facing away from the key light. The [walnut tray](public/lightbox/credits.md) is bundled locally. The editor caches changes at settled stroke boundaries for faster seeks. MP4 export runs the same physical steps from the initial pour, independently of the preview cache.

If hardware WebGPU is unavailable, Lightbox opens in **2D**. You can also [open the 2D version](http://127.0.0.1:5180/?lightbox&physics=2d) to compare. It uses planar grain motion for drawing and approximates banks with local crowding. WebGL 2 accelerates the backlighting when available, with a Canvas fallback. Both modes use the same saved strokes and starting pour. The resulting marks can differ. Export keeps the active simulation.

The replay planner keeps contacts separate from the travel between them. It times each stroke, the lift at its end and the reach to the next mark. The pivot arm solves for its two joint angles directly from the tip position. The visible rake teeth and the three simultaneous sand contacts share one spacing and heading. Falling grains keep the travel of the spout they left, so they land under it. The pane lights the underside of the machine, more brightly as the sand is cleared.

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
| Lightbox | [src/lightbox](src/lightbox) | Stroke timing, tool sweeps, backlighting, drawing controls, fallback and MP4 replay. |
| Table and props | [stage.ts](src/lightbox/stage.ts), [stage](src/lightbox/stage), [model.ts](src/lightbox/model.ts) | Three.js lighting, glass registration, materials, animated objects and local GLB import. |
| 3D set and camera | [set.ts](src/lightbox/set.ts), [camera.ts](src/lightbox/camera.ts), [focus.ts](src/lightbox/focus.ts), [room.ts](src/lightbox/stage/room.ts) | One scene for the table, pane, machine and stream, then depth of field and grain. World units are the flat plate's pixels with Z above the glass. Camera views are in degrees and centimetres. |
| Pivot arm | [pivot.ts](src/lightbox/pivot.ts), [stage/pivot.ts](src/lightbox/stage/pivot.ts), [framing.ts](src/lightbox/framing.ts), [cinematic.ts](src/lightbox/cinematic.ts) | Joint angles, pickup and lifts, the Three.js model and automatic cameras. |
| Drawing tools | [patterns.ts](src/lightbox/patterns.ts), [tips.ts](src/lightbox/tips.ts) | Editable examples, contact widths and rake geometry shared by both solvers. |
| Rail bridge | [machine.ts](src/lightbox/machine.ts), [stage/machine.ts](src/lightbox/stage/machine.ts) | Kinematics and geometry of the rail-mounted blade and dipper. |
| Table layout | [film.ts](src/lightbox/film.ts), [sand.ts](src/lightbox/sand.ts) | Glass size, its place on the 9:16 plate, the bowl and where the drawing tool waits off the tray. Everything else is placed from these. |
| Choreography and presets | [motion.ts](src/motion.ts), [shots.ts](src/shots.ts) | Pure functions. Time is in seconds, coordinates are in tray radii, positive Y points down. |
| Playback and editing | [player.ts](src/player.ts), [main.ts](src/main.ts), [view.ts](src/view.ts), [style.css](src/style.css), [index.html](index.html) | Preview clock, controls and local storage. |
| Compatibility renderer | [relief.ts](src/relief.ts) | Canvas 2D height field and thumbnails. |
| Recording | [src/export](src/export), [render.mjs](scripts/render.mjs) | Fixed frame timestamps, sound, cancellation, reverse replay and batch processing. |

The circular rake and Lightbox share [Kare’s position-based grain contacts and friction](src/engine/contacts.ts). The rake runs four layers of grains at 60 simulation steps per second, including a 0.75 s lead-in. Grain colour follows its initial half of the bed. Changing the seed or physical path and seeking backwards replay the bed. Changing the light, colour or zoom reuses the existing grain positions. A loop replays small runs forwards and writes them in reverse order to limit memory. There is no dependency on a Kare checkout.

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. The separate `npm run test:studio` exercises grain conservation, seeking, fallback, device loss, persistence, sound preview and decoded MP4 frames and audio in Chrome on port 5193. It needs WebGPU and H.264 support. The audio export checks also need an AAC encoder.

The former Expo prototype and its local edits are preserved on the local branch `archive/pre-studio`. The Lightbox refinements are integrated on local `main`, based on the unpublished studio history. Use the local integration branch for follow-up worktrees until it is published.

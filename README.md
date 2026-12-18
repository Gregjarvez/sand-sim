# Sand Studio

A local browser tool for sand-art films. A drawing machine works a backlit 58 × 39 cm tray, filmed upright for TikTok, Reels and Shorts or across for YouTube. Only the film and its soundtrack appear in the exported video.

Read [What makes sand art worth watching?](docs/sand-art-direction.md) for timecoded studies of Karin Ito, Kseniya Simonova and Anna Strelkova, techniques for the robot and worked storyboards.

## Open Sand Studio

Use a recent desktop Chrome with hardware acceleration and Node 22.13+ (or Node 24+). For a fresh checkout, run `npm ci`. Start with `npm run dev` or the **Sand Studio** action in T3. Open [the Lightbox](http://127.0.0.1:5180/). Keep the same host and port to access your local drawing.

## Draw on a lightbox

### The workspace

The film fills the middle. The header names the current drawing, shows that it is saved in this browser and holds undo and redo, the shortcuts and the light or dark theme, **Storyboard** (B) and **Export**. Above the picture, the frame label (for example `9:16 · 1080 × 1920`) switches the film between vertical and landscape (O), and a chip names the grain solver. **Review** opens the finished film to check it. **Guides** (G) overlays the areas that TikTok, Reels and Shorts cover with their own buttons and captions, the 4:5 and 1:1 crops and a rule-of-thirds grid. On a landscape film it shows where YouTube's title, player controls and end screen sit, the 1:1 crop and the thirds. The guides never appear in an export. **Still** (S) saves the current frame. The transport below the picture holds play, the clock, preview speed, sound and loop. In Story cut the [tracks](#edit-the-cut) sit under it.

The Inspector on the right has five tabs, in the order a film is made. Press 1 to 5 to switch.

| Tab | What it holds |
| --- | --- |
| Draw | A blank tray and **Draw**, the hand tool for the next mark, and **Finish scene** for building up several scenes. Below them the open film's scenes, the examples and **Compositions**, the films you can put back on the table |
| Photo | Your **Library** and free photos, AI Director, local conversion and manual tracing. Drop a photo anywhere on the window to start |
| Stage | Room, table object, tray and sand, the table light and local light, and the machine with its opening pour, head, tool changes and **Inspect** |
| Camera | Shot, story timeline, movement and manual camera |
| Sound | The mix and your recordings |

Click a section heading to fold it. Folded sections stay folded in this browser until you open them again. Inspecting the arm, drawing a path or loading a photo brings its tab forward and opens its section. Press ? for every shortcut.

### AI provider

Run `npm run dev` on this computer. Choose **Codex CLI** or **Claude Code CLI** and a model under **Photo → AI Director** or in the storyboard. Both places show the same choice. The selected CLI must be installed on the server PATH and signed in. The integration was tested with Codex 0.177.1 and Claude Code 2.1.332. It uses the CLI account and its usage limits. To plan and revise a film in conversation, use **Studio AI** in the [Storyboard](#work-with-studio-ai). Local AI, Classic, automatic stories, editing and export work without either CLI.

**Privacy.** Importing and reopening photos stay local. With a TypeSafe key configured, rehearsal and Film Review automatically send rendered frames for analysis. See **Jev image checks** below for the data shared and how to disable this. **Generate drawing** shares the fitted photo, creative direction, current drawing tool and film settings including lighting, camera, machine, sound and export preferences with the selected CLI provider. **Director review** shares a contact sheet of rendered frames with the creative direction, film settings, sampled tool positions and cuts. Images are resampled as JPEG with a maximum dimension of 768 pixels. The provider processes requests remotely. The local server uses the AI SDK with CLI adapters, validates structured responses and removes its temporary request directory after each call. The endpoint accepts same-origin requests on HTTP loopback through Vite dev or preview. A static build alone cannot invoke the CLIs.

### Export for social

**Export** (E) opens one sheet for video and stills. A film is framed either vertical or landscape by its own camera. The feed and square formats are centre crops of that picture, so the camera and drawing never change between them.

| Format | Size | For |
| --- | --- | --- |
| 9:16 | 1080 × 1920 | TikTok, Instagram and Facebook Reels, YouTube Shorts |
| 16:9 | 1920 × 1080 | YouTube, on desktop, TV and embeds |
| 4:5 | 1080 × 1350 | Instagram and Facebook feed posts, as a centre crop of a vertical film |
| 1:1 | 1080 × 1080 | Square posts, as a centre crop of either frame |

**Camera → Tray axis** lays a photo **Across** the tray, upright from the long near side, or **Along** it, turned so its top runs to the tray's left end and filmed from the right end. Along the tray, the 58 cm side runs up a vertical film, so a tall subject such as a figure, a tower or a portrait fills the frame (Above the tray stands about a quarter closer). The Photo tab, the director and the review still show the photo and the sand upright. Changing the axis fits an open photo again for the next drawing. It suits a vertical film; with a landscape film it leaves the tray small.

Choosing **16:9** turns the film to landscape, and choosing **9:16** or **4:5** turns it back, so one drawing can go out as a long YouTube film and a vertical cut. The frame is also under **Camera → Orientation**. Landscape is not a crop of the vertical picture. The lens turns with the frame, the fixed views stand closer, and every automatic shot is framed again, so the wide tray fills the screen. Story markers, Mica's performance and lighting are kept.

Choose **1080p · 60 fps** for the final film, **1080p · 30 fps** for a smaller file or **720p · 30 fps · draft** for a quick check. **4K** renders 3840 × 2160, or 2160 × 3840 for a vertical film, at 60 or 30 fps, mainly for YouTube, which gives 4K uploads a better codec and bitrate that also helps 1080p viewers. TikTok and Reels play at 1080p. At 4K, Mica, the machine, the tray and the room are drawn at full resolution, and the sand shows its individual grain faces in wide shots too. The light through the sand comes from the same 1360 × 924 field at every size, so the shapes of the marks are no sharper than at 1080p. On an M5 Pro a 10-minute photo film took about 6 minutes at 1080p · 60 fps, about 17 minutes at 4K · 30 fps and about 40 minutes at 4K · 60 fps. **Speed** renders a 2×, 4×, 8× or 12× time-lapse of long drawings, such as photo conversions. A 12× photo film runs about a minute, for a Short. Time-lapses are silent, so add music in your editor. The sheet shows the length, size and file name before you start. Progress and the time left appear in the sheet and the tab title. You can close the sheet while it renders and reopen it from the header. **Cancel** stops it.

Under **Still**, save **This frame** or the **Finished** drawing as PNG or JPEG in the same formats, or **Copy** it to paste into another tool. Files are named after the drawing, format and time, for example `sand-bloom-9x16-20261213-0905.mp4`.

### Storyboard

**Storyboard** in the header (or B) opens a page for planning a film of several pictures with the AI. The board holds ordinary pictures. The sand engine turns them into robot strokes afterwards, when you choose **Draw in sand**.

For a finished example, open **Draw → The Last Light**. The skiff sails under a sun that becomes a lighthouse beacon, then an owl’s eye. All three scenes use one tray. The robot parks at each break to show the picture. It sets the film to 16:9, across the tray, with river sand and the pivot arm. Undo restores the previous drawing and settings.

#### Compositions

The page opens on your library. Describe a film and choose **Plan with AI**, or start from a **Blank board**, your own images (**From images**) or **Stylised strokes**. Every board saves itself as you work, with its pictures, notes, conversation and finished film. Open a tile to return to its board, or choose **Open film** to put its film on the table. Finished films are also in the lightbox under **Draw → Compositions**. A film made on the lightbox, by hand or with an edited camera, joins them with **Scenes → Save composition**.

The library is a folder on this computer, `~/.sand-studio/compositions`, with one folder per composition holding its pictures as JPEG, PNG or WebP files beside `board.json` and `film.json`. The local server reads, writes and serves them, so every browser and checkout on this computer opens the same library and clearing browser data does not touch it. Copy the folder to back it up, or set `SAND_STUDIO_LIBRARY` in `.env.local` to keep it elsewhere. If the server stops while you work, the board says **Not saved** and tries again until it is back. Deleting a composition removes its pictures and film but not the drawing on the table. The draft from earlier versions moves in on the first visit. Each board has its own address, so Back and Reload work. The film on the table is saved too, in the browser, however long it is.

#### The canvas

- Scroll to move around, pinch or hold ⌘ while scrolling to zoom, and press 0 or **Fit** to see everything. Drag a card to place it anywhere. Drop it on an arrow to move it there in the film. **Tidy** lines the scenes up in film order.
- Type on a card to name a scene and describe its picture. Drop pictures on the canvas to add scenes, or on a card to replace its picture. A film needs 2–24 scenes with pictures. Large pictures are stored at up to 2048 pixels.
- Select an arrow to choose how the next picture appears. **Auto** works around shared features and rehearses alternatives for large changes. A plain white card asks for bare glass. **Carry** reshapes the existing drawing and keeps sand on the tray even for a white card. **Clear** sweeps it empty. **Keep part** protects a circle during clearing. The new picture can still redraw that area, so line the pictures up first. The + on an arrow adds a scene there.
- Double-click the canvas for a sticky note. Notes are shared with the AI and never appear in the film.
- The **Scene** panel sets the transition, the hold, the crop and a direction for the AI Director. **Crop and align** overlays the previous picture.
- With a card focused, ⌥← and ⌥→ move it through the film and Delete removes it. Undo and Redo cover the board, separately from the lightbox.

#### Work with Studio AI

For **Plan with AI**, the story alone is enough. Try “A child grows up waiting for the same robin to return each spring.” Studio AI starts with images that evoke the feeling. A dark curve might survive when a bird disappears. Only in the next picture do we see it as a closed eyelid. A shadow beneath the lashes might lead us somewhere else entirely. If you mention a film, Studio AI takes inspiration from its mood or central idea. Name any characters, events or ending you want to keep.

The planner keeps the illustration style and recurring features in the film brief. It uses [written studies of the artists’ gestures and timing](docs/sand-art-direction.md#watch-how-the-picture-changes) and the [watch sequence in Anna Strelkova’s sand art love story](https://www.youtube.com/watch?v=JLJiYl06oX8&t=160s). The videos stay out of model requests. In the planner’s [worked example](docs/sand-art-direction.md#the-dry-place), a leaf becomes a shelter. Only the last picture shows whose wing it is.

Tell Studio AI how many pictures you want. That total includes the moments when a shape can still mean two things. In a two-picture film the first picture can do both jobs. To slow down a change on an existing board, try “Keep the number of scenes. In scene 3 let the first new shape appear while the old outline still reads. Save the detail that explains it for scene 4.”

Each transition can keep a different part of the drawing. For example, when the rings of a black hole become tree rings, the curves can stay while solid wood fills the centre. A crack in the wood can then guide the eye towards the bark. When revising a card, describe what fills the space where the old subject used to be. Put the order of the changes in the scene’s direction for the AI Director.

Say what you want in the **Studio AI** panel, for example “Make the ending land harder” or “Add a scene where the bird hides under a leaf”. The AI sees the board and edits it directly: it adds, rewrites, moves and removes scenes and leaves notes. Changed cards light up, the reply lists each change and **Undo these changes** takes the whole reply back. Select a card first to talk about that scene. Rewriting a description keeps the picture and marks it **Outdated** until you choose **Redo**.

It never makes pictures or draws the film by itself, because pictures use a paid service. Sending shares the board’s text and notes, up to ten recent messages and, when **Include images** is on, one JPEG sheet of at most 768 pixels with every picture on the board, including your own. They go to the CLI provider shown in the panel.

#### From pictures to sand

One button in the corner holds the next step.

1. **Create images** makes the missing ones in order, one billable request each. The line beside the button says what is sent and the rough price of the batch. A request sends the description and, after scene one, a reduced copy of the previous picture, including your own. The menu beside it chooses the model and shows its rough price for each picture: [Nano Banana 3](https://fal.ai/models/google/nano-banana-3) (the default), [FLUX.3 Klein](https://fal.ai/models/blackforestlabs/flux-3/klein/edit-image) (the cheapest), GPT Image 2.6 Sunburst, GPT Image 2.6 Flare or Seedream 5.5. Each board remembers its model. They all run through [fal.ai](https://fal.ai) with one key: set `FAL_KEY` in the project’s ignored `.env.local` and restart `npm run dev`. CLI sign-in is separate. Pictures are 3:2 landscape. They come back directly and stay out of fal.ai’s request history. Keep one model for a whole board, since each picture edits the last.
2. **Draw in sand** feeds the pictures to the engine chosen under **Film → Sand engine**. Classic, Fidelity, Mica Orbit and Local AI draw on this computer. When configured, Jev checks the result of every engine and the Director can redraw a flagged scene once. **AI Director** uses the chosen AI model with Local AI. For each scene it shares the brief, titles, description, direction and a contact sheet with the previous, current and next pictures and the simulated tray, plus the previous transition, note, hold and shots. Unchanged requests reuse their direction until you leave the board. You can keep editing and chatting while it works.
3. The film is saved and opens on the lightbox as one undoable 16:9 edit with river sand and the pivot arm. If you carried on working, the button waits as **Open film** instead. Each card then shows its sand in the corner. Point at it to compare it with the picture.

A dark crescent on bare glass takes one tapered pour. A bright crescent in shadow takes one turning blade stroke through an existing bed. The planner measures the width along the curve, checks where the tool can reach and keeps neighbouring stars and pinpoints as separate gestures. A shape too wide or intricate for one stroke goes through the full shading and carving process.

When a pool of light surrounds a subject, the arm lays a graded bed, rolls sand outwards in overlapping turns and leaves a dark bank at the edge. It can leave a central mass for the subject, cut in the eyes and pick out points of light in the surrounding sand. An open sky needs different treatment. The arm lays sand close to the silhouettes, banks loose grains against them and adds fine dark lines last.

Between scenes the planner compares the fitted pictures and measures the actual sand. It tries to keep unchanged features still, push loose sand into new shadows and brush a bank back into an opening that needs to get smaller. A large change can leave traces of the earlier picture around the edges.

Choose **Fidelity** in **Film → Sand engine** to match a bold subject with a diffuser, sweep blade and three-tine rake. Mica tests up to nine techniques on a small copy of the sand, favouring strokes that improve the match with fewer tool changes. **Auto** and **Carry** reuse the existing sand. Choose **Clear** for a major change from dark to light, or **Isolate** to keep one part. Scene length limits the number and duration of drawing moves. Clearing, holds and the final edit can add time. Select **Draw again** to apply a new engine to existing pictures.

Choose **Mica Orbit** for a series of aligned pictures. With **Auto**, Mica carries one tray through the story. Expanding elliptical passes lift excess sand and pour into the gaps. The arm checks the resulting grain density before adding fine lines and highlights. Keep a shared feature in the same place across pictures to let it survive the transition. **Clear** and **Isolate** still work for deliberate scene changes. For a shorter film, use time-lapse export.

For a shaded illustration the arm varies the flow along each pass to keep the intermediate tones. It lifts excess sand where the picture changes, adds missing shadows and picks out fine lines and points of light. That lets a hand move across a table while the grain of the wood stays visible. Classic, Local AI and AI Director all use these strokes.

With **Auto**, a local change leaves the rest of the drawing alone. When at least a sixth of the fitted picture changes, Classic, Local AI and AI Director rehearse two approaches on copies of the existing tray. One concentrates on the changed areas. The other reshapes the wider field. Both move sand into the new picture. A separate clean redraw helps the planner judge the final image and its shared detail. Among equally readable options that preserve the shared shape, it favours a stronger visible change within one second and discounts slow rebuilds. Explicit entrances skip the comparison. Saved films keep their strokes.

**Film → Scene length** is the time the arm may spend on each scene: 30 s, 60 s, 90 s (the default), 2 min or 3 min. It never speeds the arm up. A shorter scene gets fewer marks, with the figures first, and a longer one more detail. The length is a guide: an empty tray takes about half as long again, and holds and Mica’s pauses come on top. Twelve scenes at 90 s run for 20 to 25 minutes.

The **Film** panel shows the engine and scene length used for the saved drawing. Changing the selectors sets up the next drawing. **Open film** plays the saved strokes, and **Draw again** replaces them using the pictures already on the board. Renaming scenes or changing holds updates the current film without drawing it again.

#### Stylised strokes

**Stylised strokes** on the library page works without pictures. **Load an example** to preview it locally. Try *When the Lantern Stilled*, a model-generated score refined on the simulated tray. A lantern swings in a fishing hut. As the water rises, its light becomes a fishing float and then a fish’s eye. Watch the lower wave under the float. Its curve is already drawing the belly of the fish.

In *The Shape of Sound*, a drop becomes a bead on a vibrating string, then the breast of a bird. *The Flower Sees* was generated from two reference drawings. The centre of a flower becomes a pupil.

For a new performance, run the dev server and sign in to Codex CLI or Claude Code CLI. Choose **Conceptual** for a story driven by a changing symbol or **Abstract** for rhythm, geometry and negative space. Enter an idea, add up to four **References**, or do both. Try “An eclipse becomes a clock, then a seed. Keep the first two scenes quiet and let the last one burst open.”

**Generate** sends the brief, approach and optional reduced JPEG contact sheet to the selected provider. Images appear in selection order, left to right and top to bottom. The AI interprets them together and chooses one recurring shape, a circle, seed, diamond or crescent. It plans two to five scenes with original curves, gestures, repetitions and transitions. The robot works around the shared shape on one bed of sand. The reference pictures are never placed on the tray.

Review the simulated reveals in warm light. **Save and open** keeps the film in your compositions and replaces the drawing on the table in one undoable edit. Existing light settings can change its appearance. The reference sheet stays in the current page. Cancel leaves the open film unchanged.

#### Build scenes by hand or from individual photos

For your own film, choose **16:9** for YouTube. Start from **Bare glass**, a layered example or a converted photo. You can keep any of these as a single drawing or continue on the same tray.

- **Draw by hand.** After placing the first marks, select **Finish scene 1** in Draw. Select **Draw** to continue over the last picture. The **Gesture** menu includes deposits, broad cuts, shading, fine details and groups of strokes fitted to your guide. Adjust the width and peak pressure or flow. On release the robot fits the pressure and speed changes to the completed path. Finish each new scene when its picture is ready.
- **Continue with a photo.** Select **Next photo** in Draw, then **Add as next scene** in Photo. **Sand performance** reshapes the existing sand. Local AI and Classic plan a more detailed conversion that can lift grains. This closes any unfinished scene and adds the next one. For a shared detail like the beacon, align it in the fitted images or shape it by hand. **Replace drawing** and AI Director generation start a separate drawing.
- **Review and export.** Select a time in Draw to jump to the completed picture. Rename scenes and set each pause between 1 and 12 seconds. The automatic Story cut stays close to the nozzle or tool through each pass, returns to the whole drawing every few close-ups and shows it during scene breaks. An edited camera track takes priority. Scene names stay in the editor. Export renders the entire performance, including transitions and holds.

### Draw

A new session starts muted on **Bloom**. A brass pivot arm picks up its stylus, traces thirteen petals in a single stroke and returns the tool. With reduced motion enabled, Story opens paused at the first shot.

Try **Stylus** for a fine cut, **Ball** for a round track or **Rake** for three parallel grooves. On **Bloom**, **Moon River** and **Paris**, changing the tip, width or pressure redraws the example at the current point in the film.

Choose **Draw** to work straight down on the glass with a mouse, finger or pressure-sensitive pen. Lift between strokes and choose **Done** to see the machine follow the path. When starting from Bloom, Moon River or Paris, the first stroke replaces it. Press Escape before the first stroke to keep the example. **Fresh sand** clears the drawing.

For your own drawing, the tip, **Width**, **Pressure** and **Stroke** apply to the next mark. Use **Clear** at full pressure to expose the glass, **Sweep** at 25% for a faint band of light or **Blend** to drag loose grains back across a clearing.

For layered sand art, choose **Bare glass**. Use **Stroke → Pour** to build dark areas with repeated passes. Try 10% flow for mist and 75% for a foreground ridge. Enable **Clumps** for raised clusters and loose crumbs. Tap to place one cluster or drag to trace a bank. Switch to **Lift** to pick up grains and expose the light. **Clear** pushes grains into banks instead.

Try **Bare glass → Gesture → Whip**. Trace a long C from the top down. When you lift, the thin guide becomes a tapered pour. Select **Done** to watch the arm accelerate through the bend, pinch off the stream and follow through. **Width** controls the widest part and **Flow** controls how much sand lands.

Try **Draw → Night Watch**. The arm opens the light around an owl, then brushes its eyes closed and turns the same sand into a cat on a crescent moon. **The Breaker** leaves a boat in the clear space under a wave. **Still Water** builds a branch, opens a lotus and cuts the reflections. All three are editable landscape films. The [artist motion study](docs/artist-motion-study.md) links the gestures to filmed performances and measures pouring, shaping and removal.

| Gesture | What to draw |
| --- | --- |
| **Cast** | Sweep across glass to scatter a broad, streaked veil. The arm speeds up as the flow fades. |
| **Beads** | Tap once for a small pile or drag for rhythmic drops. Increase width to space large drops farther apart. |
| **Gather** | Push a pile ahead of the blade. Turn to roll the grains off one end and into a new ridge. |
| **Curl** | Draw through sand to expose a bright channel. Reverse direction to bank the ridge on the other side. |
| **Pluck** | Pull from the thick end of a highlight towards the fine point. |
| **Fan** | Trace the longest strand of hair, spray or a feather. The stylus makes five separate passes that open towards the tip. |
| **Ripples** | Draw down through a dark patch. The stylus cuts broken reflections across your guide. |
| **Frond** | Draw from the base of a stem to its tip. The nozzle returns along the stem and pours pairs of curved leaves. |

For **Fan**, **Ripples** and **Frond**, lift to turn your guide into a group. **Undo** removes the whole group. **Stylised strokes** can use the same gestures and checks each generated stroke against the shared motif.

With **Pour** selected, choose one of ten swatches under **Sand** to fix the mineral for the next stroke. **Same as Stage**, the first swatch, keeps the stroke linked to the **Sand** setting in Stage. Fixed grains keep their mineral when blended, pushed into banks or lifted. **Valley** builds its distant peaks in quartz, warmer slopes in river sand and foreground in basalt. It demonstrates the sequence and can be extended with **Draw**. These drawings skip the full-bed opening and use the planar grain solver with either camera. Export replays the same sequence of deposits and removals.

Use **Photo → Choose photo** or select a thumbnail in **Library**. The editor fits the photo onto the pane and extends nearby shapes into any margins. Check the **Photo** preview and adjust **Trim** if needed.

For a single image choose **Method → Fidelity** and set **Scene length**. This local method uses Stage sand and works best with high-contrast shapes. A spinning cast, a fan or a flowing curtain lays down sand. The blade can curl, gather or peel it away from an edge. The rake spreads, ripples or twists three trails. The planner picks the moves from the image. Fine detail may be lost on the reduced search grid.

For a short performance made from one picture, choose **Method → Sand performance**. It runs the storyboard gesture planner locally without a model download or an AI service. It uses the Stage sand. Choose a **Scene length** from 30 seconds to 3 minutes. This is a budget for detail. Travel, refills and editing affect the final running time. Start with a picture that has a strong silhouette and a broad area of light or shadow. Use **Add as next scene** to work the next picture into the same grains.

**AI Director** is the default. Choose Codex or Claude, optionally describe a creative goal and click **Generate drawing**. Within your brief and sand palette, the director chooses the conversion, focus regions and their order, Mica's performance, accents, light, room, tray, sound and format. It also orients the film: vertical for short-form feeds or landscape for YouTube, and for a tall subject in a vertical film it can lay the drawing along the tray (**Camera → Tray axis**). The local planner converts the photo into strokes. Story cut chooses angles from the simulated action for both photos and storyboard films. You can still change any shot on the timeline. This replaces the drawing in one undoable step. **Cancel** stops a pending generation.

The director's brief separates hard limits from knowledge. The limits are physical ones, such as tool widths, which surfaces take a pour, and how long a pause can be. The knowledge covers what tends to work in a vertical feed: early movement, captions over the bottom fifth, Mica being hard to read when small, and how a held-back subject lands. For a long landscape film on YouTube it covers calm pacing, longer shots and where the player covers the picture. A review judges a vertical film as a phone viewer and a landscape film as a YouTube viewer. It is free to use or ignore that knowledge. It also gets every sand's colour, so it can choose sands by appearance.

Open **Review** above the film to see local checks. We chose **A · Timeline** from `prototypes/review` because chronological playback shows whether a cut interrupts a gesture. **B · Contact sheet** grouped findings by priority and lost that context. The silent review samples the selected delivery crop for abrupt inserts, prolonged stillness, low contrast and framing issues. It protects portraits, acting beats and scene rests from the stillness check. Select a moment, step through the evidence, loop a passage or open the frame in the editor. **Keep as is** marks a finding for this review session. A sampled review can miss events between frames.

**Jev image checks (beta).** Set `TYPESAFE_API_KEY` in the ignored `.env.local` file and restart Vite. This enables automatic checks. To keep only manual checks, set `SAND_STUDIO_JEV_AUTO=off` and restart. Without a key, rehearsal and local review continue as usual.

- **Rehearsal** checks each simulated sand preview against the scene description or title during **Draw in sand** and generated compositions. A placeholder title gets a general readability check. Below 80%, the selected Director sees the sand, description, score and current drawing instructions. In **AI Director** mode it also sees the fitted target beside the sand. With **Classic**, **Mica Orbit** and **Local AI**, the source picture stays on this computer during the check.
- **One redraw per flagged scene.** The Director can adjust contrast, focus regions and finishing marks, or revise the gestures of a stylised composition. Studio starts again from the same incoming grains. Jev checks the new sand against the same description. The higher score wins and ties keep the first drawing. A score below 80% stays flagged even after improvement. The chosen strokes carry into the next scene. Pictures, entrances, shared motifs, holds and camera instructions stay in place. Different strokes may change the drawing time.
- **Results** appear on scene cards and composition previews. If the Director declines, proposes invalid marks or the recheck fails, Studio keeps the first drawing. A Jev outage skips checks for the rest of that rehearsal. **Open film** uses the saved drawing. For a board with a current film and automatic checks on, **Film → Redraw and check** rehearses the same pictures again and replaces the film only if the checks finish. Edits to the cut then start over. Bundled examples stay local.
- **Film Review** opens on the local timeline. Scene checks run at each reveal and blind reads run on up to 12 frames across the cut. **Stop Jev** leaves the timeline available. In **Blind read**, select a reveal result to visit the first sampled match or a missed reveal. The time shown measures how far the sample preceded the planned reveal. It cannot establish the exact moment a viewer recognised the subject. Playback and export launch no checks.

- **B · Scene check** opens at the scene’s reveal. Edit **Must show** and **Keep out** for this review, then check the current frame or all scene reveals. For example, check whether the lighthouse is visible and the owl is still hidden. A pass needs the required detail at or above the threshold (initially 80%) and the unwanted detail at or below its complement (20%). Moving the slider uses the same answers. Select a result to revisit its frame. On a flagged frame, the optional second opinion sends the frame and requirements to the selected Director. No changes are applied.
- **C · Blind read** asks what stands out in a single frame. Edit the drawing choices, optionally make your own pick and choose **Read frame**, or sample up to 12 frames across the film. Jev gets the same choices for each independent reading. Studio compares the result locally with known shot subjects. These are choices from a list, so agreement cannot establish how a person would interpret the film.

The local server uses the [TypeSafe JavaScript SDK](https://docs.typesafe.ai/go/js-sdk) with retries disabled. Each new reading sends TypeSafe one rendered JPEG and either the scene requirements or possible subjects. These calls and Director referrals may use credits. Blind reads omit the intended answer, your pick, timing and film sequence. Closing Review cancels pending checks. The tab reuses up to 64 successful automatic readings by frame and question, storing only hashes and answers in memory. The key stays on the local server. [TypeSafe describes image support as experimental](https://docs.typesafe.ai/images).

To have the director check the film, choose **Director review** in Photo. Lightbox renders up to 12 key frames: the opening, the first sand, each Mica beat, a spread of shots, the reveal and the final frame. It measures when the sand first moves, Mica's size and position, how much of the drawing is in the picture, and anything under TikTok's caption. The provider receives one contact sheet with these frames, the reference photo beside the finished sand, and close-ups of Mica, along with the measurements. No video is encoded. The panel below shows its verdict, notes by frame number and any proposed revision of the camera, Mica or light. **Apply revision** is one undoable edit. **Director review** checks the current film again at any time. A review never replaces the drawing. If the sand needs work, the notes say what to change. This whole-film Director review runs only when you ask.

For detailed conversions, the initial choice is **Sand palette → Stage sand**. Local AI and Classic use the sand in **Stage → Sand**, initially **River sand**. AI Director chooses that one sand for the subject, such as garnet for a red-suited hero or coral for a pink flower, and sets **Stage → Sand** and the table light to match. A sand you pick yourself in **Stage** during the session is kept. A new table light is dialled in by the arm before it draws. Deep pours make dark silhouettes. Thin pours and channels cut through the sand let the glass shine through.

For a single detail that depends on colour, choose **Stage sand + AI accent** with AI Director. Try “Pick out the red sail on the grey water.” The planner checks whether the suggested hue stands out from the surrounding area. A shadow or an overall colour cast stays in one sand. A distinct feature can get one extra sand during the broad pours, with finer detail shaped in the Stage sand.

For a wider palette, **Duotone** uses quartz and basalt. **Natural** adds river sand for midtones. **Colour match** picks the closest mineral to each path's average colour, excluding gravel and colours covering less than 4% of the shaded picture. The director can pin regions and pour marks within the selected palette. Flow adjusts for how much light each mineral blocks.

With at least one refinement pass, the Director starts near an early feature and checks the sand after a few seconds. The planner uses the blade or stylus to push spills away from connected highlights. It can use suction for small spots and deep corrections. Tool changes add time to the film. To guide the opening, try “Start with the eyes and save the background for last.”

The library keeps the latest successful Director plan, trim and direction with the original. **Reuse saved plan** restores its palette. For a mixed plan, **Rebuild in one sand** keeps the direction and shots and uses only your current Stage sand. Both run locally and leave the saved plan intact. Edits made later on the timeline belong to the current drawing. Deleting the library photo also removes its saved plan.

**Local AI** lets you adjust the settings manually and runs entirely in the browser. It shares the same local vision stage as AI Director. Two [bundled models](public/lightbox/credits.md#local-photo-analysis) find the main subject and contours on your device. Open **What the AI sees** to see the subject in amber and edges in white. Landscapes may have strong edges without a single main subject.

The planner uses those maps on a 680 × 462 grid to steer the tools and prioritise detail. It measures the light coming through the glass after each pass. Early pours leave room for later corrections. In one sand, a bright opening can be rolled out of a graded wash. **3 passes** with **Detail** above zero adds a micro nozzle and suction pass along contours, then traces them with fine ink and stylus lines.

Local AI and Classic draw a photo like a sand artist who keeps the viewer guessing. The setting goes down first, then the body of the subject, and the detail that names it lands last: a face, two eyes and a mouth, or a fox against the moon. A small figure is kept back whole. The subject map finds the body and the densest detail within it, preferring small dark marks such as eyes. Classic, without the maps, uses local contrast. Each stage checks for spills on the finished part beside it. Turn off **Fine-tune → Reveal the subject last** to draw the whole picture at once. AI Director plans its own order with early and late regions. **Classic** uses the original 340 × 231 brightness converter without loading the models. All four methods save real strokes for replay and MP4 export. **Undo** restores the previous drawing.

Sand shows only light and shade, so before planning, all four methods turn colour into tone. Where a subject stands apart from the background mainly by colour, such as a green aurora in a blue sky or a red-lit face in the dark, it is moved further from the background's brightness. Photos whose brightness already separates subject and background barely change. **Detail** controls how many corrections the robot makes, **Contrast** changes tonal separation and **Texture** emphasises edges. **Relief** adds clumps near bright flecks on dark edges in the lower part of the image. Set it to zero for portraits or lettering. A detailed photo usually takes 14 to 23 minutes to draw at natural speed, enough for a long-form film and under two minutes at 12× for a Short. Reduce **Refinements** or **Detail** for a shorter film.

**Find free photos** searches Pixabay and Unsplash. Try **Moonlight** or **Cave mouth** for a light framed by dark ground, or a silhouette against a large bright sky. **Drawings** searches Pixabay illustrations and vectors. Try **Night scenes** or **Paper cuts** for broad shadows the robot can carve, or ink and line drawings for fine deposits. Unsplash's free API has no illustration search, so drawings need a Pixabay key. For stock searches, copy `.env.example` to `.env.local`, add a [Pixabay](https://pixabay.com/api/docs/) key or an [Unsplash](https://unsplash.com/oauth/applications) Access Key and restart `npm run dev`. Keys stay on the local server. **Space** searches NASA's public-domain astronaut portraits and needs no key. Results are cached for a day, which keeps Unsplash's demo limit of 50 searches an hour within reach.

**Photo → Library** keeps imported originals in this browser, including dropped images and tracing guides. Select a thumbnail to reopen it, **Trace** to use it as a guide, or **Delete** to remove the saved copy. Clearing site data also clears the library. Keep your original files as a backup.

Each photo and search result carries a **Sand fit** score out of 100. Hover it for the reasons. The score looks for a readable subject, separation in tone and room for the tools to move. Both ink on white and substantial light shapes in a dark field can score well. A tiny isolated highlight, a busy texture or features distinguished only by colour can still be hard to read in sand. Transparent PNGs are scored on white. Opening a photo in Local AI or AI Director refines the score with the subject and contour maps.

**Trace** places a temporary guide on the glass. Only your marks appear during replay and export. Choose **Convert the photo** to open the same guide in Photo before generating.

Lightbox keeps one local drawing. A drawing saved on the earlier upright tray keeps its coordinates, so marks below the new glass are lost. Choose a demonstration or **Fresh sand** to start again on the wide tray. Choosing another drawing replaces it. Undo is available until reload. The previous prototype's saved strokes can be reopened from **Examples → Earlier drawing**. They now move the sand, so their appearance changes. The original data stays in a separate storage key.

### Make a Lightbox film

1. Choose an example or draw a path. Enable **Opening pour** to start at the bowl. A telescoping column lifts the arm, a brass nozzle dips into the sand, and the stream sweeps across the glass. With the opening enabled, choose **Fresh sand** to play the preparation on its own. Start a stroke to skip to the prepared bed, or export the pour before adding any strokes.
2. Under **Stage**, choose **Morning sun** for low sun through a window on a light oak desk, **Rainy window** for soft grey light in an artist's workshop on weathered planks, or **Lamplight** for a single tungsten lamp on varnished wood in a dark room. Pair the setting with a **Tray** of **Walnut**, **White oak**, **Brushed brass** or **Ivory ceramic**. Turn the **Table light** dial or use the arrow keys to change the hue of the glass. Set **Tint** to zero for white, or try 35° at 60% for a deeper amber. The reset button restores warm white. These choices are saved with the film and leave the drawing and playback position intact.
3. Choose one of ten sands under **Sand**. The mineral changes transmitted light, grain texture, falling grains and sound. Switching minerals preserves the strokes, pressure and grain positions. It affects the prepared bed and pours set to **Same as Stage**. Pours with a fixed mineral retain their own appearance and sound.
4. Set **Object** to **Beeswax candle**, **Olive sprig**, **Steaming tea** or **None**. The flame, leaves and steam follow the film clock.
5. Use the triangle above the timeline to jump past the 7.6-second opening. The return button takes you to the first frame. The preview speed runs from ¼× to 8× and changes playback and listening speed together. Export uses natural time including travel, tool changes and settling. Apply time-lapse effects after export.
6. Click the speaker or press **M** to hear the preview. Under **Sound**, adjust **Master** (initially 35%), **Sand pour**, **Robot joints** and **Drawing** (initially 30%) during playback. Set a channel to zero to mute it. The mix is saved locally and applies to MP4 export. The pour channel includes pickup and settling. Under **Your recordings**, choose a short, steady sound for any channel. Each clip loops with the action and is included in exports until you reset it or reload the tab. Hiding the machine silences its motors. **Sound** in the Export sheet is independent of the preview speaker. The material, tool, pressure and travel speed shape the sound of each gesture.
7. **Export** renders the whole film, by default at 1080 × 1920 and 60 fps, with optional 48 kHz stereo AAC. Turn off **Sound** in the sheet for a silent film. The encoder can mix down to mono on devices that only support mono AAC. The soundtrack is mixed in a background worker before the first frame, so a long film's separate tracks never fill the page. The sheet shows **Mixing the soundtrack…** while it runs, about 13 seconds for a 10-minute film. Natural-time exports of any length keep the full soundtrack. **Even loudness · −16 LUFS** (on by default) measures the mix as YouTube does (ITU-R BS.1770) and brings it to −16 LUFS, holding peaks under −1 dBFS with a gentle look-ahead limiter. At the default 35% Master the raw mix sits near −56 LUFS, far too quiet for YouTube, which turns loud uploads down but never turns quiet ones up. The channel balance still applies. Turn it off to export at the Master volume. The status line after an export shows the change, for example `sound −56 → −16 LUFS`. The scene, film and export settings are saved separately from the drawing on this device.

### The drawing machine

We chose **B · Pivot arm** from `prototypes/machine-drawing` for the default film. Its two rigid links turn at different speeds and fold away for the reveal. We set aside **A · Rail plotter** because its crossbar covered a strip of the picture. The earlier **Rail bridge** with a rotating blade and dipper is still available under **Stage → Machine**.

We chose **B · Scout** from `prototypes/pip` for Mica. The wide visor and moving ear fins keep expressions visible in vertical films. We set aside **A · Button** because its smaller eyes were harder to read at phone size. Mica is on whenever Lightbox opens. Under **Stage → Machine**, turn off **Mica** to restore the plain wrist until you reload. Mica is the series' recurring character, so every AI Director film also turns him back on with the pivot arm. The director directs his performance but cannot hide him. The wake and finish notes share the **Robot joints** volume slider. Mica reacts to tool changes and the last stroke without changing the marks or timing.

Both heads from `prototypes/arm-workshop` are available under **Machine → Head**. **A · Sleeve gate** is the default. A sliding gate feeds a continuous stream down the tool axis and a single spring takes the drawing load. **B · Metering wheel** uses twin springs and six pockets to dispense batches beside the tip. The wrist compensates for the outlet offset. Both leave the same settled bed and follow the same marks.

On **Bare glass**, the turntable holds Ivory, Marble, Desert, Coral, Garnet, Fine quartz, River sand, Gravel, Volcanic basalt and Starry. River sand starts at the brass pointer. The turntable takes the shorter route to bring each requested sand to that same pickup point while the nozzle is clear. The pivot arm and rail machine fill before the first pour. When the next deposit would exceed the remaining supply, the machine pauses, tops up and resumes at the same point. Before switching minerals it returns the unused sand to its original bowl. Watch the bowl levels and hopper change in **Story cut**. Refills add time to the film. Hiding the machine skips the trips.

The shelf prototype in `prototypes/shelf` led to option B, the rotating shelf. Both machines can reach the same pickup point, and the compact platter leaves room for the cartridge rack. Option A, the stepped shelf, required separate reaches over the front row.

Photo conversion groups pours of the same mineral within each tool pass and regional priority. Hand-drawn strokes keep their original order.

Choose **Draw → Crescent** to watch the fine nozzle pour the moon in a single sweep and trace two five-point stars. Try **Valley** for tool changes. **Next tool change** jumps to tool changes and refills in Inspect. **Draw and reveal** includes close shots of each exchange in the film. Both heads use the same ten sockets. The wheel uses the offset chute for pours. The latch sound follows the **Robot joints** volume.

On **Bare glass**, select a **Nozzle** or adjust the width. Up to 12 px uses the micro nozzle, 14–44 px uses the fine nozzle and larger widths use the wide diffuser. **Whip**, **Beads** and **Frond** keep the fine nozzle throughout. **Cast** keeps the diffuser. **Clumps** uses the clump chute. **Lift** uses suction. **Clear** takes the stylus, ball or rake. **Sweep** uses the blade and **Blend** uses the brush.

Enable **Opening pour** under **Stage → Machine** to reveal **Feed rate**. A faster sweep empties the same hopper sooner. **Show the pour** jumps to the moving outlet. Adjust **Vibration** in **Inspect** to change the small spring movements under pressure. The head, feed rate and vibration are saved on this device and used for MP4 export.

**Inspect** pauses on the current pour or a drawing contact. Switch the elbow between **Right** and **Left** to uncover a detail and set **Lift height** for travel between strokes. The readouts show shoulder angle, elbow angle and tip height. **Lift tip** unloads the tip without moving any sand. The close inspection view and this manual lift stay out of the MP4. The selected elbow and travel height carry through to export.

Turn off **Show in film** to film just the sand. The machine steps aside while you draw. **Flat plate** is an overhead view without the machine. If WebGL 2 is unavailable, Lightbox can still draw the pivot arm in a simplified overhead view.

Click an example film or press **Space** to play or pause. **←** and **→** step a frame, or a second with Shift. **Home** and **End** seek, **I** inspects, **G** shows the guides, **S** saves a still, **E** exports, **F** isolates the film and **Esc** goes back. Use **Cmd/Ctrl + Z** to undo and add Shift to redo. **Loop** repeats the preview. Export always renders one pass.

### Edit a camera story

New films open in **Camera → Story cut**. On the pivot arm it stays close to the work. Each pass of a tool is covered by close-ups of 4 to 6 seconds that open as the tool lands and cut as it lifts. The camera glides after the work at no more than 7 cm a second rather than chasing each stroke. A fine nozzle stays in the frame, while a broad sweep passes through it. When one close-up cuts straight to the next, the camera moves to a new side. After a dry traverse, a pause or about 13 seconds of close-ups, the film holds the whole drawing for about 3 seconds. A pass also opens on the drawing if the viewer has not seen it for about 9 seconds. A bed laid right across the tray gets one close-up of its first sweep, then plays on the whole drawing. When a nozzle opens only in short bursts between long dry swings, each burst gets a brief close-up of its own.

For normal-speed pivot films we combined **A · Sand leads** and **B · Mica leads** from `prototypes/tempo`. A’s pacing gives new marks and newly cleared glass more screen time. Travel, tool changes and the hand on the sand keep their real pace. Only a bed laid right across the tray plays at 2×, on the whole drawing, after one close-up of the first sweep. B’s gaze, blinks, ear movements and final nod give Mica a more visible personality. A’s reactions were too subtle, and B’s longer pauses slowed the work. The arm and grains follow the original simulation throughout.

We combined **A · Silhouette** and **B · Key detail** from `prototypes/reveal`. The automatic pivot camera compares the changing glass with each scene’s settled drawing. It measures new marks, edges and local contrast. When the outline holds, the camera widens over 1.05 seconds and gives the viewer at least 0.9 seconds to read it. If at least 1.2 seconds of the final detail insert fit, the camera returns to the nozzle. A alone stayed wide through that work, while B alone hid the whole shape until late. Registered regions identify the subject and key detail where available. Otherwise the last tenth of changed patches estimates the detail. Weak evidence leaves the original cut in place. Explicit camera moves and edited shots take priority.

**B · Camera** from `prototypes/sound` places the tool, arm and visor in the stereo field of the pivot Story camera. Distance changes their levels and Mica’s chirps briefly lower the other sounds. **A · Contact** emphasised load at the tool and gave less sense of the camera moving. Preview and normal-speed MP4 use the same camera mix and channel controls.

We kept the current lighting. Both **A · Whole pane** and **B · Local light** from `prototypes/lighting` lost some of the warmth of the glowing glass. The existing light and glow controls still work as before.

Try **Crescent** to see the cut. **Mica** opens the film, looks over at a tool change when there’s time and smiles before the finished drawing fills the frame. **Tool** shows the lock. **Detail** looks across falling sand and down onto cleared glass. The camera compares angles for the whole shot, accounting for the wheel outlet, the grains’ flight time, the tray rim and the direction of travel.

Photo focus maps lengthen the close-ups on the subject. The same cut covers time-lapses up to 5×. A faster one stays on the drawing as it emerges. The automatic pacing plays detail, travel and tool changes in real time and hurries only the beds of sand laid across the whole tray. Existing timeline edits take priority. For a photo with a known subject, choose **Push in** on the Reveal shot to finish closer on that subject.

#### Edit the cut

The tracks below the film show its scenes, camera shots, Mica and the sand on one clock. T shows or hides them.

- Scroll to move, pinch or hold ⌘ to zoom. **Scene** fits one scene and **Film** fits everything.
- **Cut** (C) splits the shot at the playhead. **Merge** (Delete) joins it to the shot before. **Cut out** (X) leaves it out of the film without changing the sand. Click the mark it leaves to put it back.
- Drag the edge of a shot to move the cut. It settles on the playhead and where the tool lifts. Hold Option to place it freely. Drag the pause at the end of a scene to change its length.
- Hold Shift or ⌘ to choose several shots and change them together.
- **Camera** lists every change with its own undo. The picture tiles there show the same moment from each angle.

A film drawn from a storyboard can also be cut on its board. Choose **Cut** beside its title for one row of shots per scene. Filter by Mica, close-ups or tool shots, thin them out, change a pause or leave out a whole scene. Both places edit the same cut. It is saved with the composition until the film is drawn again. Change the order of scenes on the **Board**, because that needs a new drawing.

#### Shot settings

- **Start** places the cut in seconds. The first shot anchors the start of the film.
- Choose a shot, zoom, orbit offset, aperture and motion. A push or arc plays out over its own shot, with less travel in shots under five seconds. **Auto** under **Transition** follows the automatic camera. Choose **Artwork** with **Cut** for a fixed view of the drawing. **Cut** switches angles immediately. **Glide** moves the camera from the previous shot over the selected interval.
- **Speed, sound, light** sets playback speed, relative volume, table colour and brightness for that shot. Choose **Auto** to follow the changing sand or **1×** to keep a shot at natural speed. Speed changes also change sound pitch. The scrubber, clock and export use the edited timing. **Start** still locates the cut in the original drawing.
- **Mica** directs the visor for one shot. Choose a curious tilt, concentration, surprise, a smile and bounce, sleepy eyes, a double blink or a nod. **Automatic** restores Mica's usual timing. AI Director can set these too. The automatic chirps follow the opening and final stroke.
- **Mica beats** lets you or the director sequence up to four beats in a shot. Scrub to the moment and click **Add beat**. Each beat has a start percentage within the shot, duration, gaze, ear movement, gesture, expression and optional chirp. A pause holds the drawing and camera for up to two seconds while Mica moves. The pause adds screen time and keeps the sand path intact. A beat ends by the next beat or cut. Turn Mica off to skip its pauses and sounds.
- Try “Halfway through, pause for 0.8 seconds. Have Mica lean in, scan the drawing with one ear up and chirp inquisitively. Then look at the viewer and give a shy wiggle.” The **Robot joints** slider also controls the directed chirps.
- **Reset shot** restores automatic framing at that time. **Reset cut** clears manual edits. **New cut** explores a different automatic edit. The chosen version stays the same through replay, reload and export. Undo and redo include shot edits. Edits are saved with the current drawing in this browser.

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
| Flat plate | The original orthographic picture, without the 3D set. A landscape film shows the plate's full width, which trims a few millimetres off the far and near rails. |

Choose a fixed view to show the manual sliders. Each slider moves one camera setting. **Lens** is the focal length on a full-frame sensor whose 36 mm side runs along the long side of the picture, so the same lens sees as much across a vertical film as up a landscape one. **Orbit** walks around the table and **Tilt** raises the camera until it looks straight down at 90°. **Distance** and **Lens** set how close the camera stands and how much it sees. **Move right**, **Move back** and **Aim height** move the point the camera looks at, in centimetres from the centre of the glass. **Roll** tips the horizon. **Aperture** sets the depth of field. The lens focuses on the point the camera looks at, so the near and far ends of the table soften at f/2.8 and everything is sharp at f/16. Moving any slider turns the view into **Custom**, which is saved on this device with the other film settings.

Hold Option and drag the picture to orbit. Add Shift to slide the camera along the table. Hold Option and scroll to move in or out. On a custom drawing, the pointer meets the sand through the active camera.

Every view through the 3D set has a fine film grain. **Movement** can add handheld motion, a slow push or an arc to the selected view. Choose **Still** for a stationary manual camera. Preview and MP4 follow the same path.

**Open GLB…** in the **Object** menu loads a local model. Use a self-contained, uncompressed binary glTF 2.0 file with embedded textures. Choose something that reads well from above. Lightbox fits the default pose on the upper-right corner of the table and lights it with the rest of the scene. The object appears in exported films and stays available in this tab until you replace it. Reloading restores the last built-in choice.

### The lightbox and its controls

The tray stands on a dark anodised base. A control deck in front of the near rail carries a power switch, a knurled **Colour** knob ringed by a wheel of LEDs and a smaller **Tint** knob with a level meter. The knobs and lights always show the table light you set under **Stage → Table light**.

Set **In the film** to **At reveal** for a colour change at the end of the film. The film opens in warm white. After the arm returns its last tool, it seats its open chuck on the Colour knob and turns it, so the glass sweeps through the hues to your colour, then turns the Tint knob, and parks. Each knob clicks as the chuck locks and releases. The visit adds about nine seconds, whatever colour you choose. With the machine hidden or the rail bridge selected, the knobs turn on their own at the same moments. The Stage tab names the knob the arm is holding. **At start** runs the same visit from the park before the arm picks up its first tool, so the whole drawing is made under your colour. **Always** keeps one colour for the whole film.

**Stage → Local light** is off by default, so the table lights evenly as it always has. **Under glass** dims and brightens soft zones of the panel beneath the diffuser, like local dimming on a television. **Lamp** is a warm light from the visor that lights the sand being drawn without shining through it. **Both** uses the two together. With local light on, a third knob, **GLOW**, appears on the deck. The table opens dim. Mica turns GLOW as drawing starts, after any colour visit, and a pool about a fifth of the tray across trails just behind the tool. The detail a photo keeps for its reveal sits at most a tenth darker until it lands. After the last tool, Mica turns GLOW again: over about two seconds light swells behind the subject while the rest of the table falls back. In the last two and a half seconds everything eases back to the opening level, so a Short loops cleanly. Every change is a soft pool or the level of the whole panel, eased over one to three seconds, and the panel stays within about 40% of its normal brightness. Brightened light rolls off before white. **Strength** sets how far it goes. The default 40% keeps changes within about a fifth. **Size** sets the width of the pools. AI Director can set all three. The light guides the eye and times the payoff, but it adds no detail.

### The rooms

Each setting places the table in a photographed room. A CC0 light probe from Poly Haven lights and reflects in every surface, its photograph stands behind the table, softened by the lens, and the desk uses scanned wood with colour, normal and roughness maps. In **Morning sun** a low sun throws the window sash and leaves across the desk, the tray and the machine as real shadows. **Rainy window** lights the table from behind with cool, soft light. **Lamplight** pools one warm lamp on the table and leaves the room dark. Each room also lights the top of the sand, sets the brightness of the pane against the room and applies its own colour grade and bloom. The files are in [public/lightbox/scenes](public/lightbox/scenes), about 13 MB in total, and the sources are listed in the [credits](public/lightbox/credits.md#scenes). If they fail to load, the set falls back to its painted room.

The 3D set and local GLB objects need WebGL 2. Without it, Lightbox uses an overhead Canvas view. The built-in objects use simplified Canvas lighting and the pour, drawing controls, replay and export remain available.

### How the lightbox works

**3D · 1.48M grains** in the header means hardware WebGPU is running the Kare-derived solver. The shallow glass tray holds 1,482,835 grains. Each has a radius, three-dimensional position and momentum. A rounded contact patch follows each stroke. A broad contact loads one edge as it rolls. Four contact passes resolve overlaps with friction. Gravity and the local slope let a bank settle after the contact moves on. The simulation uses spherical grains and an approximate contact patch.

During pickup a hollow is dug into the bowl and its sides slide back in. The pour follows overlapping arcs and releases a stream that splits, falls and bounces. On the glass, the opening simulates a shallow layer in groups of up to 24 grains. They exchange momentum on a grid 60 times a second. Each impact can move earlier grains, and steep banks spread until friction stops them. The sound follows the pickup, release, impacts and remaining motion of the sand.

Lightbox caches the paths of these groups at 30 Hz and interpolates between them for playback, seeking and 60 fps export. The settled positions seed the individual grains for drawing, including when you skip or disable the opening. A given drawing and its sound repeat exactly on replay.

The lit sand is drawn in the plane of the glass and carried into the 3D set as the picture on the pane, together with the shadows of the stream. Close views add procedural grain faces at camera resolution, with finer grains for quartz and coarser ones for basalt. This surface detail fades as the camera pulls back. The grains in the air and the sand in the bowl are placed at their real heights, so the camera can look across them.

Light passes through the full column of sand above each point on the glass. The top grains catch highlights and ridges shade the side facing away from the key light. The [walnut tray](public/lightbox/credits.md) is bundled locally. The editor caches changes at settled stroke boundaries for faster seeks. MP4 export runs the same physical steps from the initial pour, independently of the preview cache.

If hardware WebGPU is unavailable, Lightbox opens in **2D**. You can also [open the 2D version](http://127.0.0.1:5180/?physics=2d) to compare. It uses planar grain motion for drawing and approximates banks with local crowding. WebGL 2 accelerates the backlighting when available, with a Canvas fallback. Both modes use the same saved strokes and starting pour. The resulting marks can differ. Export keeps the active simulation.

Sand poured while drawing leaves the nozzle at the speed of the arm. It lands under the moving outlet, then slides and skips along the glass until friction stops it. [throw.ts](src/tools/throw.ts) works back from each mark to the throw that ends there, so the finished drawing stays where it was planned.

The replay planner keeps contacts separate from the travel between them. It times each stroke, the lift at its end and the reach to the next mark. The pivot arm solves for its two joint angles directly from the tip position. The visible rake teeth and the three simultaneous sand contacts share one spacing and heading. Falling grains keep the travel of the spout they left, so they land under it. The pane lights the underside of the machine, more brightly as the sand is cleared.

## Code

[docs/architecture.md](docs/architecture.md) describes the folders of `src`, which may import from which, and where new things go.

The editor and MP4 export each create their own replay of the drawing. [src/export](src/export/index.ts) defines the frame renderer it drives. Keep that interface in sync before changing both sides.

The 3D set is one scene for the table, pane, machine and stream. Its world units are the flat plate’s pixels, with Z above the glass. Camera views are in degrees and centimetres. [film.ts](src/tools/film.ts) and [sand.ts](src/sand/sand.ts) set the size of the glass, its place on the 9:16 plate, the bowl and where the drawing tool waits off the tray. Everything else is placed from these.

Lightbox uses [Kare’s position-based grain contacts and friction](src/engine/contacts.ts). There is no dependency on a Kare checkout.

Run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. The separate `npm run test:studio` exercises grain conservation, seeking, fallback, device loss, persistence, sound preview and decoded MP4 frames and audio in Chrome. Four run at once on ports 5193 to 5196, each with its own storyboard library and fake service keys. `SAND_STUDIO_TEST_WORKERS` and `SAND_STUDIO_TEST_PORT` change that. While working, run only what you changed, such as `npm run test:studio -- -g "storyboard"`. It needs WebGPU and H.264 support. The audio export checks also need an AAC encoder.

The former Expo prototype and its local edits are preserved on the local branch `archive/pre-studio`. The Lightbox refinements are integrated on local `main`, based on the unpublished studio history. Use the local integration branch for follow-up worktrees until it is published.

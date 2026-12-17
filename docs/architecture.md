# Architecture

`src` has one folder per domain. The folders are ordered, and **a folder imports only from itself and from folders above it in this table**. ESLint enforces the order, so `npm run lint` fails when it is broken. The list is at the top of [eslint.config.js](../eslint.config.js).

| Folder | What it holds |
| --- | --- |
| [engine](../src/engine) | The WebGPU grain solver: contacts, friction, the tray and its checkpoints. Imports nothing from the other folders. |
| [audio](../src/audio) | Seeded grain sounds, loudness and the preview player. Imports nothing from the other folders. |
| [sand](../src/sand) | Sand on the glass: strokes, materials, the planar solver, and light through the bed. `sand.ts` sets the size and place of the glass. |
| [tools](../src/tools) | What touches the sand: gestures, quill, dispenser, throws, the bowl and the opening. `film.ts` is the layout of the table. |
| [robot](../src/robot) | How the machine moves: the joints of the pivot arm, the rail bridge, Mica's glances and acting. No geometry. |
| [drawing](../src/drawing) | Recipes for patterns, the example drawings and their thumbnails. |
| [photo](../src/photo) | A photo read as tone, contours and subject, and planned as hand work. Runs in a worker. |
| [story](../src/story) | The film as beats and shots on one clock. The sand of a long film is measured in a worker when it is reopened. `cut.ts` has every edit of the cut as a pure function. |
| [camera](../src/camera) | Views, automatic cameras, and the formats and qualities of a film. |
| [soundtrack](../src/soundtrack) | The sounds of one film, from its contacts and its camera. Runs in a worker. |
| [stage](../src/stage) | The table in three.js: light, rooms, machine, props, and the flat fallback. |
| [replay](../src/replay) | Plays a drawing: strokes, machine, camera and light at any moment. |
| [export](../src/export) | A film as an MP4, and the renders kept in the browser. |
| [ui](../src/ui) | Icons, small diagrams, menus shown as buttons or swatches, and the menus that pick an AI model. Imports nothing from the other folders. |
| [ai](../src/ai) | Contracts with the language models, shared with `server`, and the calls to them. |
| [review](../src/review) | The review timeline of a finished film. |
| [cut](../src/cut) | Editing the cut of a drawn film: the one way to change it, and the pictures of its shots. The timeline and the storyboard share it. |
| [storyboard](../src/storyboard) | The page where a film is planned as pictures before it is drawn, and cut scene by scene afterwards. |
| [app](../src/app) | The editor. Nothing imports from it. |

`server` holds the local routes that Vite serves: `/api/studio` runs the AI tools, `/api/sources` finds photos and `/api/compositions` keeps storyboards in `~/.sand-studio/compositions`. The cut of a drawn film is `cut.json` beside it, and drawing the film again removes it. It may use contracts from `src`, never the page.

There is one exception to the order. `sand/grains.ts` imports the types of a contact, a tool and a landing from `tools`.

## The editor

[main.ts](../src/app/main.ts) reads as a summary of the app: it mounts the page, starts the player, builds each feature and shows the first picture.

Each folder in `app` is one part of the screen or one job. A feature keeps its markup, styles and behaviour together, so the Photo tab is `photo/markup.ts`, `photo/library.css` and the modules beside them.

| Folder | What it holds |
| --- | --- |
| `shell` | The bar, tabs, folds, dialogs, shortcuts and messages. `tokens.css` has the colours, `controls.css` the shared controls. |
| `preview` | The film on its stage, and playback. |
| `timeline` | The transport and the tracks below the film, and the film as lent to the storyboard. |
| `draw`, `photo`, `stage`, `camera`, `sound` | One Inspector tab each. |
| `director` | The AI Director: what it sees, what it may change and its reviews. |
| `export` | The export dialog, stills and saved renders. |
| `document` | The open drawing: saving, undo and its title. |
| `settings` | The film settings as controls, as saved values and as input to the player. |

[editor.ts](../src/app/editor.ts) is the contract between features. It has no behaviour.

- A feature is a function that takes the parts of the editor it uses, `feature(editor: Pick<Editor, 'drawing' | 'playback'>)`, and returns its own part.
- Two records are shared: `drawing` and `choices`. All other state belongs to one feature, which exposes it through a getter or a method.
- Reach another feature as `editor.playback` when the user acts, not while building. The order in `main.ts` then hardly matters.
- `editor.refresh()` shows the current state on every control. Features that need it are listed in `main.ts`.

The storyboard follows the same pattern with [boardEditor.ts](../src/storyboard/boardEditor.ts) as its contract.

[styles.css](../src/app/styles.css) lists the stylesheets of the editor. Their order is the cascade: shared files first, then one per feature. The storyboard and the review import their own.

## Where new things go

| To add | Change |
| --- | --- |
| A control in a tab | The `markup.ts` and the stylesheet of that tab, and the feature that owns the state. |
| A film setting | `settings/settings.ts` to read and restore it, and `FilmSettings` in `replay/replay.ts` if the player needs it. For the director to change it, also `ai/controls.ts` and `settings/apply.ts`. |
| A new feature of the editor | A folder in `app`, its interface in `editor.ts` and one line in `main.ts`. |
| An example drawing | `drawing/examples`, then its card in `app/draw/examples.ts`. |
| A prop or a room | `stage`. |
| A camera | `camera`. |
| An edit of the cut | `story/cut.ts` for what it does, `cut/desk.ts` to make it undoable, then a control in `app/timeline`, `storyboard/sceneSheet.ts` or both. |
| A prompt or an answer from a model | `ai` for the contract, `server` for the call. |

Put code in the first folder that has everything it needs. If two folders need the same thing, it belongs in the earlier one. There are no `utils` or index files: name a module for what it does and import it directly.

Saved drawings and settings live in the browser's `localStorage` and IndexedDB, and storyboards on disk. Keep their keys and formats readable when you move code.

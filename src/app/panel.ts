import { lengthOptions, storyboardPage } from '../storyboard/storyboardPanel.ts'
import { modelFields } from '../ai/models.ts'
import { foldSections } from './folds.ts'
import { defaultHue, defaultTint } from '../sand/backlight.ts'
import { heads } from '../tools/dispenser.ts'
import { channels, defaultMix, type Channel } from '../soundtrack/foley.ts'
import {
  createIcons,
  AudioLines,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clapperboard,
  Copy,
  Download,
  Image,
  ImageUp,
  Keyboard,
  LampDesk,
  LayoutGrid,
  Maximize,
  Minimize,
  Minus,
  Moon,
  Pause,
  PencilLine,
  PenTool,
  Play,
  Plus,
  Redo2,
  Repeat2,
  RotateCcw,
  Rows3,
  Scan,
  ScanSearch,
  Search,
  SkipBack,
  Sparkles,
  StickyNote,
  Sun,
  Undo2,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide'
import { sandLevel } from '../audio/track.ts'

import { chirps, fins, gazes, gestures } from '../robot/acting.ts'
import { reactions } from '../robot/scout.ts'
import { angles, moves } from '../story/story.ts'
import { axes, limits, viewNames, type View } from '../camera/camera.ts'
import { materials } from '../sand/material.ts'
import { settings, trays } from '../tools/film.ts'
import { cinematicViews } from '../camera/cinematic.ts'
import { trackingViews } from '../camera/framing.ts'
import { defaults } from '../robot/pivot.ts'
import { artifacts } from '../stage/stage.ts'
import { formats, orientations, qualities, timelapse } from '../camera/delivery.ts'
import { cues } from '../tools/dial.ts'
import { defaultGlow, sources } from '../replay/glow.ts'

const labels: Record<Channel, string> = { sand: 'Sand pour', joints: 'Robot joints', drawing: 'Drawing' }

// Each camera control with its name and unit.
export const boom: Record<keyof View, [string, string]> = {
  orbit: ['Orbit', '°'],
  tilt: ['Height angle', '°'],
  distance: ['Distance', ' cm'],
  lens: ['Lens', ' mm'],
  x: ['Slide right', ' cm'],
  y: ['Slide away', ' cm'],
  z: ['Aim above glass', ' cm'],
  roll: ['Roll', '°'],
  stop: ['Aperture', ''],
}

// The Inspector's tabs, in the order a film is usually made: a drawing by
// hand or from a photo, the stage it is drawn on, how it is filmed and how it
// sounds. The app bar opens the storyboard, where films of several pictures
// are made with AI, as a page.
export const tabs = {
  draw: ['Draw', 'pencil-line'],
  photo: ['Photo', 'image'],
  stage: ['Stage', 'lamp-desk'],
  camera: ['Camera', 'video'],
  sound: ['Sound', 'audio-lines'],
} as const
export type Tab = keyof typeof tabs

// Shortcuts listed in the help sheet, grouped as they are used.
const shortcuts: [string, string[]][] = [
  ['Play or pause', ['Space']],
  ['Step a frame / a second', ['←', '→', '⇧']],
  ['Start / end', ['Home', 'End']],
  ['Preview sound', ['M']],
  ['Inspect the arm', ['I']],
  ['Safe-zone guides', ['G']],
  ['Vertical or landscape', ['O']],
  ['Save a still', ['S']],
  ['Export', ['E']],
  ['Storyboard', ['B']],
  ['Inspector tabs', ['1', '–', '5']],
  ['Film only', ['F']],
  ['Wide settings', ['W']],
  ['Undo / redo', ['⌘', 'Z', '⇧']],
  ['Orbit the camera', ['⌥', 'drag']],
  ['Back / close', ['Esc']],
]

export function mountPanel() {
  document.title = 'Lightbox · Sand Studio'
  document.body.className = 'art'
  const options = (choices: Record<string, string>) =>
    Object.entries(choices)
      .map(([value, name]) => `<option value="${value}">${name}</option>`)
      .join('')
  const card = (id: string, name: string, note: string) =>
    `<button class="card" id="${id}" aria-pressed="false"><canvas class="thumb" data-thumb="${id}" width="208" height="141"></canvas><span>${name}</span><small>${note}</small></button>`
  document.body.innerHTML = `
<header class="appbar">
  <a class="brand" href="./" title="Sand Studio"><img src="/mark.svg" width="26" height="26" alt=""><span>Sand Studio</span></a>
  <div class="doc">
    <h1 id="drawing-name">Lightbox</h1>
    <span id="saved" title="Your drawing and film settings are kept in this browser"></span>
  </div>
  <div class="spacer"></div>
  <div class="cluster history" role="group" aria-label="History">
    <button id="undo" title="Undo (⌘Z)" aria-label="Undo"><i data-lucide="undo-2"></i></button>
    <button id="redo" title="Redo (⇧⌘Z)" aria-label="Redo"><i data-lucide="redo-2"></i></button>
  </div>
  <div class="cluster" role="group" aria-label="View">
    <button id="help" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts"><i data-lucide="keyboard"></i></button>
    <button id="theme" title="Light theme" aria-label="Light theme" aria-pressed="false">
      <i data-lucide="sun"></i><i data-lucide="moon"></i>
    </button>
  </div>
  <button disabled id="storyboard-open" class="studio-button" title="Plan a film of several pictures with AI (B)"><i data-lucide="clapperboard"></i><span>Storyboard</span></button>
  <button disabled id="export" class="primary" title="Export video or still (E)"><i data-lucide="download"></i><span>Export</span></button>
</header>
<main inert>
  <section class="film" aria-label="Film preview">
    <div class="stagebar">
      <button class="format" id="format-chip" title="Switch the film between vertical and landscape (O)">9:16 · 1080 × 1920</button>
      <span id="solver" class="chip">Settling sand…</span>
      <span id="mode" class="mode" hidden></span>
      <div class="spacer"></div>
      <div class="toolgroup" role="group" aria-label="Preview">
        <button id="film-review" title="Scan the film. When configured, Jev also checks rendered frames with TypeSafe." aria-label="Review film"><i data-lucide="scan-search"></i><span>Review</span></button>
        <button id="guides" aria-pressed="false" title="Safe zones and crops (G)"><i data-lucide="scan"></i><span>Guides</span></button>
        <button id="still" title="Save this frame as PNG (S)"><i data-lucide="camera"></i><span>Still</span></button>
        <button id="focus" aria-pressed="false" title="Film only (F)" aria-label="Film only">
          <i data-lucide="maximize"></i><i data-lucide="minimize"></i>
        </button>
      </div>
    </div>
    <div class="paper">
      <div class="frame">
        <canvas width="1080" height="1920" tabindex="0" aria-label="Draw on the illuminated glass"></canvas>
        <svg id="overlay" viewBox="0 0 1080 1920" preserveAspectRatio="none" aria-hidden="true" hidden>
          <g class="portrait-guides">
            <g class="zone"><rect x="0" y="0" width="1080" height="190"/><text x="540" y="118">Status and tabs</text></g>
            <g class="zone"><rect x="0" y="1520" width="1080" height="400"/><text x="540" y="1735">Caption, sound and handle</text></g>
            <g class="zone"><rect x="924" y="830" width="156" height="690"/><text x="1002" y="1175" transform="rotate(-90 1002 1175)">Like · share</text></g>
            <g class="crop"><rect x="1" y="285" width="1078" height="1350"/><text x="22" y="330">4:5 feed</text></g>
            <g class="crop square"><rect x="1" y="420" width="1078" height="1080"/><text x="22" y="465">1:1</text></g>
            <g class="thirds"><path d="M360 0V1920M720 0V1920M0 640H1080M0 1280H1080"/></g>
          </g>
          <g class="landscape-guides" hidden>
            <g class="zone"><rect x="0" y="0" width="1920" height="120"/><text x="960" y="78">Title and channel while paused</text></g>
            <g class="zone"><rect x="0" y="950" width="1920" height="130"/><text x="960" y="1030">Player controls and captions</text></g>
            <g class="zone"><rect x="1536" y="702" width="384" height="216"/><text x="1728" y="820">End screen</text></g>
            <g class="crop square"><rect x="420" y="1" width="1080" height="1078"/><text x="442" y="46">1:1</text></g>
            <g class="thirds"><path d="M640 0V1080M1280 0V1080M0 360H1920M0 720H1920"/></g>
          </g>
        </svg>
        <div id="drop" hidden><i data-lucide="image-up"></i><strong>Drop to turn this photo into sand</strong><span>Import saves a local copy</span></div>
      </div>
      <div id="ink-bar" hidden>
        <span class="dot"></span><span id="ink-text">Drawing on the glass</span>
        <button id="ink-done" class="primary">Done drawing</button>
      </div>
    </div>
    <div class="film-strip">
      <button id="rewind" title="Return to start (Home)" aria-label="Return to start"><i data-lucide="skip-back"></i></button>
      <button id="replay" class="play" title="Play or pause (Space)" data-state="play">
        <i data-lucide="play"></i><i data-lucide="pause"></i><i data-lucide="rotate-ccw"></i><span>Play</span>
      </button>
      <span id="clock"></span>
      <div class="track">
        <input id="position" aria-label="Film position" type="range" min="0" max="1" step=".000001" value="0">
        <div id="shot-marks" role="group" aria-label="Story timeline"></div>
        <button hidden id="cut" title="Skip the opening pour" aria-label="Jump to drawing"></button>
      </div>
      <div class="toolgroup" role="group" aria-label="Playback">
        <label class="speed" title="Preview speed. Export uses natural time unless you choose a time-lapse.">
          <select id="speed" aria-label="Preview speed"><option value="0.25">¼×</option><option value="0.5">½×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option><option value="8">8×</option></select>
        </label>
        <button id="listen" title="Preview sound (M)" aria-label="Preview sound" aria-pressed="false">
          <i data-lucide="volume-x"></i><i data-lucide="volume-2"></i>
        </button>
        <button id="loop" aria-pressed="false" title="Repeat" aria-label="Repeat"><i data-lucide="repeat-2"></i></button>
      </div>
    </div>
  </section>
  <aside class="kit" aria-label="Lightbox settings">
    <button id="widen" aria-pressed="false" title="Widen settings (W)" aria-label="Widen settings">
      <i data-lucide="chevron-left"></i><i data-lucide="chevron-right"></i>
    </button>
    <div class="tabs" role="tablist" aria-label="Inspector">
      ${Object.entries(tabs)
        .map(
          ([key, [name, icon]], i) =>
            `<button role="tab" id="tab-${key}" data-tab="${key}" aria-controls="panel-${key}" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}"><i data-lucide="${icon}"></i><span>${name}</span></button>`,
        )
        .join('')}
    </div>
    <div class="panels">
    <section class="panel" role="tabpanel" id="panel-draw" aria-labelledby="tab-draw">
      <div class="group">
        <div class="group-head"><h2>Start</h2></div>
        <div class="cards examples" role="group" aria-label="Example drawings">
          ${card('bloom', 'Bloom', 'Stylus · one line')}
          ${card('river', 'Moon River', 'Stylus')}
          ${card('paris', 'Paris', 'Stylus')}
          ${card('valley', 'Valley', 'Layered pours')}
          ${card('crescent', 'Crescent', 'Whip pour')}
          ${card('breaker', 'The Breaker', 'Wave and spray')}
          ${card('lotus', 'Still Water', 'Leaves and ripples')}
          ${card('night-watch', 'Night Watch', 'Owl to cat')}
          ${card('performance', 'The Last Light', 'Three scenes')}
          <button class="card" id="previous" hidden><canvas class="thumb" data-thumb="previous" width="208" height="141"></canvas><span>Earlier drawing</span><small>Replay with grains</small></button>
        </div>
        <div class="blank" role="group" aria-label="Blank tray">
          <button id="new" class="option"><span class="swatch sand"></span><span><strong>Fresh sand</strong><small>Clear marks into a full bed</small></span></button>
          <button id="bare" class="option" title="Start with illuminated glass and pour along your path"><span class="swatch glass"></span><span><strong>Bare glass</strong><small>Pour and lift on light</small></span></button>
        </div>
        <button class="wide" id="ink" aria-pressed="false">
          <i data-lucide="pencil-line"></i><i data-lucide="check"></i><span>Draw a path</span>
        </button>
        <p id="hint" class="note" hidden>Drag on the glass. Lift between strokes, then select Done drawing to watch the machine.</p>
        <div id="next-scene" hidden>
          <p id="scene-note" class="note"></p>
          <div class="row">
            <button id="finish-scene" class="wide" hidden>Finish scene</button>
            <button id="next-photo" class="wide">Choose next photo</button>
          </div>
        </div>
      </div>
      <div class="group" id="scenes" hidden>
        <div class="group-head"><h2>Scenes</h2><button id="scenes-board" class="link" title="Open this film’s storyboard">Storyboard</button></div>
        <div id="scene-list" role="group" aria-label="Scenes"></div>
        <p class="note">Select a time to see the reveal, or edit a name or hold.</p>
        <button id="keep-film" class="wide quiet" title="Keep this film and its camera edits as a new composition">Save to my compositions</button>
      </div>
      <div class="group">
        <div class="group-head"><h2>My compositions</h2><button id="shelf-all" class="link" title="Open every composition">Open</button></div>
        <div id="film-shelf" class="cards" hidden></div>
        <p id="shelf-empty" class="note">Films you draw from the storyboard are kept here.</p>
      </div>
      <div class="group">
        <div class="group-head"><h2>Hand tool</h2></div>
        <div class="field" id="gesture-field" hidden><label for="gesture">Gesture</label>
          <select id="gesture"><option value="">Manual</option></select>
        </div>
        <p class="note" id="gesture-hint" hidden></p>
        <div class="field" id="contact-label"><label for="contact">Stroke</label>
          <select id="contact"><option value="pour" disabled>Pour sand</option><option value="lift" disabled>Lift sand</option><option value="finger" selected>Clear</option><option value="palm">Soft sweep</option><option value="blend">Blend</option></select>
        </div>
        <div id="brushes" class="segmented tips" role="group" aria-label="Drawing tip">
          <button data-tool="stylus" title="One continuous groove"><i data-lucide="pen-tool"></i>Stylus</button>
          <button data-tool="ball" title="A broad, round track"><i data-lucide="circle"></i>Ball</button>
          <button data-tool="rake" title="Three parallel grooves"><i data-lucide="rows-3"></i>Rake</button>
        </div>
        <div class="field" id="nozzle-control" hidden><label for="nozzle">Pour tool</label>
          <select id="nozzle"><option value="diffuser">Wide diffuser</option><option value="precision">Fine nozzle</option><option value="micro">Micro nozzle</option></select>
        </div>
        <div class="field" id="pour-material-field" hidden>
          <label for="pour-material">Sand type</label>
          <select id="pour-material"><option value="">Follow Stage</option>${options(materials)}</select>
        </div>
        <label class="check" id="clump-option" hidden><input type="checkbox" id="clump"><span>Clump sand</span></label>
        <div class="field slider"><label for="size">Contact width</label><output id="width"></output>
          <input id="size" type="range" min="4" max="220" step="2" value="14"></div>
        <div class="field slider" id="pressure-control"><label for="pressure" id="force-label">Pressure</label><output id="force"></output>
          <input id="pressure" type="range" min="5" max="100" step="5" value="100"></div>
      </div>
    </section>

    <section class="panel" role="tabpanel" id="panel-photo" aria-labelledby="tab-photo" hidden>
      <section id="guide-controls" class="group" aria-labelledby="guide-title" hidden>
        <div class="group-head"><h2 id="guide-title">Tracing guide</h2><button id="remove" class="link" hidden>Remove</button></div>
        <div class="field slider"><label for="opacity">Opacity</label><output id="opacity-value"></output>
          <input type="range" min="0" max="80" value="35" id="opacity"></div>
        <p class="note">Draw over it on the glass with the Draw tools. Only your strokes appear in the film.</p>
        <button class="wide" id="guide-to-image">Convert with AI instead</button>
      </section>
      <section id="image-tools" class="group" aria-labelledby="image-name" hidden>
        <div class="editor-head">
          <button id="close-image" class="icon" title="Back to photos" aria-label="Back to photos"><i data-lucide="chevron-left"></i></button>
          <h2 class="subject" id="image-name"></h2>
          <button id="trace" class="link" title="Use this photo as a guide and draw over it by hand">Trace</button>
        </div>
        <div class="image-pair">
          <figure><canvas id="source-image"></canvas><figcaption>Photo</figcaption></figure>
          <figure><canvas width="340" height="231" id="sand-image"></canvas><figcaption>Sand</figcaption></figure>
        </div>
        <details id="image-analysis" hidden>
          <summary>What the AI sees</summary>
          <canvas id="image-map" aria-label="Detected subject in amber and contours in white"></canvas>
          <p class="note">Amber is the main subject. White lines are the edges the robot draws first.</p>
        </details>
        <div class="field"><label for="image-mode">Method</label>
          <select id="image-mode">
            <option value="director">AI Director</option>
            <option value="performance">Sand performance</option>
            <option value="ai">Local AI</option>
            <option value="classic">Classic</option>
          </select>
        </div>
        <div id="image-performance" hidden>
          <div class="field"><label for="image-pace">Scene length</label><select id="image-pace">${lengthOptions}</select></div>
          <p class="note">A longer scene allows more detail. The strokes set the actual running time.</p>
        </div>
        <div class="field" id="image-sands"><label for="image-palette">Sand palette</label>
          <select id="image-palette">
            <option value="mono" selected>One sand · Stage</option>
            <option value="auto">AI · Optional accent</option>
            <option value="duo">Duotone · Two sands</option>
            <option value="natural">Natural · Three sands</option>
            <option value="full">Colour match</option>
          </select>
        </div>
        <div id="image-director">
          ${modelFields}
          <textarea id="image-brief" rows="3" maxlength="1200" aria-label="Creative direction (optional)" placeholder="Direction, optional. Save the eyes for last, let Mica look curious…"></textarea>
          <div id="image-saved" hidden>
            <p class="note" id="image-summary"></p>
            <button id="reuse-plan" class="link">Reuse saved plan</button>
            <button id="reuse-mono" class="link" title="Rebuild the saved plan with the sand from Stage" hidden>Rebuild in one sand</button>
          </div>
          <div class="review-options">
            <span class="note">Render key frames for the director to critique.</span>
            <button id="review-cut" class="link" title="Render key frames and ask the director to critique the current cut">Ask director</button>
          </div>
        </div>
        <div class="field slider"><label for="image-crop">Trim border</label><output></output><input id="image-crop" type="range" min="0" max="15" value="0"></div>
        <details id="image-manual" class="adjust">
          <summary>Fine-tune</summary>
          <div class="field slider"><label for="image-detail">Detail</label><output></output><input id="image-detail" type="range" min="0" max="100" value="85"></div>
          <div class="field slider"><label for="image-contrast">Contrast</label><output></output><input id="image-contrast" type="range" min="50" max="160" value="110"></div>
          <div class="field slider"><label for="image-texture">Texture</label><output></output><input id="image-texture" type="range" min="0" max="100" value="60"></div>
          <div class="field slider"><label for="image-relief">Foreground relief</label><output></output><input id="image-relief" type="range" min="0" max="100" value="35"></div>
          <div class="field"><label for="image-passes">Refinements</label>
            <select id="image-passes"><option value="0">Broad only</option><option value="1">1 pass</option><option value="2">2 passes</option><option value="3" selected>3 passes</option></select>
          </div>
          <label class="check switch" title="Draw the setting first and the subject's key detail last"><input id="image-reveal" type="checkbox" checked><span>Save the subject for a reveal</span></label>
        </details>
        <p id="image-report" class="report" role="status"></p>
        <div class="row actions">
          <button id="cancel-image" class="bordered" hidden>Cancel</button>
          <button class="primary" id="convert-image">Create drawing</button>
        </div>
        <button id="append-image" class="wide" hidden>Transform into next scene</button>
        <section id="image-review" aria-labelledby="review-title" hidden>
          <div class="group-head"><h2 id="review-title">Director’s review</h2><span id="review-verdict"></span></div>
          <p id="review-message"></p>
          <ul id="review-notes"></ul>
          <ul id="review-checks" aria-label="Automatic checks"></ul>
          <div id="review-changes"></div>
          <details id="review-rushes">
            <summary>Rushes the director saw</summary>
            <img id="review-sheet" alt="Contact sheet of rendered frames, the reference photo, the finished sand and Mica close-ups">
          </details>
          <div class="row" id="review-actions"><button id="review-apply" class="primary">Apply revision</button><button id="review-dismiss" class="bordered">Keep current cut</button></div>
        </section>
        <p id="image-method" class="note"></p>
      </section>
      <section id="photo-browse" class="group" aria-label="Photos">
        <div id="photo-views" class="segmented views" role="group" aria-label="Photo source">
          <button data-view="library" aria-pressed="true">Library <span id="photo-count"></span></button>
          <button data-view="find" aria-pressed="false">Find free photos</button>
        </div>
        <section id="photo-library" aria-label="Photo library">
          <div id="photo-filters" class="filters" role="group" aria-label="Show photos" hidden>
            <button data-filter="all" aria-pressed="true">All</button>
            <button data-filter="fit" aria-pressed="false">Best for sand</button>
            <button data-filter="drawn" aria-pressed="false">Drawn</button>
          </div>
          <div class="tiles">
            <div class="dropzone" id="photo-drop">
              <i data-lucide="image-up"></i>
              <strong>Add a photo</strong>
              <span>Drop an image here or choose one. Photos stay in this browser.</span>
              <button class="primary" id="choose-image">Choose photo</button>
              <button class="link" id="find-photos" type="button">Or find a free photo</button>
              <input type="file" accept="image/*" id="photo" hidden>
            </div>
            <div id="photo-list"></div>
          </div>
          <p class="note" role="status" id="library-status"></p>
          <div id="library-storage" class="storage" hidden></div>
        </section>
        <section id="source-finder" aria-label="Find free photos" hidden>
          <form id="source-form" class="source-search">
            <i data-lucide="search"></i>
            <input id="source-query" type="search" aria-label="Search free photos or paste an image link" placeholder="Search, or paste an image link" autocomplete="off">
            <button id="source-search" class="primary" type="submit">Search</button>
          </form>
          <div id="source-style" class="segmented" role="group" aria-label="Search for" title="Drawings from Pixabay include clean outlines to pour and bright shapes to carve through shadow">
            <button type="button" data-style="photo" aria-pressed="true">Photos</button>
            <button type="button" data-style="art" aria-pressed="false">Drawings</button>
          </div>
          <div id="source-presets" class="preset-chips" role="group" aria-label="Suggested searches"></div>
          <div class="source-bar">
            <select id="source-bank" aria-label="Image bank">
              <option value="all">Pixabay + Unsplash</option>
              <option value="pixabay">Pixabay</option>
              <option value="unsplash">Unsplash</option>
              <option value="nasa">NASA (space)</option>
            </select>
            <label class="check switch" title="Put the photos that read best as backlit sand first">
              <span>Best for sand first</span><input type="checkbox" id="source-rank" checked>
            </label>
          </div>
          <p class="note fine" id="source-keys" hidden>Photo finder needs a free Pixabay or Unsplash key. Add one to <code>.env.local</code> (see <code>.env.example</code>) and restart the dev server.</p>
          <p class="note" role="status" id="source-status"></p>
          <div id="source-results" class="tiles"></div>
          <button id="source-more" class="wide quiet" type="button" hidden>More results</button>
          <p class="note fine">Pixabay and Unsplash images are free to use, including commercially, without attribution. NASA images are public domain. Check each license before you publish.</p>
        </section>
      </section>
    </section>


    <section class="panel" role="tabpanel" id="panel-stage" aria-labelledby="tab-stage" hidden>
      <div class="group">
        <div class="group-head"><h2>Room</h2></div>
        <div class="field"><label for="setting">Setting</label><select id="setting">${options(settings)}</select></div>
        <div class="field"><label for="artifact">Table object</label>
          <select id="artifact">
            ${options(artifacts)}
            <option value="local" hidden></option>
            <option value="import">Open GLB…</option>
          </select>
        </div>
        <input id="model" type="file" accept=".glb,model/gltf-binary" hidden>
        <p id="model-note" class="note" hidden>This object stays in this tab.</p>
        <div class="field"><label for="tray">Tray</label><select id="tray">${options(trays)}</select></div>
        <div class="field"><label for="material">Sand</label><select id="material">${options(materials)}</select></div>
      </div>
      <div class="group light-control" role="group" aria-labelledby="light-title">
        <div class="group-head"><h2 id="light-title">Table light</h2>
          <button id="reset-light" class="link" aria-label="Reset table light" title="Restore warm white and default brightness">Reset</button>
        </div>
        <div class="light-controls">
          <div class="light-dial">
            <input type="range" id="light-hue" min="0" max="359" value="${defaultHue}" title="Drag around the dial or use arrow keys">
          </div>
          <div>
            <div class="field"><label for="light-hue">Hue</label><output id="hue-value"></output></div>
            <div class="field slider"><label for="light-tint">Tint strength</label><output id="tint-value"></output>
              <input type="range" id="light-tint" min="0" max="100" value="${defaultTint}"></div>
          </div>
        </div>
        <div class="field slider"><label for="light-brightness">Brightness</label><output id="brightness-value"></output>
          <input type="range" id="light-brightness" min="25" max="125" value="100"></div>
        <div class="field"><label for="light-cue">In the film</label><select id="light-cue">${options(cues)}</select></div>
        <p class="note" id="cue-note">The knobs on the lightbox hold this colour for the whole film.</p>
      </div>
      <div class="group" role="group" aria-labelledby="glow-title">
        <div class="group-head"><h2 id="glow-title">Local light</h2></div>
        <div class="field"><label for="glow-source">Light</label><select id="glow-source">${options(sources)}</select></div>
        <div class="field slider"><label for="glow-strength">Strength</label><output></output>
          <input type="range" id="glow-strength" min="0" max="100" value="${Math.round(defaultGlow.strength * 100)}"></div>
        <div class="field slider"><label for="glow-pool">Pool size</label><output></output>
          <input type="range" id="glow-pool" min="10" max="40" value="${Math.round(defaultGlow.pool * 100)}"></div>
        <p class="note" id="glow-note">The table lights evenly, as it always has.</p>
      </div>
      <div class="group">
        <div class="group-head"><h2>Drawing machine</h2></div>
        <div class="field"><label for="mechanism">Machine</label><select id="mechanism"><option value="pivot">Pivot arm</option><option value="bridge">Rail bridge</option></select></div>
        <label class="check switch"><input id="machine" type="checkbox" checked><span>Show the machine on film</span></label>
        <div id="head-controls">
          <label class="check switch"><input id="scout" type="checkbox" checked><span>Mica · Scout visor and chirps</span></label>
          <div class="field"><label for="head">Head</label><select id="head">${options(heads)}</select></div>
        </div>
        <label class="check switch" id="opening"><input id="pour" type="checkbox" checked><span>Pour sand first</span></label>
        <div id="feed-control" hidden>
          <div class="field slider"><label for="feed">Feed rate</label><output id="feed-value"></output>
            <input type="range" id="feed" min="50" max="150" step="5" value="100"></div>
        </div>
      </div>
      <div class="group" id="rack-controls">
        <div class="group-head"><h2 id="machine-title">Pivot arm</h2>
          <button id="inspect" class="bordered" aria-pressed="false" aria-expanded="false" aria-controls="settings" title="Inspect the pivot arm (I)">
            <i data-lucide="scan-search"></i>Inspect<i data-lucide="chevron-down"></i>
          </button>
        </div>
        <div class="row guide" id="exchange-row" hidden><button class="bordered" id="exchange">Next tool change</button><output id="attachment"></output></div>
        <div id="settings" hidden>
          <button class="bordered" id="inspect-pour" hidden>Inspect pour</button>
          <button class="bordered" id="lift" aria-pressed="false">Lift tip</button>
          <div class="field">
            <span id="elbow-label">Elbow</span>
            <div class="segmented" role="group" aria-labelledby="elbow-label">
              <button data-side="right">Right</button>
              <button data-side="left">Left</button>
            </div>
          </div>
          <div class="field slider"><label for="clearance">Lift height</label><output id="zvalue"></output>
            <input id="clearance" type="range" min="4" max="24" step="1" value="${defaults.clearance}"></div>
          <div class="field slider"><label for="vibration">Vibration</label><output id="vibration-value"></output>
            <input type="range" id="vibration" min="0" max="100" step="5" value="40"></div>
          <div id="readings"><span id="read1"></span><span id="read2"></span><span id="read3"></span></div>
          <p id="compression"></p>
        </div>
      </div>
    </section>

    <section class="panel setup" role="tabpanel" id="panel-camera" aria-labelledby="tab-camera" hidden>
      <div class="group">
        <div class="group-head"><h2>Shot</h2></div>
        <div class="field"><label for="camera">View</label>
          <select id="camera" aria-describedby="camera-note">
            <optgroup label="Cinematic">${options(cinematicViews)}</optgroup>
            <optgroup label="Tracking">${options(trackingViews)}</optgroup>
            <optgroup label="Fixed">
              ${options(viewNames)}
              <option value="custom" hidden>Custom</option>
              <option value="flat">Flat plate</option>
            </optgroup>
          </select>
        </div>
        <div class="field" title="Vertical for TikTok, Reels and Shorts. Landscape fills a YouTube or TV screen with the whole tray."><label for="orientation">Frame</label>
          <select id="orientation" aria-describedby="orientation-note">${Object.entries(orientations)
            .map(([key, o]) => `<option value="${key}">${o.name}</option>`)
            .join('')}</select></div>
        <p id="orientation-note" class="visually-hidden">Vertical for TikTok, Reels and Shorts. Landscape fills a YouTube or TV screen with the whole tray.</p>
        <div class="field" title="Along the tray turns a photo so its top runs to the left end and films it from the right end, so a tall subject fills a vertical film."><label for="drawing-axis">Drawing</label>
          <select id="drawing-axis" aria-describedby="axis-note">${options(axes)}</select></div>
        <p id="axis-note" class="visually-hidden">Along the tray turns a photo so its top runs to the left end, and films it from the right end. A tall subject then fills a vertical film.</p>
        <p id="camera-note" class="note" hidden></p>
        <div id="camera-shots" class="chips" role="group" aria-label="Jump to shot" hidden></div>
      </div>
      <section class="group" id="story-editor" hidden>
        <div class="group-head"><h2>Story timeline</h2><output id="story-source"></output></div>
        <div class="row story-actions">
          <button class="primary" id="marker-add">+ Add marker</button>
          <button class="bordered" id="story-reset">Regenerate</button>
        </div>
        <p class="note">Scrub to add a cut. Select a marker below the video to edit it, or drag to retime.</p>
        <div class="row story-nav">
          <button class="bordered" id="marker-prev" aria-label="Previous marker">‹</button>
          <output id="marker-label"></output>
          <button class="bordered" id="marker-next" aria-label="Next marker">›</button>
        </div>
        <div class="field"><label for="marker-start">Source time (s)</label><input id="marker-start" type="number" step="0.01"></div>
        <div class="field"><label for="marker-angle">Shot</label><select id="marker-angle">
          ${angles.map(a => `<option>${a}</option>`).join('')}
        </select></div>
        <div class="field"><label for="marker-move">Motion</label><select id="marker-move"><option value="">Use film setting</option>${options(moves)}</select></div>
        <div class="field"><label for="marker-pip">Mica reaction</label><select id="marker-pip">${options(reactions)}</select></div>
        <details class="pip-performance">
          <summary>Mica performance <output id="beat-count"></output></summary>
          <fieldset id="pip-fields">
            <div class="row story-actions"><button class="bordered" id="beat-add">+ Add beat</button>
              <button class="bordered" id="beat-remove">Remove beat</button></div>
            <div id="beat-controls">
              <div class="field"><label for="marker-beat">Beat</label><select id="marker-beat"></select></div>
              <div class="field"><label for="marker-at">Start in shot (%)</label><input type="number" min="0" max="99" step="any" id="marker-at"></div>
              <div class="field"><label for="marker-seconds">Duration (s)</label><input type="number" min="0.3" max="4" step="any" id="marker-seconds"></div>
              <div class="field"><label for="marker-pause">Pause drawing (s)</label><input type="number" min="0" max="2" step="any" id="marker-pause"></div>
              <div class="field"><label for="marker-reaction">Expression</label><select id="marker-reaction">${options(reactions)}</select></div>
              <div class="field"><label for="marker-gaze">Look</label><select id="marker-gaze">${options(gazes)}</select></div>
              <div class="field"><label for="marker-gesture">Gesture</label><select id="marker-gesture">${options(gestures)}</select></div>
              <div class="field"><label for="marker-ears">Ears</label><select id="marker-ears">${options(fins)}</select></div>
              <div class="field"><label for="marker-chirp">Chirp</label><select id="marker-chirp">${options(chirps)}</select></div>
            </div>
          </fieldset>
          <p class="note">Each beat ends by the next beat or cut. Pauses add time to the film. Enable Scout on the pivot arm to play.</p>
        </details>
        <div class="field"><label for="marker-blend">Transition</label><select id="marker-blend">
          <option value="story">Continuous story</option><option value="0">Cut</option><option value="0.4">Glide · 0.4s</option><option value="0.8">Glide · 0.8s</option><option value="1.5">Glide · 1.5s</option>
        </select></div>
        <div class="field"><label for="marker-stop">Aperture</label><select id="marker-stop">
          <option value="0">Automatic</option><option value="2.8">f/2.8</option><option value="5.6">f/5.6</option><option value="8">f/8</option><option value="16">All sharp</option>
        </select></div>
        <div class="field slider"><label for="marker-zoom">Zoom</label><output></output><input type="range" min="60" max="180" id="marker-zoom"></div>
        <div class="field slider"><label for="marker-orbit">Orbit offset</label><output></output><input type="range" min="-60" max="60" id="marker-orbit"></div>
        <details class="story-effects">
          <summary>Speed, sound and light</summary>
          <div class="field"><label for="marker-speed">Shot speed</label><select id="marker-speed">
            <option value="auto">Adaptive</option>
            <option value="0.5">½×</option><option value="0.75">¾×</option><option value="1">Natural</option><option value="1.5">1.5×</option><option value="2">2×</option>
          </select></div>
          <div class="field slider"><label for="marker-volume">Sound level</label><output></output><input type="range" min="0" max="100" id="marker-volume"></div>
          <div class="field"><label for="marker-hue">Table light</label><select id="marker-hue">
            <option value="">Use film setting</option><option value="35">Amber</option><option value="195">Ice blue</option><option value="285">Violet</option><option value="350">Rose</option>
          </select></div>
          <div class="field slider"><label for="marker-brightness">Brightness</label><output></output><input type="range" min="40" max="110" id="marker-brightness"></div>
        </details>
        <div class="row story-actions">
          <button class="bordered" id="marker-reset">Reset shot</button>
          <button class="bordered" id="marker-delete">Delete marker</button>
        </div>
      </section>
      <div id="boom" class="group">
        <div class="group-head"><h2>Movement</h2></div>
        <div class="field"><label for="move">Motion</label><select id="move">${options(moves)}</select></div>
        <div id="manual-camera">
          <h3 class="subhead">Manual position</h3>
        ${Object.entries(boom)
          .map(
            ([key, [name]]) => `<div class="field slider"><label for="view-${key}">${name}</label><output id="view-${key}-value"></output>
        <input id="view-${key}" type="range" min="${limits[key as keyof View][0]}" max="${limits[key as keyof View][1]}" step="${key === 'lens' ? 1 : key === 'stop' ? 0.1 : 0.5}"></div>`,
          )
          .join('')}
          <p class="note">Hold <kbd>⌥</kbd> and drag the picture to orbit. Add <kbd>⇧</kbd> to slide, or scroll to move in.</p>
        </div>
      </div>
    </section>


    <section class="panel setup" role="tabpanel" id="panel-sound" aria-labelledby="tab-sound" hidden>
      <div class="group">
        <div class="group-head"><h2>Mix</h2></div>
        <p class="note">Press <kbd>M</kbd> or the speaker to listen while it plays. The same mix goes into the MP4.</p>
        <div class="field slider"><label for="volume">Master</label><output id="level"></output>
          <input type="range" min="0" max="100" value="${sandLevel * 100}" id="volume" title="Preview and MP4 volume"></div>
        ${channels
          .map(
            (key) => `<div class="field slider"><label for="${key}-volume">${labels[key]}</label><output id="${key}-level"></output>
          <input type="range" min="0" max="100" value="${Math.round(defaultMix[key] * 100)}" id="${key}-volume"></div>`,
          )
          .join('')}
      </div>
      <details id="recordings" class="group">
        <summary>Local recordings</summary>
        <p class="note">Use a short, steady sound for each action. Files stay in this tab and are mixed into MP4 exports.</p>
        ${channels
          .map(
            (key) => `<div class="recording"><label for="${key}-clip">${labels[key]}</label>
          <input type="file" id="${key}-clip" accept="audio/*">
          <button id="${key}-reset" class="link" hidden>Restore synthesized sound</button></div>`,
          )
          .join('')}
      </details>
    </section>
    </div>
  </aside>
</main>
<dialog id="review-timeline" aria-labelledby="timeline-title">
  <div class="dialog-head">
    <h2 id="timeline-title">Film review</h2>
    <span id="timeline-status" role="status"></span>
    <div class="spacer"></div>
    <button id="timeline-close" aria-label="Close film review" autofocus><i data-lucide="x"></i></button>
  </div>
  <div id="timeline-workspace" hidden>
    <div id="timeline-screen">
      <div id="timeline-stage"><canvas id="timeline-movie" aria-label="Review playback"></canvas></div>
      <div id="timeline-controls">
        <button id="timeline-play" class="primary">Play</button>
        <button id="timeline-prev" aria-label="Previous frame"><i data-lucide="chevron-left"></i></button>
        <button id="timeline-next" aria-label="Next frame"><i data-lucide="chevron-right"></i></button>
        <output id="timeline-clock"></output>
        <span id="timeline-shot"></span>
      </div>
      <div id="timeline-strip">
        <div id="timeline-thumbs"></div><div id="timeline-pins"></div>
        <input id="timeline-seek" type="range" min="0" step="0.001" aria-label="Review time">
        <span id="timeline-cursor"></span>
      </div>
    </div>
    <div id="timeline-sidebar">
      <div id="timeline-tabs" class="segmented" role="group" aria-label="Review mode">
        <button id="timeline-local-tab" aria-pressed="true">Local</button>
        <button id="timeline-scene-tab" aria-pressed="false">Scene check</button>
        <button id="timeline-blind-tab" aria-pressed="false">Blind read</button>
      </div>
      <div id="timeline-auto" hidden>
        <span id="timeline-auto-status" role="status"></span>
        <button class="link" id="timeline-auto-stop">Stop Jev</button>
      </div>
      <div id="timeline-local">
        <h2 id="timeline-summary"></h2>
        <div id="timeline-moments"></div>
        <div id="timeline-detail" hidden>
          <p id="timeline-reason"></p>
          <div id="timeline-evidence"></div>
          <button id="timeline-area" aria-pressed="false" hidden>Show measured area</button>
          <button id="timeline-loop" class="bordered" aria-pressed="false">Loop passage</button>
          <button id="timeline-keep" class="bordered">Keep as is</button>
        </div>
      </div>
      <div id="timeline-vision" hidden></div>
      <button id="timeline-jump" class="wide bordered">Open frame in editor</button>
    </div>
  </div>
</dialog>
<dialog id="export-dialog" aria-labelledby="export-title">
  <form method="dialog" id="export-form">
    <div class="dialog-head">
      <h2 id="export-title">Export</h2>
      <div class="segmented" role="tablist" aria-label="Export type">
        <button type="button" role="tab" id="kind-video" aria-selected="true"><i data-lucide="video"></i>Video</button>
        <button type="button" role="tab" id="kind-still" aria-selected="false"><i data-lucide="image"></i>Still</button>
      </div>
      <div class="spacer"></div>
      <button type="button" id="export-close" aria-label="Close" title="Close (Esc)"><i data-lucide="x"></i></button>
    </div>
    <fieldset class="formats">
      <legend>Format</legend>
      ${Object.entries(formats)
        .map(
          ([key, f], i) => `<label class="format-option"><input type="radio" name="format" value="${key}"${i ? '' : ' checked'}>
        <span class="ratio-shape" style="--w:${f.width};--h:${f.height}"></span>
        <span><strong>${f.name}</strong><small>${f.width} × ${f.height}</small><em>${f.platforms}</em></span></label>`,
        )
        .join('')}
    </fieldset>
    <section id="export-video">
      <div class="field"><label for="quality">Quality</label>
        <select id="quality">${Object.entries(qualities)
          .map(([key, q]) => `<option value="${key}">${q.name}</option>`)
          .join('')}</select></div>
      <div class="field"><label for="export-speed">Speed</label>
        <select id="export-speed">${Object.entries(timelapse)
          .map(([key, name]) => `<option value="${key}">${name}</option>`)
          .join('')}</select></div>
      <label class="check switch" id="sound-option"><input id="sound" type="checkbox" checked><span>Include sound</span></label>
      <label class="check switch" id="loudness-option" title="Measures the mix and brings it to -16 LUFS, holding peaks under -1 dBFS. Off, the export follows the Master volume."><input id="loudness" type="checkbox" checked><span>Even out loudness · −16 LUFS</span></label>
      <p id="runtime" class="visually-hidden"></p>
      <p id="export-summary" class="summary"></p>
    </section>
    <section id="export-still" hidden>
      <div class="field"><span id="frame-label">Frame</span>
        <div class="segmented" role="radiogroup" aria-labelledby="frame-label">
          <button type="button" role="radio" id="still-now" aria-checked="true">This frame</button>
          <button type="button" role="radio" id="still-end" aria-checked="false">Finished</button>
        </div>
      </div>
      <div class="field"><label for="still-type">File</label>
        <select id="still-type"><option value="png">PNG · lossless</option><option value="jpeg">JPEG · smaller</option></select></div>
      <p id="still-summary" class="summary"></p>
    </section>
    <div id="export-progress" hidden>
      <progress max="1" value="0"></progress>
      <p><span id="export-step">Preparing…</span><span id="export-eta"></span></p>
    </div>
    <p id="export-error" role="alert"></p>
    <section id="renders" aria-labelledby="renders-title" hidden>
      <div class="renders-head"><h3 id="renders-title">Saved renders</h3><span id="renders-usage"></span>
        <div class="spacer"></div><button type="button" class="link" id="renders-clear">Delete all</button></div>
      <ul id="renders-list"></ul>
      <p class="note">Each MP4 stays in this browser after it downloads, so you can download it again. Delete the ones you no longer need to free space.</p>
    </section>
    <div class="dialog-foot">
      <span id="export-file" class="file"></span>
      <div class="spacer"></div>
      <button type="button" class="bordered" id="copy-still" hidden><i data-lucide="copy"></i>Copy</button>
      <button type="button" class="bordered" id="export-cancel">Cancel</button>
      <button type="button" class="primary" id="render"><i data-lucide="download"></i><span id="render-label">Export MP4</span></button>
    </div>
  </form>
</dialog>
<dialog id="keys" aria-labelledby="keys-title">
  <div class="dialog-head"><h2 id="keys-title">Keyboard shortcuts</h2><div class="spacer"></div>
    <button type="button" data-close aria-label="Close"><i data-lucide="x"></i></button></div>
  <dl>${shortcuts.map(([name, keys]) => `<dt>${name}</dt><dd>${keys.map((k) => `<kbd>${k}</kbd>`).join('')}</dd>`).join('')}</dl>
</dialog>
${storyboardPage}
<div id="status" role="status" aria-live="polite"></div>`
  createIcons({
    icons: {
      AudioLines,
      Camera,
      Check,
      ChevronDown,
      ChevronLeft,
      ChevronRight,
      Circle,
      Clapperboard,
      Copy,
      Download,
      Image,
      ImageUp,
      Keyboard,
      LampDesk,
      LayoutGrid,
      Maximize,
      Minimize,
      Minus,
      Moon,
      Pause,
      PencilLine,
      PenTool,
      Play,
      Plus,
      Redo2,
      Repeat2,
      RotateCcw,
      Rows3,
      Scan,
      ScanSearch,
      Search,
      SkipBack,
      Sparkles,
      StickyNote,
      Sun,
      Undo2,
      Video,
      Volume2,
      VolumeX,
      X,
    },
  })
  foldSections()
}

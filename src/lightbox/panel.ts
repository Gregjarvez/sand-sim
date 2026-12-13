import {
  createIcons,
  Undo2,
  Redo2,
  Download,
  PenTool,
  Circle,
  Rows3,
  SkipBack,
  Volume2,
  VolumeX,
  Repeat2,
  ScanSearch,
  ChevronDown,
  PencilLine,
  Check,
  Maximize,
  Minimize,
  Sun,
  Moon,
} from 'lucide'
import { sandLevel } from '../audio/track.ts'
import { limits, moves, viewNames, type View } from './camera.ts'
import { materials } from './film.ts'
import { automaticViews } from './framing.ts'
import { defaults } from './pivot.ts'
import { artifacts } from './stage.ts'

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
export function mountPanel() {
  document.title = 'Lightbox · Sand Studio'
  document.body.className = 'art'
  const options = (choices: Record<string, string>) =>
    Object.entries(choices)
      .map(([value, name]) => `<option value="${value}">${name}</option>`)
      .join('')
  document.body.innerHTML = `
<header>
  <a href="./"><img src="/mark.svg" width="28" alt=""> Sand Studio</a>
  <span class="divider"></span><h1>Lightbox</h1>
  <span id="solver">Settling sand…</span><div class="spacer"></div>
  <button id="theme" title="Light theme" aria-label="Light theme" aria-pressed="false">
    <i data-lucide="sun"></i><i data-lucide="moon"></i>
  </button>
  <button disabled id="export" class="primary"><i data-lucide="download"></i>Export MP4</button>
</header>
<main inert>
  <section class="film" aria-label="Film preview">
    <div class="paper"><canvas width="1080" height="1920" tabindex="0" aria-label="Draw on the illuminated glass"></canvas></div>
    <div class="film-strip">
      <button id="rewind" title="Return to start (Home)" aria-label="Return to start"><i data-lucide="skip-back"></i></button>
      <button class="bordered" id="replay" title="Play or pause (Space)">Replay</button>
      <button id="listen" title="Preview sound (M)" aria-label="Preview sound" aria-pressed="false">
        <i data-lucide="volume-x"></i><i data-lucide="volume-2"></i>
      </button>
      <div class="track">
        <input id="position" aria-label="Film position" type="range" min="0" max="1" step=".0001" value="0">
        <button hidden id="cut" title="Jump to drawing" aria-label="Jump to drawing"></button>
      </div>
      <span id="clock"></span>
      <button id="loop" aria-pressed="false" title="Repeat" aria-label="Repeat"><i data-lucide="repeat-2"></i></button>
      <button id="focus" aria-pressed="false" title="Film only (F)" aria-label="Film only">
        <i data-lucide="maximize"></i><i data-lucide="minimize"></i>
      </button>
    </div>
  </section>
  <aside class="kit" aria-label="Lightbox settings">
    <div class="row"><h2>Drawing</h2><div class="spacer"></div>
      <button id="undo" title="Undo" aria-label="Undo"><i data-lucide="undo-2"></i></button>
      <button id="redo" title="Redo" aria-label="Redo"><i data-lucide="redo-2"></i></button>
    </div>
    <div class="row examples" role="group" aria-label="Example drawings">
      <button id="bloom">Bloom</button><button id="river">Moon River</button><button id="paris">Paris</button>
    </div>
    <div class="row paths">
      <button class="bordered" id="ink" aria-pressed="false">
        <i data-lucide="pencil-line"></i><i data-lucide="check"></i><span>Draw a path</span>
      </button>
      <button id="new">Fresh sand</button>
    </div>
    <button class="bordered" id="previous" hidden>Replay previous drawing with grains</button>
    <hr>
    <div class="row">
      <h2 id="machine-title">Pivot arm</h2><div class="spacer"></div>
      <button id="inspect" aria-pressed="false" aria-expanded="false" aria-controls="settings" title="Inspect the pivot arm (I)">
        <i data-lucide="scan-search"></i>Inspect<i data-lucide="chevron-down"></i>
      </button>
    </div>
    <div id="settings" hidden>
      <div class="row">
        <span id="elbow-label">Elbow</span><div class="spacer"></div>
        <div class="row" role="group" aria-labelledby="elbow-label">
          <button data-side="right">Right</button>
          <button data-side="left">Left</button>
        </div>
      </div>
      <label for="clearance">Lift height <output id="zvalue"></output></label>
      <input id="clearance" type="range" min="4" max="24" step="1" value="${defaults.clearance}">
      <div id="readings"><span id="read1"></span><span id="read2"></span><span id="read3"></span></div>
      <button class="bordered" id="lift" aria-pressed="false">Lift tip</button>
    </div>
    <div class="brushes" role="group" aria-label="Drawing tool">
      <button data-tool="stylus" title="One continuous groove"><i data-lucide="pen-tool"></i>Stylus</button>
      <button data-tool="ball" title="A broad, round track"><i data-lucide="circle"></i>Ball</button>
      <button data-tool="rake" title="Three parallel grooves"><i data-lucide="rows-3"></i>Rake</button>
    </div>
    <label for="contact" id="contact-label">Stroke
      <select id="contact"><option value="finger">Clear</option><option value="palm">Soft sweep</option><option value="blend">Blend</option></select>
    </label>
    <label for="size">Contact width <output id="width"></output></label>
    <input id="size" type="range" min="4" max="220" step="2" value="14">
    <div id="pressure-control">
      <label for="pressure">Pressure <output id="force"></output></label>
      <input id="pressure" type="range" min="5" max="100" step="5" value="100">
    </div>
    <p id="hint" hidden>Drag on the glass. Lift between strokes, then select Done drawing to watch the machine.</p>
    <div class="row guide">
      <button class="bordered" id="trace">Trace a photo</button>
      <input type="file" accept="image/*" id="photo" hidden>
      <button id="remove" hidden>Remove</button>
    </div>
    <div id="guide-controls" hidden>
      <label for="opacity">Guide opacity</label>
      <input type="range" min="0" max="80" value="35" id="opacity">
      <p>Visible while drawing only. The photo stays in this tab.</p>
    </div>
    <hr>
    <section class="setup">
      <h2>Camera</h2>
      <label for="camera">View
        <select id="camera">
          ${options(automaticViews)}
          ${options(viewNames)}
          <option value="custom" hidden>Custom</option>
          <option value="flat">Flat plate</option>
        </select>
      </label>
      <div id="boom">
        <label for="move">Movement <select id="move">${options(moves)}</select></label>
        <div id="manual-camera">
        ${Object.entries(boom)
          .map(
            ([key, [name]]) => `<label for="view-${key}">${name} <output id="view-${key}-value"></output></label>
        <input id="view-${key}" type="range" min="${limits[key as keyof View][0]}" max="${limits[key as keyof View][1]}" step="${key === 'lens' ? 1 : key === 'stop' ? 0.1 : 0.5}">`,
          )
          .join('')}
        <p>Hold Option and drag the picture to orbit. Add Shift to slide the camera, or scroll to move in.</p>
        </div>
      </div>
    </section>
    <hr>
    <section class="setup">
      <h2>Scene</h2>
      <label for="material">Material <select id="material">${options(materials)}</select></label>
      <label for="artifact">Table object
        <select id="artifact">
          ${options(artifacts)}
          <option value="local" hidden></option>
          <option value="import">Open GLB…</option>
        </select>
      </label>
      <input id="model" type="file" accept=".glb,model/gltf-binary" hidden>
      <p id="model-note" hidden>This object stays in this tab.</p>
    </section>
    <hr>
    <section class="setup">
      <h2>Film</h2>
      <label for="duration">Duration <select id="duration"><option value="0">Natural</option><option value="10">10 s</option><option value="15">15 s</option><option value="24">24 s</option><option value="30">30 s</option></select></label>
      <label><input id="pour" type="checkbox" checked> Pour sand first</label>
      <label for="mechanism">Machine <select id="mechanism"><option value="pivot">Pivot arm</option><option value="bridge">Rail bridge</option></select></label>
      <label><input id="machine" type="checkbox" checked> Show the drawing machine</label>
      <label><input id="sound" type="checkbox" checked> Include sound in MP4</label>
      <label for="volume">Sound level <output id="level"></output></label>
      <input type="range" min="0" max="100" value="${sandLevel * 100}" id="volume" title="Preview and MP4 volume">
    </section>
    <p id="status" role="status"></p>
  </aside>
</main>`
  createIcons({
    icons: {
      Undo2,
      Redo2,
      Download,
      PenTool,
      Circle,
      Rows3,
      SkipBack,
      Volume2,
      VolumeX,
      Repeat2,
      ScanSearch,
      ChevronDown,
      PencilLine,
      Check,
      Maximize,
      Minimize,
      Sun,
      Moon,
    },
  })
}

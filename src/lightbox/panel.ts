import { defaultHue, defaultTint } from './backlight.ts'
import { heads } from './dispenser.ts'
import { channels, defaultMix, type Channel } from './foley.ts'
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
import { materials, settings, trays } from './film.ts'
import { cinematicViews } from './cinematic.ts'
import { trackingViews } from './framing.ts'
import { defaults } from './pivot.ts'
import { artifacts } from './stage.ts'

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
        <input id="position" aria-label="Film position" type="range" min="0" max="1" step=".000001" value="0">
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
      <button id="bloom">Bloom</button><button id="river">Moon River</button><button id="paris">Paris</button><button id="valley">Valley</button>
    </div>
    <div class="row paths">
      <button class="bordered" id="ink" aria-pressed="false">
        <i data-lucide="pencil-line"></i><i data-lucide="check"></i><span>Draw a path</span>
      </button>
      <button id="new">Fresh sand</button>
      <button id="bare" title="Start with illuminated glass and pour along your path">Bare glass</button>
    </div>
    <button class="bordered" id="previous" hidden>Replay previous drawing with grains</button>
    <hr>
    <div class="row">
      <h2 id="machine-title">Pivot arm</h2><div class="spacer"></div>
      <button id="inspect" aria-pressed="false" aria-expanded="false" aria-controls="settings" title="Inspect the pivot arm (I)">
        <i data-lucide="scan-search"></i>Inspect<i data-lucide="chevron-down"></i>
      </button>
    </div>
    <div id="head-controls">
      <label for="head">Head <select id="head">${options(heads)}</select></label>
      <div id="feed-control" hidden>
        <label for="feed">Feed rate <output id="feed-value"></output></label>
        <input type="range" id="feed" min="50" max="150" step="5" value="100">
      </div>
    </div>
    <div id="rack-controls">
      <button class="bordered" id="crescent" title="Draw a crescent and stars with three tools">Tool demo · Crescent</button>
      <div class="row guide" id="exchange-row" hidden><button class="bordered" id="exchange">Next tool change</button><output id="attachment"></output></div>
      <label for="speed">Preview speed
        <select id="speed"><option value="0.25">¼×</option><option value="0.5">½×</option><option value="1" selected>1× Natural</option><option value="2">2×</option><option value="4">4×</option><option value="8">8×</option></select>
      </label>
    </div>
    <div id="settings" hidden>
      <button class="bordered" id="inspect-pour" hidden>Inspect pour</button>
      <button class="bordered" id="lift" aria-pressed="false">Lift tip</button>
      <div class="row">
        <span id="elbow-label">Elbow</span><div class="spacer"></div>
        <div class="row" role="group" aria-labelledby="elbow-label">
          <button data-side="right">Right</button>
          <button data-side="left">Left</button>
        </div>
      </div>
      <label for="clearance">Lift height <output id="zvalue"></output></label>
      <input id="clearance" type="range" min="4" max="24" step="1" value="${defaults.clearance}">
      <label for="vibration">Vibration <output id="vibration-value"></output></label>
      <input type="range" id="vibration" min="0" max="100" step="5" value="40">
      <div id="readings"><span id="read1"></span><span id="read2"></span><span id="read3"></span></div>
      <p id="compression"></p>
    </div>
    <div id="brushes" class="brushes" role="group" aria-label="Drawing tool">
      <button data-tool="stylus" title="One continuous groove"><i data-lucide="pen-tool"></i>Stylus</button>
      <button data-tool="ball" title="A broad, round track"><i data-lucide="circle"></i>Ball</button>
      <button data-tool="rake" title="Three parallel grooves"><i data-lucide="rows-3"></i>Rake</button>
    </div>
    <label for="contact" id="contact-label">Stroke
      <select id="contact"><option value="pour" disabled>Pour sand</option><option value="lift" disabled>Lift sand</option><option value="finger" selected>Clear</option><option value="palm">Soft sweep</option><option value="blend">Blend</option></select>
    </label>
    <label id="nozzle-control" for="nozzle" hidden>Pour tool
      <select id="nozzle"><option value="diffuser">Wide diffuser</option><option value="precision">Fine nozzle</option><option value="micro">Micro nozzle</option></select>
    </label>
    <label id="clump-option" hidden><input type="checkbox" id="clump">Clump sand</label>
    <label for="size">Contact width <output id="width"></output></label>
    <input id="size" type="range" min="4" max="220" step="2" value="14">
    <div id="pressure-control">
      <label for="pressure"><span id="force-label">Pressure</span> <output id="force"></output></label>
      <input id="pressure" type="range" min="5" max="100" step="5" value="100">
    </div>
    <p id="hint" hidden>Drag on the glass. Lift between strokes, then select Done drawing to watch the machine.</p>
    <hr>
    <h2>Image to sand</h2>
    <p>Load a photo for an AI drawing or trace it by hand.</p>
    <div class="row guide">
      <button class="bordered" id="choose-image">Load image</button>
      <button class="bordered" id="trace">Trace manually</button>
      <input type="file" accept="image/*" id="photo" hidden>
      <button id="remove" hidden>Remove</button>
    </div>
    <section id="image-tools" hidden>
      <label for="image-mode">Interpretation
        <select id="image-mode">
          <option value="ai">AI guided</option>
          <option value="classic">Classic</option>
        </select>
      </label>
      <p id="image-method"></p>
      <div class="image-pair">
        <div>Fitted image<canvas id="source-image"></canvas></div>
        <div>Sand<canvas width="340" height="231" id="sand-image"></canvas></div>
      </div>
      <details id="image-analysis" hidden>
        <summary>AI focus and contours</summary>
        <canvas id="image-map" aria-label="Detected subject in amber and contours in white"></canvas>
        <p>Amber marks the main subject. White lines show edges the robot prioritises.</p>
      </details>
      <p id="image-report" role="status"></p>
      <label for="image-crop">Trim border <output></output></label>
      <input id="image-crop" type="range" min="0" max="15" value="0">
      <label for="image-detail">Detail <output></output></label>
      <input id="image-detail" type="range" min="0" max="100" value="85">
      <label for="image-contrast">Contrast <output></output></label>
      <input id="image-contrast" type="range" min="50" max="160" value="110">
      <label for="image-texture">Texture <output></output></label>
      <input id="image-texture" type="range" min="0" max="100" value="60">
      <label for="image-relief">Foreground relief <output></output></label>
      <input id="image-relief" type="range" min="0" max="100" value="35">
      <label for="image-passes">Refinements
        <select id="image-passes"><option value="0">Broad only</option><option value="1">1 pass</option><option value="2">2 passes</option><option value="3" selected>3 passes</option></select>
      </label>
      <div class="row guide">
        <button class="bordered" id="convert-image">Create drawing</button>
        <button id="close-image">Close</button>
      </div>
      <p>Replaces the drawing in one undoable step. Only sand strokes are saved.</p>
    </section>
    <div id="guide-controls" hidden>
      <label for="opacity">Guide opacity</label>
      <input type="range" min="0" max="80" value="35" id="opacity">
      <p>Manual tracing shows a guide. Only your strokes appear in the film.</p>
      <button class="bordered" id="guide-to-image">Use photo for AI drawing</button>
    </div>
    <hr>
    <section class="setup">
      <h2>Camera</h2>
      <label for="camera">View
        <select id="camera" aria-describedby="camera-note">
          <optgroup label="Cinematic">${options(cinematicViews)}</optgroup>
          <optgroup label="Tracking">${options(trackingViews)}</optgroup>
          <optgroup label="Fixed">
            ${options(viewNames)}
            <option value="custom" hidden>Custom</option>
            <option value="flat">Flat plate</option>
          </optgroup>
        </select>
      </label>
      <p id="camera-note" hidden></p>
      <div id="camera-shots" class="row" role="group" aria-label="Preview a shot" hidden></div>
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
      <label for="setting">Setting <select id="setting">${options(settings)}</select></label>
      <div class="light-control" role="group" aria-labelledby="light-title">
        <div class="row"><span id="light-title">Table light</span>
          <button id="reset-light" aria-label="Reset table light" title="Restore warm white">Reset</button>
        </div>
        <div class="light-controls">
          <div class="light-dial">
            <input type="range" id="light-hue" min="0" max="359" value="${defaultHue}" title="Drag around the dial or use arrow keys">
          </div>
          <div>
            <label for="light-hue">Hue <output id="hue-value"></output></label>
            <label for="light-tint">Tint strength <output id="tint-value"></output></label>
            <input type="range" id="light-tint" min="0" max="100" value="${defaultTint}">
          </div>
        </div>
      </div>
      <label for="tray">Tray material <select id="tray">${options(trays)}</select></label>
      <label for="material">Sand <select id="material">${options(materials)}</select></label>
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
      <p id="runtime">MP4 uses natural speed.</p>
      <label id="opening"><input id="pour" type="checkbox" checked> Pour sand first</label>
      <label for="mechanism">Machine <select id="mechanism"><option value="pivot">Pivot arm</option><option value="bridge">Rail bridge</option></select></label>
      <label><input id="machine" type="checkbox" checked> Show the drawing machine</label>
    </section>
    <hr>
    <section class="setup">
      <h2>Sound</h2>
      <p>Use the speaker button or press M to listen during playback.</p>
      <label for="volume">Master <output id="level"></output></label>
      <input type="range" min="0" max="100" value="${sandLevel * 100}" id="volume" title="Preview and MP4 volume">
      ${channels.map(key => `<label for="${key}-volume">${labels[key]} <output id="${key}-level"></output></label>
      <input type="range" min="0" max="100" value="${Math.round(defaultMix[key] * 100)}" id="${key}-volume">`).join('')}
      <details id="recordings">
        <summary>Local recordings</summary>
        <p>Use a short, steady sound for each action. Files stay in this tab and are mixed into MP4 exports.</p>
        ${channels.map(key => `<label for="${key}-clip">${labels[key]}</label>
        <input type="file" id="${key}-clip" accept="audio/*">
        <button id="${key}-reset" hidden>Restore synthesized sound</button>`).join('')}
      </details>
      <label><input id="sound" type="checkbox" checked> Include sound in MP4</label>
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

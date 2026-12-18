import { materials } from '../../sand/material.ts'
import { diagram } from '../../ui/diagrams.ts'
import { options } from '../dom.ts'

const card = (id: string, name: string, note: string) =>
  `<button class="card" id="${id}" aria-pressed="false" title="${note}"><canvas class="thumb" data-thumb="${id}" width="208" height="141"></canvas><span>${name}</span></button>`

export const drawPanel = `
    <section class="panel" role="tabpanel" id="panel-draw" aria-labelledby="tab-draw">
      <div class="group">
        <div class="group-head"><h2>Start</h2></div>
        <div class="blank" role="group" aria-label="Blank tray">
          <button id="new" class="option" title="A full bed to clear marks into"><span class="swatch sand"></span><strong>Fresh sand</strong></button>
          <button id="bare" class="option" title="Empty glass to pour on"><span class="swatch glass"></span><strong>Bare glass</strong></button>
        </div>
        <button class="wide" id="ink" aria-pressed="false">
          <i data-lucide="pencil-line"></i><span>Draw</span>
        </button>
        <button class="wide quiet" id="last-film" title="Open the film from your last visit" hidden>
          <i data-lucide="history"></i><span>Last film</span>
        </button>
        <div id="next-scene" class="row" hidden>
          <button id="finish-scene" class="wide" hidden>Finish scene</button>
          <button id="next-photo" class="wide"><i data-lucide="image-plus"></i>Next photo</button>
        </div>
      </div>
      <div class="group">
        <div class="group-head"><h2>Hand tool</h2></div>
        <div class="field" id="gesture-field" hidden><label for="gesture">Gesture</label>
          <select id="gesture"><option value="">Manual</option></select>
        </div>
        <div class="field" id="contact-label"><label for="contact">Stroke</label>
          <select id="contact"><option value="pour" disabled>Pour</option><option value="lift" disabled>Lift</option><option value="finger" selected>Clear</option><option value="palm">Sweep</option><option value="blend">Blend</option></select>
        </div>
        <div id="brushes" class="segmented tips" role="group" aria-label="Drawing tip">
          <button data-tool="stylus" title="One thin groove">${diagram('stylus')}Stylus</button>
          <button data-tool="ball" title="One broad, round track">${diagram('ball')}Ball</button>
          <button data-tool="rake" title="Three parallel grooves">${diagram('rake')}Rake</button>
        </div>
        <div class="field" id="nozzle-control" hidden><label for="nozzle">Nozzle</label>
          <select id="nozzle"><option value="diffuser">Wide</option><option value="precision">Fine</option><option value="micro">Micro</option></select>
        </div>
        <div class="field" id="pour-material-field" hidden>
          <label for="pour-material">Sand</label>
          <select id="pour-material"><option value="">Same as Stage</option>${options(materials)}</select>
        </div>
        <label class="check switch" id="clump-option" hidden><input type="checkbox" id="clump"><span>Clumps</span></label>
        <div class="field slider"><label for="size">Width</label><output id="width"></output>
          <input id="size" type="range" min="4" max="220" step="2" value="14"></div>
        <div class="field slider" id="pressure-control"><label for="pressure" id="force-label">Pressure</label><output id="force"></output>
          <input id="pressure" type="range" min="5" max="100" step="5" value="100"></div>
      </div>
      <div class="group" id="scenes" hidden>
        <div class="group-head"><h2>Scenes</h2><button id="scenes-board" class="link" title="Open this film’s storyboard">Storyboard</button></div>
        <div id="scene-list" role="group" aria-label="Scenes"></div>
        <button id="keep-film" class="wide quiet" title="Keep this film and its camera edits">Save composition</button>
      </div>
      <div class="group">
        <div class="group-head"><h2>Examples</h2></div>
        <div class="cards examples" role="group" aria-label="Example drawings">
          ${card('bloom', 'Bloom', 'Stylus, one line')}
          ${card('river', 'Moon River', 'Stylus')}
          ${card('paris', 'Paris', 'Stylus')}
          ${card('valley', 'Valley', 'Layered pours')}
          ${card('crescent', 'Crescent', 'Whip pour')}
          ${card('breaker', 'The Breaker', 'Wave and spray')}
          ${card('lotus', 'Still Water', 'Leaves and ripples')}
          ${card('night-watch', 'Night Watch', 'Owl to cat')}
          ${card('performance', 'The Last Light', 'Three scenes')}
          <button class="card" id="previous" title="From an older version, replayed with grains" hidden><canvas class="thumb" data-thumb="previous" width="208" height="141"></canvas><span>Earlier drawing</span></button>
        </div>
      </div>
      <div class="group" data-fold="my compositions">
        <div class="group-head"><h2>Compositions</h2><button id="shelf-all" class="link" title="Open every composition">Open</button></div>
        <div id="film-shelf" class="cards" hidden></div>
        <p id="shelf-empty" class="note">No finished films yet.</p>
      </div>
    </section>`

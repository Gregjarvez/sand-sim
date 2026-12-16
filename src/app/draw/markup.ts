import { materials } from '../../sand/material.ts'
import { options } from '../dom.ts'

const card = (id: string, name: string, note: string) =>
  `<button class="card" id="${id}" aria-pressed="false"><canvas class="thumb" data-thumb="${id}" width="208" height="141"></canvas><span>${name}</span><small>${note}</small></button>`

export const drawPanel = `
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
    </section>`

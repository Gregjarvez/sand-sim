import { defaultGlow, sources } from '../../replay/glow.ts'
import { defaults } from '../../robot/pivot.ts'
import { defaultHue, defaultTint } from '../../sand/backlight.ts'
import { materials } from '../../sand/material.ts'
import { artifacts } from '../../stage/stage.ts'
import { cues } from '../../tools/dial.ts'
import { heads } from '../../tools/dispenser.ts'
import { settings, trays } from '../../tools/film.ts'
import { options } from '../dom.ts'

export const stagePanel = `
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
    </section>`

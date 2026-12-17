import { axes, limits, viewNames, type View } from '../../camera/camera.ts'
import { cinematicViews } from '../../camera/cinematic.ts'
import { orientations } from '../../camera/delivery.ts'
import { trackingViews } from '../../camera/framing.ts'
import { chirps, fins, gazes, gestures } from '../../robot/acting.ts'
import { reactions } from '../../robot/scout.ts'
import { moves } from '../../story/story.ts'
import { options } from '../dom.ts'
import { boom } from './view.ts'

export const cameraPanel = `
    <section class="panel setup" role="tabpanel" id="panel-camera" aria-labelledby="tab-camera" hidden>
      <section class="group" id="story-editor" data-fold="story timeline" hidden>
        <div class="group-head"><h2>Shot</h2></div>
        <div class="row story-nav">
          <button class="bordered" id="marker-prev" title="Previous shot" aria-label="Previous shot"><i data-lucide="chevron-left"></i></button>
          <output id="marker-label"></output>
          <button class="bordered" id="marker-next" title="Next shot" aria-label="Next shot"><i data-lucide="chevron-right"></i></button>
          <button class="bordered" id="marker-reset" title="Back to the automatic shot" aria-label="Reset shot"><i data-lucide="rotate-ccw"></i></button>
        </div>
        <div id="marker-angles" class="takes" role="group" aria-label="Camera angle"></div>
        <button class="bordered" id="marker-thin" hidden title="Merge every second one into the shot before it">Thin out</button>
        <div class="field"><label for="marker-move">Motion</label><select id="marker-move"><option value="">Same as film</option>${options(moves)}</select></div>
        <div class="field"><label for="marker-pip">Mica</label><select id="marker-pip">${options(reactions)}</select></div>
        <details class="pip-performance">
          <summary>Mica beats <output id="beat-count"></output></summary>
          <fieldset id="pip-fields">
            <div class="row story-actions"><button class="bordered" id="beat-add"><i data-lucide="plus"></i>Add beat</button>
              <button class="bordered" id="beat-remove"><i data-lucide="trash-2"></i>Remove</button></div>
            <div id="beat-controls">
              <div class="field"><label for="marker-beat">Beat</label><select id="marker-beat"></select></div>
              <div class="field"><label for="marker-at">Start (%)</label><input type="number" min="0" max="99" step="any" id="marker-at"></div>
              <div class="field"><label for="marker-seconds">Length (s)</label><input type="number" min="0.3" max="4" step="any" id="marker-seconds"></div>
              <div class="field" title="The drawing waits, which adds time to the film"><label for="marker-pause">Pause (s)</label><input type="number" min="0" max="2" step="any" id="marker-pause"></div>
              <div class="field"><label for="marker-reaction">Expression</label><select id="marker-reaction">${options(reactions)}</select></div>
              <div class="field"><label for="marker-gaze">Look</label><select id="marker-gaze">${options(gazes)}</select></div>
              <div class="field"><label for="marker-gesture">Gesture</label><select id="marker-gesture">${options(gestures)}</select></div>
              <div class="field"><label for="marker-ears">Ears</label><select id="marker-ears">${options(fins)}</select></div>
              <div class="field"><label for="marker-chirp">Chirp</label><select id="marker-chirp">${options(chirps)}</select></div>
            </div>
          </fieldset>
          <p class="note" id="beat-note" hidden>Turn on Mica and the pivot arm in Stage → Machine.</p>
        </details>
        <div class="field"><label for="marker-blend">Transition</label><select id="marker-blend">
          <option value="story">Auto</option><option value="0">Cut</option><option value="0.4">Glide · 0.4s</option><option value="0.8">Glide · 0.8s</option><option value="1.5">Glide · 1.5s</option>
        </select></div>
        <div class="field"><label for="marker-start">Start (s)</label><input id="marker-start" type="number" step="0.01"></div>
        <div class="field"><label for="marker-stop">Aperture</label><select id="marker-stop">
          <option value="0">Auto</option><option value="2.8">f/2.8</option><option value="5.6">f/5.6</option><option value="8">f/8</option><option value="16">f/16 · all sharp</option>
        </select></div>
        <div class="field slider"><label for="marker-zoom">Zoom</label><output></output><input type="range" min="60" max="180" id="marker-zoom"></div>
        <div class="field slider"><label for="marker-orbit">Orbit</label><output></output><input type="range" min="-60" max="60" id="marker-orbit"></div>
        <details class="story-effects">
          <summary>Speed, sound, light</summary>
          <div class="field"><label for="marker-speed">Speed</label><select id="marker-speed">
            <option value="auto">Auto</option>
            <option value="0.5">½×</option><option value="0.75">¾×</option><option value="1">1×</option><option value="1.5">1.5×</option><option value="2">2×</option>
          </select></div>
          <div class="field slider"><label for="marker-volume">Sound</label><output></output><input type="range" min="0" max="100" id="marker-volume"></div>
          <div class="field"><label for="marker-hue">Table light</label><select id="marker-hue">
            <option value="">Same as film</option><option value="35">Amber</option><option value="195">Ice blue</option><option value="285">Violet</option><option value="350">Rose</option>
          </select></div>
          <div class="field slider"><label for="marker-brightness">Brightness</label><output></output><input type="range" min="40" max="110" id="marker-brightness"></div>
        </details>
      </section>
      <section class="group" id="cut-summary" hidden>
        <div class="group-head"><h2>Cut</h2><output id="story-source"></output></div>
        <div class="mixes"></div>
        <div class="change-head"><h3 class="change-count"></h3><button class="bordered" id="story-reset">New cut</button></div>
        <div class="changes"></div>
      </section>
      <div class="group" data-fold="shot">
        <div class="group-head"><h2>View</h2></div>
        <div class="field"><label for="camera">Camera</label>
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
        <div class="field"><label for="orientation">Orientation</label>
          <select id="orientation" title="Vertical or landscape (O)">${Object.entries(orientations)
            .map(([key, o]) => `<option value="${key}">${o.name}</option>`)
            .join('')}</select></div>
        <div class="field"><label for="drawing-axis">Tray axis</label>
          <select id="drawing-axis">${options(axes)}</select></div>
        <p id="camera-note" class="note" hidden>Show the pivot arm to frame its elbow and wrist.</p>
        <div id="camera-shots" class="chips" role="group" aria-label="Jump to shot" hidden></div>
      </div>
      <div id="boom" class="group">
        <div class="group-head"><h2>Movement</h2></div>
        <div class="field"><label for="move">Motion</label><select id="move">${options(moves)}</select></div>
        <div id="manual-camera">
          <h3 class="subhead">Position</h3>
        ${Object.entries(boom)
          .map(
            ([key, [name]]) => `<div class="field slider"><label for="view-${key}">${name}</label><output id="view-${key}-value"></output>
        <input id="view-${key}" type="range" min="${limits[key as keyof View][0]}" max="${limits[key as keyof View][1]}" step="${key === 'lens' ? 1 : key === 'stop' ? 0.1 : 0.5}"></div>`,
          )
          .join('')}
          <p class="note keys"><span><kbd>⌥</kbd> drag: orbit</span><span><kbd>⌥</kbd><kbd>⇧</kbd> drag: slide</span><span><kbd>⌥</kbd> scroll: zoom</span></p>
        </div>
      </div>
    </section>`

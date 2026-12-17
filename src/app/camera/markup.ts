import { axes, limits, viewNames, type View } from '../../camera/camera.ts'
import { cinematicViews } from '../../camera/cinematic.ts'
import { orientations } from '../../camera/delivery.ts'
import { trackingViews } from '../../camera/framing.ts'
import { chirps, fins, gazes, gestures } from '../../robot/acting.ts'
import { reactions } from '../../robot/scout.ts'
import { angles, moves } from '../../story/story.ts'
import { options } from '../dom.ts'
import { boom } from './view.ts'

export const cameraPanel = `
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
    </section>`

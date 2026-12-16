import { modelFields } from '../../ai/models.ts'
import { lengthOptions } from '../../storyboard/storyboardPanel.ts'

export const photoPanel = `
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
    </section>`

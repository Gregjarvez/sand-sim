import { modelFields } from '../../ui/modelMenus.ts'
import { lengthOptions } from '../../storyboard/board.ts'

export const photoPanel = `
    <section class="panel" role="tabpanel" id="panel-photo" aria-labelledby="tab-photo" hidden>
      <section id="guide-controls" class="group" aria-labelledby="guide-title" hidden>
        <div class="group-head"><h2 id="guide-title">Tracing guide</h2><button id="remove" class="link" hidden>Remove</button></div>
        <div class="field slider"><label for="opacity">Opacity</label><output id="opacity-value"></output>
          <input type="range" min="0" max="80" value="35" id="opacity"></div>
        <p class="note">Only your strokes appear in the film.</p>
        <button class="wide" id="guide-to-image"><i data-lucide="image"></i>Convert the photo</button>
      </section>
      <section id="image-tools" class="group" aria-labelledby="image-name" hidden>
        <div class="editor-head">
          <button id="close-image" class="icon" title="Back to photos" aria-label="Back to photos"><i data-lucide="chevron-left"></i></button>
          <h2 class="subject" id="image-name"></h2>
          <button id="trace" class="link" title="Draw over it by hand"><i data-lucide="pencil-line"></i>Trace</button>
        </div>
        <div class="image-pair" id="image-pair">
          <figure><canvas id="source-image"></canvas><figcaption>Photo</figcaption></figure>
          <figure id="sand-figure" hidden><canvas width="340" height="231" id="sand-image"></canvas><figcaption>Sand</figcaption></figure>
        </div>
        <details id="image-analysis" hidden>
          <summary>What the AI sees</summary>
          <canvas id="image-map" aria-label="Detected subject in amber and contours in white"></canvas>
          <p class="note legend"><span class="subject-key">Subject</span><span class="edge-key">Edges, drawn first</span></p>
        </details>
        <div class="field"><label for="image-mode">Method</label>
          <select id="image-mode">
            <option value="director">AI Director</option>
            <option value="fidelity">Fidelity</option>
            <option value="performance">Sand performance</option>
            <option value="ai">Local AI</option>
            <option value="classic">Classic</option>
          </select>
        </div>
        <div id="image-performance" hidden>
          <div class="field" title="A longer scene holds more detail"><label for="image-pace">Scene length</label><select id="image-pace">${lengthOptions}</select></div>
        </div>
        <div class="field" id="image-sands"><label for="image-palette">Sand palette</label>
          <select id="image-palette">
            <option value="mono" selected>Stage sand</option>
            <option value="auto">Stage sand + AI accent</option>
            <option value="duo">Duotone · 2 sands</option>
            <option value="natural">Natural · 3 sands</option>
            <option value="full">Colour match</option>
          </select>
        </div>
        <div id="image-director">
          ${modelFields}
          <textarea id="image-brief" rows="3" maxlength="1200" aria-label="Direction (optional)" placeholder="Direction (optional): save the eyes for last…"></textarea>
          <div id="image-saved" hidden>
            <p class="note" id="image-summary"></p>
            <button id="reuse-plan" class="link">Reuse saved plan</button>
            <button id="reuse-mono" class="link" title="Same plan, with the sand from Stage" hidden>Rebuild in one sand</button>
          </div>
        </div>
        <div class="field slider"><label for="image-crop">Trim</label><output></output><input id="image-crop" type="range" min="0" max="15" value="0"></div>
        <details id="image-manual" class="adjust">
          <summary>Fine-tune</summary>
          <div class="field slider"><label for="image-detail">Detail</label><output></output><input id="image-detail" type="range" min="0" max="100" value="85"></div>
          <div class="field slider"><label for="image-contrast">Contrast</label><output></output><input id="image-contrast" type="range" min="50" max="160" value="110"></div>
          <div class="field slider"><label for="image-texture">Texture</label><output></output><input id="image-texture" type="range" min="0" max="100" value="60"></div>
          <div class="field slider"><label for="image-relief">Relief</label><output></output><input id="image-relief" type="range" min="0" max="100" value="35"></div>
          <div class="field"><label for="image-passes">Refinements</label>
            <select id="image-passes"><option value="0">Broad only</option><option value="1">1 pass</option><option value="2">2 passes</option><option value="3" selected>3 passes</option></select>
          </div>
          <label class="check switch" title="Draws the setting first"><input id="image-reveal" type="checkbox" checked><span>Reveal the subject last</span></label>
        </details>
        <div class="row actions">
          <button id="cancel-image" class="bordered" hidden>Cancel</button>
          <button class="primary" id="convert-image">Create drawing</button>
        </div>
        <button id="append-image" class="wide" hidden>Add as next scene</button>
        <p id="image-method" class="note"></p>
        <p id="image-report" class="report" role="status"></p>
        <div id="review-ask" hidden>
          <button id="review-cut" class="wide quiet"><i data-lucide="sparkles"></i>Director review</button>
          <p id="review-sends" class="note"></p>
        </div>
        <section id="image-review" aria-labelledby="review-title" hidden>
          <div class="group-head"><h2 id="review-title">Director review</h2><span id="review-verdict"></span></div>
          <p id="review-message"></p>
          <ul id="review-notes"></ul>
          <ul id="review-checks" aria-label="Automatic checks"></ul>
          <div id="review-changes"></div>
          <details id="review-rushes">
            <summary>Frames it saw</summary>
            <img id="review-sheet" alt="Film frames, the photo, the finished sand and close-ups of Mica">
          </details>
          <div class="row" id="review-actions"><button id="review-apply" class="primary">Apply revision</button><button id="review-dismiss" class="bordered">Keep as is</button></div>
        </section>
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
              <span>Drop it here. Photos stay in this browser.</span>
              <button class="primary" id="choose-image">Choose photo</button>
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
          <div id="source-style" class="segmented" role="group" aria-label="Search for" title="Drawings are Pixabay outlines and silhouettes">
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
            <label class="check switch" title="Sort by how well each one reads as sand">
              <span>Best for sand first</span><input type="checkbox" id="source-rank" checked>
            </label>
          </div>
          <p class="note fine" id="source-keys" hidden>Add a free Pixabay or Unsplash key to <code>.env.local</code> and restart. See <code>.env.example</code>.</p>
          <p class="note" role="status" id="source-status"></p>
          <div id="source-results" class="tiles"></div>
          <button id="source-more" class="wide quiet" type="button" hidden>More results</button>
          <p class="note fine">Free to use, also commercially. NASA is public domain. Check each license before you publish.</p>
        </section>
      </section>
    </section>`

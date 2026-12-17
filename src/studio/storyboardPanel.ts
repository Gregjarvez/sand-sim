import { defaultSceneLength, entrances, sandEngines, sceneLengths } from './board.ts'
import { modelPair } from './models.ts'
import { pictureModels } from './pictureModels.ts'
import { sequencePanel } from './sequenceEditor.ts'

export const lengthOptions = sceneLengths.map(s =>
  `<option value="${s}"${s === defaultSceneLength ? ' selected' : ''}>${s < 120 ? s + ' s' : s / 60 + ' min'}</option>`).join('')
const holds = Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i + 1} s</option>`).join('')

// The storyboard is a page of its own: a library of compositions, and for
// each one a canvas of pictures shared with the AI.
export const storyboardPage = `
<dialog id="storyboard" aria-label="Storyboard">
  <div class="board-bar">
    <button id="board-back" title="Back to the lightbox"><i data-lucide="chevron-left"></i><span>Lightbox</span></button>
    <button id="board-home-link" title="All compositions">Compositions</button>
    <span class="crumb" aria-hidden="true">/</span>
    <input id="board-title" maxlength="48" aria-label="Film title">
    <span id="board-saved" role="status"></span>
    <div class="spacer"></div>
    <div class="cluster" id="board-history" role="group" aria-label="Board history">
      <button id="board-undo" title="Undo (⌘Z)" aria-label="Undo board change"><i data-lucide="undo-2"></i></button>
      <button id="board-redo" title="Redo (⇧⌘Z)" aria-label="Redo board change"><i data-lucide="redo-2"></i></button>
    </div>
    <select id="board-images" aria-label="Picture model" title="The model that makes this board's pictures, and its rough price for each">
      ${Object.entries(pictureModels).map(([id, { name, cents }]) => `<option value="${id}">${name} · ~${cents}¢</option>`).join('')}
    </select>
    <button id="board-open-film" class="bordered" hidden>Open film</button>
    <button id="board-next" class="primary"></button>
  </div>

  <section id="board-home" aria-label="Compositions">
    <form id="home-form">
      <h2>What film shall we make?</h2>
      <p>Tell us the story. Studio AI plans the scenes and how each picture transforms into the next.</p>
      <textarea id="home-idea" rows="3" maxlength="2000" aria-label="Film idea" placeholder="A child grows up waiting for the same robin to return each spring."></textarea>
      <div class="home-ways">
        <button type="button" id="home-blank" class="bordered">Blank board</button>
        <button type="button" id="home-pictures" class="bordered">Start from pictures</button>
        <button type="button" id="home-strokes" class="bordered" title="The AI plans hand-drawn strokes around one changing shape, without pictures">Stylised strokes</button>
        <div class="spacer"></div>
        <button class="primary" id="home-start">Plan with AI</button>
      </div>
    </form>
    <div class="home-head"><h3>Your compositions</h3><span id="home-status" role="status"></span></div>
    <div id="home-list"></div>
    <p id="home-empty" class="note">Nothing here yet. Every board and finished film is saved here as you work.</p>
  </section>

  <section id="board-view" hidden>
    <div id="board-canvas" tabindex="-1" aria-label="Storyboard canvas">
      <div id="board-world">
        <svg id="board-arrows" aria-hidden="true"><defs><marker id="board-tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z"/></marker></defs><g></g></svg>
        <div id="board-scenes" role="group" aria-label="Scenes"></div>
        <div id="board-notes" role="group" aria-label="Notes"></div>
        <div id="board-joints"></div>
      </div>
      <div id="board-empty">
        <strong>An empty board</strong>
        <p>Tell Studio AI about your film, drop pictures here or add a scene.</p>
      </div>
      <p id="board-drag-hint" class="board-float" hidden>Drop between two scenes to change the order</p>
      <div id="board-progress" class="board-float" hidden><span id="board-status" role="status"></span><button id="board-cancel" class="link" hidden>Cancel</button></div>
      <div id="board-tools" class="toolgroup board-float" role="group" aria-label="Canvas tools">
        <button id="board-add" title="Add a scene"><i data-lucide="plus"></i>Scene</button>
        <button id="board-note" title="Add a sticky note (or double-click the canvas)"><i data-lucide="sticky-note"></i>Note</button>
        <button id="board-import" title="Add pictures from this computer"><i data-lucide="image-up"></i>Pictures</button>
        <button id="board-tidy" title="Line the scenes up in film order"><i data-lucide="layout-grid"></i>Tidy</button>
        <span class="rule"></span>
        <button id="board-zoom-out" title="Zoom out (⌘ scroll)" aria-label="Zoom out"><i data-lucide="minus"></i></button>
        <output id="board-scale">100%</output>
        <button id="board-zoom-in" title="Zoom in (⌘ scroll)" aria-label="Zoom in"><i data-lucide="plus"></i></button>
        <button id="board-fit" title="See the whole board (0)">Fit</button>
      </div>
      <input id="board-files" type="file" accept="image/*" multiple hidden>
      <input id="board-file" type="file" accept="image/*" hidden>
    </div>

    <aside class="board-side" aria-label="Board panel">
      <div class="segmented" role="tablist" aria-label="Board panel">
        <button role="tab" id="board-tab-chat" aria-controls="board-chat">Studio AI</button>
        <button role="tab" id="board-tab-scene" aria-controls="board-scene">Scene</button>
        <button role="tab" id="board-tab-film" aria-controls="board-film">Film</button>
      </div>

      <section id="board-chat" role="tabpanel" aria-labelledby="board-tab-chat">
        <div id="board-log" role="log" aria-label="Conversation about this board"></div>
        <div id="board-ideas"></div>
        <p id="board-chat-state" role="status"></p>
        <form id="board-form">
          <div id="board-about" hidden><span></span><button type="button" aria-label="Talk about the whole board" title="Talk about the whole board">×</button></div>
          <textarea id="board-message" rows="3" maxlength="2000" aria-label="Message Studio AI" placeholder="Tell Studio AI what to change…"></textarea>
          <div class="row"><label class="check switch" title="Attach one small sheet of the board's pictures to each message"><input type="checkbox" id="board-look" checked><span>Show it the pictures</span></label>
          <div class="spacer"></div><button class="primary" id="board-send">Send</button></div>
        </form>
        ${modelPair}
        <p class="note fine">Send shares this board's text, notes, recent messages and, when switched on, a small sheet of its pictures with the provider above.</p>
      </section>

      <section id="board-scene" role="tabpanel" aria-labelledby="board-tab-scene" hidden>
        <p id="scene-none" class="note">Select a scene on the canvas.</p>
        <div id="scene-fields">
          <div class="side-head"><h3 id="scene-heading"></h3>
            <button class="icon" id="scene-earlier" title="Move earlier (⌥←)" aria-label="Move earlier"><i data-lucide="chevron-left"></i></button>
            <button class="icon" id="scene-later" title="Move later (⌥→)" aria-label="Move later"><i data-lucide="chevron-right"></i></button>
          </div>
          <div class="field" id="scene-entrance-field"><label for="scene-entrance">How it arrives</label><select id="scene-entrance">
            ${Object.entries(entrances).map(([key, name]) => `<option value="${key}">${name}</option>`).join('')}
          </select></div>
          <p class="note" id="scene-entrance-note"></p>
          <div id="scene-subject" hidden>
            <canvas width="600" height="408" aria-label="The area of the previous picture that stays"></canvas>
            <p class="note">Click the picture to place the part that stays while the rest is cleared.</p>
            <div class="field slider"><label for="scene-radius">Size</label><output></output><input id="scene-radius" type="range" min="3" max="50"></div>
          </div>
          <div class="field"><label for="scene-hold">Hold on the finished picture</label><select id="scene-hold"><option value="">Auto</option>${holds}</select></div>
          <details id="scene-crop">
            <summary>Crop and line up</summary>
            <canvas width="600" height="408" aria-label="Cropped picture"></canvas>
            <label class="check switch" id="scene-ghost-field"><input id="scene-ghost" type="checkbox" checked><span>Overlay the previous picture</span></label>
            ${(['zoom', 'x', 'y'] as const).map(key => `<div class="field slider"><label for="scene-${key}">${{ zoom: 'Zoom', x: 'Left to right', y: 'Top to bottom' }[key]}</label><output></output><input id="scene-${key}" type="range" min="${key === 'zoom' ? 100 : 0}" max="${key === 'zoom' ? 180 : 100}"></div>`).join('')}
          </details>
          <p class="note" id="scene-rehearsal" hidden></p>
          <label class="stacked" for="scene-direction">Note for the AI Director</label>
          <textarea id="scene-direction" rows="3" maxlength="500" placeholder="What to keep, or reveal last…"></textarea>
          <div class="row scene-actions">
            <button class="bordered" id="scene-save">Save picture</button>
            <button class="bordered" id="scene-copy">Duplicate</button>
            <button class="bordered danger" id="scene-remove">Remove</button>
          </div>
        </div>
      </section>

      <section id="board-film" role="tabpanel" aria-labelledby="board-tab-film" hidden>
        <label class="stacked" for="board-idea">Story and style</label>
        <textarea id="board-idea" rows="6" maxlength="2000" placeholder="The story, its recurring characters and the illustration style…"></textarea>
        <p class="note">Shared by Studio AI and the AI Director for every scene.</p>
        <p class="note" id="board-saved-drawing" hidden></p>
        <div class="field"><label for="board-method">Sand engine</label><select id="board-method">${Object.entries(sandEngines).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select></div>
        <p class="note" id="board-method-note"></p>
        <p class="note">With automatic Jev checks, TypeSafe receives each sand preview and description. The Director reviews flagged scenes. Checks may use credits.</p>
        <div class="field"><label for="board-pace">Scene length</label><select id="board-pace">${lengthOptions}</select></div>
        <p class="note" id="board-pace-note"></p>
        <p class="note">Creating a picture sends its description and the picture before it through fal.ai to the model chosen at the top, and uses your paid fal.ai account. Keep one model for a whole board so its style holds. Uploads skip picture generation.</p>
      </section>
    </aside>
  </section>
</dialog>
<dialog id="strokes-dialog" aria-labelledby="strokes-title">
  <div class="dialog-head"><h2 id="strokes-title">Stylised strokes</h2><div class="spacer"></div>
    <button type="button" id="strokes-close" aria-label="Close"><i data-lucide="x"></i></button></div>
  ${sequencePanel}
</dialog>`

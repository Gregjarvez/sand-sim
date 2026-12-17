import { pictureModels } from '../ai/pictureModels.ts'
import { filmPanel } from './boardFilm.ts'
import { chatPanel } from './conversation.ts'
import { libraryPanel } from './library.ts'
import { scenePanel } from './sceneInspector.ts'
import { sheetPanel } from './sceneSheet.ts'
import { sequencePanel } from './sequenceEditor.ts'

// The storyboard is a page of its own: a library of compositions, and for
// each one a canvas of pictures shared with the AI.
export const storyboardPage = `
<dialog id="storyboard" aria-label="Storyboard">
  <div class="board-bar">
    <button id="board-back" title="Back to Lightbox"><i data-lucide="chevron-left"></i><span>Lightbox</span></button>
    <button id="board-home-link" title="All compositions">Compositions</button>
    <span class="crumb" aria-hidden="true">/</span>
    <input id="board-title" maxlength="48" aria-label="Film title">
    <span id="board-saved" role="status"></span>
    <div id="board-mode" class="segmented" role="group" aria-label="View" hidden>
      <button id="mode-board" aria-pressed="true" title="Plan the pictures"><i data-lucide="layout-grid"></i>Board</button>
      <button id="mode-cut" aria-pressed="false" title="Edit the drawn film"><i data-lucide="scissors"></i>Cut</button>
    </div>
    <div class="spacer"></div>
    <div class="cluster" id="cut-history" role="group" aria-label="Cut history" hidden>
      <button id="cut-undo" title="Undo (⌘Z)" aria-label="Undo cut change"><i data-lucide="undo-2"></i></button>
      <button id="cut-redo" title="Redo (⇧⌘Z)" aria-label="Redo cut change"><i data-lucide="redo-2"></i></button>
    </div>
    <div class="cluster" id="board-history" role="group" aria-label="Board history">
      <button id="board-undo" title="Undo (⌘Z)" aria-label="Undo board change"><i data-lucide="undo-2"></i></button>
      <button id="board-redo" title="Redo (⇧⌘Z)" aria-label="Redo board change"><i data-lucide="redo-2"></i></button>
    </div>
    <span id="board-cost" class="note" hidden></span>
    <select id="board-images" aria-label="Image model" title="Image model and rough price per image, on your paid fal.ai account. One model keeps the style steady.">
      ${Object.entries(pictureModels).map(([id, { name, cents }]) => `<option value="${id}">${name} · ~${cents}¢</option>`).join('')}
    </select>
    <button id="board-open-film" class="bordered" hidden>Open film</button>
    <button id="cut-open" class="primary" title="Open in Lightbox" hidden><i data-lucide="play"></i>Open film</button>
    <button id="board-next" class="primary"></button>
  </div>${libraryPanel}

  <section id="board-view" hidden>
    <div id="board-canvas" tabindex="-1" aria-label="Storyboard canvas">
      <div id="board-world">
        <svg id="board-arrows" aria-hidden="true"><defs><marker id="board-tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0L8 4L0 8z"/></marker></defs><g></g></svg>
        <div id="board-scenes" role="group" aria-label="Scenes"></div>
        <div id="board-notes" role="group" aria-label="Notes"></div>
        <div id="board-joints"></div>
      </div>
      <div id="board-empty">
        <strong>Empty board</strong>
        <p>Drop images, add a scene or ask Studio AI.</p>
      </div>
      <p id="board-drag-hint" class="board-float" hidden>Drop on an arrow to reorder</p>
      <div id="board-progress" class="board-float" hidden><span id="board-status" role="status"></span><button id="board-cancel" class="link" hidden>Cancel</button></div>
      <div id="board-tools" class="toolgroup board-float" role="group" aria-label="Canvas tools">
        <button id="board-add" title="Add scene"><i data-lucide="plus"></i>Scene</button>
        <button id="board-note" title="Add note (double-click the canvas)"><i data-lucide="sticky-note"></i>Note</button>
        <button id="board-import" title="Add images from this computer"><i data-lucide="image-up"></i>Images</button>
        <button id="board-tidy" title="Line up in film order"><i data-lucide="layout-grid"></i>Tidy</button>
        <span class="rule"></span>
        <button id="board-zoom-out" title="Zoom out (⌘ scroll)" aria-label="Zoom out"><i data-lucide="minus"></i></button>
        <output id="board-scale">100%</output>
        <button id="board-zoom-in" title="Zoom in (⌘ scroll)" aria-label="Zoom in"><i data-lucide="plus"></i></button>
        <button id="board-fit" title="Fit the board (0)">Fit</button>
      </div>
      <input id="board-files" type="file" accept="image/*" multiple hidden>
      <input id="board-file" type="file" accept="image/*" hidden>
    </div>

    <aside class="board-side" aria-label="Board panel">
      <div class="segmented" role="tablist" aria-label="Board panel">
        <button role="tab" id="board-tab-chat" aria-controls="board-chat">Studio AI</button>
        <button role="tab" id="board-tab-scene" aria-controls="board-scene">Scene</button>
        <button role="tab" id="board-tab-film" aria-controls="board-film">Film</button>
      </div>${chatPanel}${scenePanel}${filmPanel}
    </aside>
  </section>${sheetPanel}
</dialog>
<dialog id="strokes-dialog" aria-labelledby="strokes-title">
  <div class="dialog-head"><h2 id="strokes-title">Stylised strokes</h2><div class="spacer"></div>
    <button type="button" id="strokes-close" aria-label="Close" title="Close (Esc)"><i data-lucide="x"></i></button></div>
  ${sequencePanel}
</dialog>`

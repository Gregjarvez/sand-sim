// The bar over the page: the film's name, history and the main actions.
export const appBar = `
<header class="appbar">
  <a class="brand" href="./" title="Sand Studio"><img src="/mark.svg" width="26" height="26" alt=""><span>Sand Studio</span></a>
  <div class="doc">
    <h1 id="drawing-name">Lightbox</h1>
    <span id="saved" title="Your drawing and film settings are kept in this browser"></span>
  </div>
  <div class="spacer"></div>
  <div class="cluster history" role="group" aria-label="History">
    <button id="undo" title="Undo (⌘Z)" aria-label="Undo"><i data-lucide="undo-2"></i></button>
    <button id="redo" title="Redo (⇧⌘Z)" aria-label="Redo"><i data-lucide="redo-2"></i></button>
  </div>
  <div class="cluster" role="group" aria-label="View">
    <button id="help" title="Keyboard shortcuts (?)" aria-label="Keyboard shortcuts"><i data-lucide="keyboard"></i></button>
    <button id="theme" title="Light theme" aria-label="Light theme" aria-pressed="false">
      <i data-lucide="sun"></i><i data-lucide="moon"></i>
    </button>
  </div>
  <button disabled id="storyboard-open" class="studio-button" title="Plan a film of several pictures with AI (B)"><i data-lucide="clapperboard"></i><span>Storyboard</span></button>
  <button disabled id="export" class="primary" title="Export video or still (E)"><i data-lucide="download"></i><span>Export</span></button>
</header>`

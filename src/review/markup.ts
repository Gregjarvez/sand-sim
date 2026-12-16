// The review sheet. filmReview.ts fills it while it is open.
export const reviewDialog = `
<dialog id="review-timeline" aria-labelledby="timeline-title">
  <div class="dialog-head">
    <h2 id="timeline-title">Film review</h2>
    <span id="timeline-status" role="status"></span>
    <div class="spacer"></div>
    <button id="timeline-close" aria-label="Close film review" autofocus><i data-lucide="x"></i></button>
  </div>
  <div id="timeline-workspace" hidden>
    <div id="timeline-screen">
      <div id="timeline-stage"><canvas id="timeline-movie" aria-label="Review playback"></canvas></div>
      <div id="timeline-controls">
        <button id="timeline-play" class="primary">Play</button>
        <button id="timeline-prev" aria-label="Previous frame"><i data-lucide="chevron-left"></i></button>
        <button id="timeline-next" aria-label="Next frame"><i data-lucide="chevron-right"></i></button>
        <output id="timeline-clock"></output>
        <span id="timeline-shot"></span>
      </div>
      <div id="timeline-strip">
        <div id="timeline-thumbs"></div><div id="timeline-pins"></div>
        <input id="timeline-seek" type="range" min="0" step="0.001" aria-label="Review time">
        <span id="timeline-cursor"></span>
      </div>
    </div>
    <div id="timeline-sidebar">
      <div id="timeline-tabs" class="segmented" role="group" aria-label="Review mode">
        <button id="timeline-local-tab" aria-pressed="true">Local</button>
        <button id="timeline-scene-tab" aria-pressed="false">Scene check</button>
        <button id="timeline-blind-tab" aria-pressed="false">Blind read</button>
      </div>
      <div id="timeline-auto" hidden>
        <span id="timeline-auto-status" role="status"></span>
        <button class="link" id="timeline-auto-stop">Stop Jev</button>
      </div>
      <div id="timeline-local">
        <h2 id="timeline-summary"></h2>
        <div id="timeline-moments"></div>
        <div id="timeline-detail" hidden>
          <p id="timeline-reason"></p>
          <div id="timeline-evidence"></div>
          <button id="timeline-area" aria-pressed="false" hidden>Show measured area</button>
          <button id="timeline-loop" class="bordered" aria-pressed="false">Loop passage</button>
          <button id="timeline-keep" class="bordered">Keep as is</button>
        </div>
      </div>
      <div id="timeline-vision" hidden></div>
      <button id="timeline-jump" class="wide bordered">Open frame in editor</button>
    </div>
  </div>
</dialog>`

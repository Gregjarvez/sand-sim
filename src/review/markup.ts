import { ArrowUpRight, Check, ChevronLeft, ChevronRight, Play, Repeat2, Scan, VolumeX, X, type IconNode } from 'lucide'
import { icon } from '../ui/icons.ts'

const art = (node: IconNode) => icon(node).outerHTML

export const reviewDialog = '<dialog id="review-timeline" aria-labelledby="timeline-title"></dialog>'

// The review fills its dialog each time it opens.
export const reviewContents = () => `
  <div class="dialog-head">
    <h2 id="timeline-title">Film review</h2>
    <span id="timeline-status" role="status"></span>
    <span id="timeline-silent" class="silent" title="Review plays without sound" hidden>${art(VolumeX)}<span class="visually-hidden">Plays without sound</span></span>
    <div class="spacer"></div>
    <button id="timeline-close" aria-label="Close film review" title="Close (Esc)" autofocus>${art(X)}</button>
  </div>
  <progress id="timeline-progress" max="1" value="0" aria-label="Checking frames"></progress>
  <div id="timeline-workspace" hidden>
    <div id="timeline-screen">
      <div id="timeline-stage"><canvas id="timeline-movie" aria-label="Review playback"></canvas></div>
      <div id="timeline-controls">
        <button id="timeline-play" class="primary">${art(Play)}Play</button>
        <button id="timeline-prev" aria-label="Previous frame" title="Previous frame (←)">${art(ChevronLeft)}</button>
        <button id="timeline-next" aria-label="Next frame" title="Next frame (→)">${art(ChevronRight)}</button>
        <output id="timeline-clock"></output>
        <span id="timeline-shot"></span>
        <button id="timeline-jump" class="bordered" title="Close the review and edit at this frame">Edit here${art(ArrowUpRight)}</button>
      </div>
      <div id="timeline-strip">
        <div id="timeline-thumbs"></div><div id="timeline-pins"></div>
        <input id="timeline-seek" type="range" min="0" step="0.001" aria-label="Review time">
        <span id="timeline-cursor"></span>
      </div>
    </div>
    <div id="timeline-sidebar">
      <div id="timeline-tabs" class="segmented" role="group" aria-label="Review mode">
        <button id="timeline-local-tab" aria-pressed="true" title="Measured on this computer">Local</button>
        <button id="timeline-scene-tab" aria-pressed="false" title="Does each scene show what it should?">Scene check</button>
        <button id="timeline-blind-tab" aria-pressed="false" title="Can the drawing be recognised without a hint?">Blind read</button>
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
          <div id="timeline-actions">
            <button id="timeline-area" class="bordered" aria-pressed="false" title="Outline the measured area" hidden>${art(Scan)}Outline</button>
            <button id="timeline-loop" class="bordered" aria-pressed="false" title="Loop this moment (L)">${art(Repeat2)}Loop</button>
            <button id="timeline-keep" class="bordered" aria-pressed="false" title="Keep this as it is">${art(Check)}Keep</button>
          </div>
        </div>
      </div>
      <div id="timeline-vision" hidden></div>
    </div>
  </div>`

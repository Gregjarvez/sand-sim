// The picture with its guides, and the transport under it.
export const filmPreview = `
  <section class="film" aria-label="Film preview">
    <div class="stagebar">
      <button class="format" id="format-chip" title="Switch the film between vertical and landscape (O)">9:16 · 1080 × 1920</button>
      <span id="solver" class="chip">Settling sand…</span>
      <span id="mode" class="mode" hidden></span>
      <div class="spacer"></div>
      <div class="toolgroup" role="group" aria-label="Preview">
        <button id="film-review" title="Scan the film. When configured, Jev also checks rendered frames with TypeSafe." aria-label="Review film"><i data-lucide="scan-search"></i><span>Review</span></button>
        <button id="guides" aria-pressed="false" title="Safe zones and crops (G)"><i data-lucide="scan"></i><span>Guides</span></button>
        <button id="still" title="Save this frame as PNG (S)"><i data-lucide="camera"></i><span>Still</span></button>
        <button id="focus" aria-pressed="false" title="Film only (F)" aria-label="Film only">
          <i data-lucide="maximize"></i><i data-lucide="minimize"></i>
        </button>
      </div>
    </div>
    <div class="paper">
      <div class="frame">
        <canvas width="1080" height="1920" tabindex="0" aria-label="Draw on the illuminated glass"></canvas>
        <svg id="overlay" viewBox="0 0 1080 1920" preserveAspectRatio="none" aria-hidden="true" hidden>
          <g class="portrait-guides">
            <g class="zone"><rect x="0" y="0" width="1080" height="190"/><text x="540" y="118">Status and tabs</text></g>
            <g class="zone"><rect x="0" y="1520" width="1080" height="400"/><text x="540" y="1735">Caption, sound and handle</text></g>
            <g class="zone"><rect x="924" y="830" width="156" height="690"/><text x="1002" y="1175" transform="rotate(-90 1002 1175)">Like · share</text></g>
            <g class="crop"><rect x="1" y="285" width="1078" height="1350"/><text x="22" y="330">4:5 feed</text></g>
            <g class="crop square"><rect x="1" y="420" width="1078" height="1080"/><text x="22" y="465">1:1</text></g>
            <g class="thirds"><path d="M360 0V1920M720 0V1920M0 640H1080M0 1280H1080"/></g>
          </g>
          <g class="landscape-guides" hidden>
            <g class="zone"><rect x="0" y="0" width="1920" height="120"/><text x="960" y="78">Title and channel while paused</text></g>
            <g class="zone"><rect x="0" y="950" width="1920" height="130"/><text x="960" y="1030">Player controls and captions</text></g>
            <g class="zone"><rect x="1536" y="702" width="384" height="216"/><text x="1728" y="820">End screen</text></g>
            <g class="crop square"><rect x="420" y="1" width="1080" height="1078"/><text x="442" y="46">1:1</text></g>
            <g class="thirds"><path d="M640 0V1080M1280 0V1080M0 360H1920M0 720H1920"/></g>
          </g>
        </svg>
        <div id="drop" hidden><i data-lucide="image-up"></i><strong>Drop to turn this photo into sand</strong><span>Import saves a local copy</span></div>
      </div>
      <div id="ink-bar" hidden>
        <span class="dot"></span><span id="ink-text">Drawing on the glass</span>
        <button id="ink-done" class="primary">Done drawing</button>
      </div>
    </div>
    <div class="film-strip">
      <button id="rewind" title="Return to start (Home)" aria-label="Return to start"><i data-lucide="skip-back"></i></button>
      <button id="replay" class="play" title="Play or pause (Space)" data-state="play">
        <i data-lucide="play"></i><i data-lucide="pause"></i><i data-lucide="rotate-ccw"></i><span>Play</span>
      </button>
      <span id="clock"></span>
      <div class="track">
        <input id="position" aria-label="Film position" type="range" min="0" max="1" step=".000001" value="0">
        <div id="shot-marks" role="group" aria-label="Story timeline"></div>
        <button hidden id="cut" title="Skip the opening pour" aria-label="Jump to drawing"></button>
      </div>
      <div class="toolgroup" role="group" aria-label="Playback">
        <label class="speed" title="Preview speed. Export uses natural time unless you choose a time-lapse.">
          <select id="speed" aria-label="Preview speed"><option value="0.25">¼×</option><option value="0.5">½×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option><option value="8">8×</option></select>
        </label>
        <button id="listen" title="Preview sound (M)" aria-label="Preview sound" aria-pressed="false">
          <i data-lucide="volume-x"></i><i data-lucide="volume-2"></i>
        </button>
        <button id="loop" aria-pressed="false" title="Repeat" aria-label="Repeat"><i data-lucide="repeat-2"></i></button>
      </div>
    </div>
  </section>`

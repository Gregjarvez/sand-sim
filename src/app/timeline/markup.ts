// The transport, and the tracks a Story film is edited on. Other films keep
// the plain bar.
export const timelineDock = `
  <section class="dock" aria-label="Timeline">
    <div class="film-strip">
      <button id="rewind" title="Start (Home)" aria-label="Start"><i data-lucide="skip-back"></i></button>
      <button id="replay" class="play" title="Play or pause (Space)" data-state="play">
        <i data-lucide="play"></i><i data-lucide="pause"></i><i data-lucide="rotate-ccw"></i><span>Play</span>
      </button>
      <span id="clock"></span>
      <div class="track">
        <input id="position" aria-label="Film position" type="range" min="0" max="1" step=".000001" value="0">
        <div id="shot-marks" role="group" aria-label="Story timeline"></div>
        <button hidden id="cut" title="Skip the opening pour" aria-label="Skip the opening pour"></button>
      </div>
      <div class="cuttools" role="group" aria-label="Edit the cut">
        <button id="marker-add" title="Cut at the playhead (C)"><i data-lucide="scissors"></i><span>Cut</span></button>
        <button id="marker-delete" title="Merge into the shot before (Delete)"><i data-lucide="merge"></i><span>Merge</span></button>
        <button id="marker-out" title="Leave out of the film (X)"><i data-lucide="eye-off"></i><span>Cut out</span></button>
      </div>
      <div class="zoomtools" role="group" aria-label="Timeline zoom">
        <button id="track-scene" title="Fit this scene">Scene</button>
        <button id="track-film" title="Fit the film (0)">Film</button>
        <button id="track-out" title="Zoom out (−)" aria-label="Zoom out"><i data-lucide="minus"></i></button>
        <input id="track-zoom" type="range" min="0" max="100" step="any" aria-label="Zoom">
        <button id="track-in" title="Zoom in (+)" aria-label="Zoom in"><i data-lucide="plus"></i></button>
      </div>
      <div class="toolgroup" role="group" aria-label="Playback">
        <label class="speed" title="Preview speed only. Set the film’s speed in Export.">
          <select id="speed" aria-label="Preview speed"><option value="0.25">¼×</option><option value="0.5">½×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option><option value="8">8×</option></select>
        </label>
        <button id="listen" title="Sound (M)" aria-label="Sound" aria-pressed="false">
          <i data-lucide="volume-x"></i><i data-lucide="volume-2"></i>
        </button>
        <button id="loop" aria-pressed="false" title="Loop" aria-label="Loop"><i data-lucide="repeat-2"></i></button>
      </div>
      <button id="tracks" class="fold-tracks" aria-pressed="true" title="Hide the tracks (T)" aria-label="Show tracks"><i data-lucide="chevron-down"></i></button>
    </div>
    <div class="lanes">
      <span class="lh">Film</span>
      <div class="lane over"><div class="strip"></div><div class="lens" hidden><i data-edge="l"></i><i data-edge="r"></i></div></div>
      <span class="lh deep"></span><div class="lane ruler deep"></div>
      <span class="lh deep scenes">Scenes</span><div class="lane scenes deep"></div>
      <span class="lh deep">Camera</span><div class="lane camera deep"></div>
      <span class="lh deep">Mica</span><div class="lane mica deep"></div>
      <span class="lh deep sand">Sand</span><div class="lane sand deep"><canvas aria-hidden="true"></canvas></div>
      <div class="playhead deep"><div class="head-line"></div></div>
    </div>
    <div class="tip" hidden></div>
  </section>`

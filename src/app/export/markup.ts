import { formats, qualities, timelapse } from '../../camera/delivery.ts'

export const exportDialog = `
<dialog id="export-dialog" aria-labelledby="export-title">
  <form method="dialog" id="export-form">
    <div class="dialog-head">
      <h2 id="export-title">Export</h2>
      <div class="segmented" role="tablist" aria-label="Export type">
        <button type="button" role="tab" id="kind-video" aria-selected="true"><i data-lucide="video"></i>Video</button>
        <button type="button" role="tab" id="kind-still" aria-selected="false"><i data-lucide="image"></i>Still</button>
      </div>
      <div class="spacer"></div>
      <button type="button" id="export-close" aria-label="Close" title="Close (Esc)"><i data-lucide="x"></i></button>
    </div>
    <fieldset class="formats">
      <legend>Format</legend>
      ${Object.entries(formats)
        .map(
          ([key, f], i) => `<label class="format-option"><input type="radio" name="format" value="${key}"${i ? '' : ' checked'}>
        <span class="ratio-shape" style="--w:${f.width};--h:${f.height}"></span>
        <span><strong>${f.name}</strong><small>${f.width} × ${f.height}</small><em>${f.platforms}</em></span></label>`,
        )
        .join('')}
    </fieldset>
    <section id="export-video">
      <div class="field"><label for="quality">Quality</label>
        <select id="quality">${Object.entries(qualities)
          .map(([key, q]) => `<option value="${key}">${q.name}</option>`)
          .join('')}</select></div>
      <div class="field"><label for="export-speed">Speed</label>
        <select id="export-speed">${Object.entries(timelapse)
          .map(([key, name]) => `<option value="${key}">${name}</option>`)
          .join('')}</select></div>
      <label class="check switch" id="sound-option"><input id="sound" type="checkbox" checked><span>Include sound</span></label>
      <label class="check switch" id="loudness-option" title="Measures the mix and brings it to -16 LUFS, holding peaks under -1 dBFS. Off, the export follows the Master volume."><input id="loudness" type="checkbox" checked><span>Even out loudness · −16 LUFS</span></label>
      <p id="runtime" class="visually-hidden"></p>
      <p id="export-summary" class="summary"></p>
    </section>
    <section id="export-still" hidden>
      <div class="field"><span id="frame-label">Frame</span>
        <div class="segmented" role="radiogroup" aria-labelledby="frame-label">
          <button type="button" role="radio" id="still-now" aria-checked="true">This frame</button>
          <button type="button" role="radio" id="still-end" aria-checked="false">Finished</button>
        </div>
      </div>
      <div class="field"><label for="still-type">File</label>
        <select id="still-type"><option value="png">PNG · lossless</option><option value="jpeg">JPEG · smaller</option></select></div>
      <p id="still-summary" class="summary"></p>
    </section>
    <div id="export-progress" hidden>
      <progress max="1" value="0"></progress>
      <p><span id="export-step">Preparing…</span><span id="export-eta"></span></p>
    </div>
    <p id="export-error" role="alert"></p>
    <section id="renders" aria-labelledby="renders-title" hidden>
      <div class="renders-head"><h3 id="renders-title">Saved renders</h3><span id="renders-usage"></span>
        <div class="spacer"></div><button type="button" class="link" id="renders-clear">Delete all</button></div>
      <ul id="renders-list"></ul>
      <p class="note">Each MP4 stays in this browser after it downloads, so you can download it again. Delete the ones you no longer need to free space.</p>
    </section>
    <div class="dialog-foot">
      <span id="export-file" class="file"></span>
      <div class="spacer"></div>
      <button type="button" class="bordered" id="copy-still" hidden><i data-lucide="copy"></i>Copy</button>
      <button type="button" class="bordered" id="export-cancel">Cancel</button>
      <button type="button" class="primary" id="render"><i data-lucide="download"></i><span id="render-label">Export MP4</span></button>
    </div>
  </form>
</dialog>`

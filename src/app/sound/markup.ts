import { sandLevel } from '../../audio/track.ts'
import { channels, defaultMix, type Channel } from '../../soundtrack/foley.ts'

const labels: Record<Channel, string> = { sand: 'Sand pour', joints: 'Robot joints', drawing: 'Drawing' }

export const soundPanel = `
    <section class="panel setup" role="tabpanel" id="panel-sound" aria-labelledby="tab-sound" hidden>
      <div class="group">
        <div class="group-head"><h2>Mix</h2></div>
        <p class="note">Press <kbd>M</kbd> or the speaker to listen while it plays. The same mix goes into the MP4.</p>
        <div class="field slider"><label for="volume">Master</label><output id="level"></output>
          <input type="range" min="0" max="100" value="${sandLevel * 100}" id="volume" title="Preview and MP4 volume"></div>
        ${channels
          .map(
            (key) => `<div class="field slider"><label for="${key}-volume">${labels[key]}</label><output id="${key}-level"></output>
          <input type="range" min="0" max="100" value="${Math.round(defaultMix[key] * 100)}" id="${key}-volume"></div>`,
          )
          .join('')}
      </div>
      <details id="recordings" class="group">
        <summary>Local recordings</summary>
        <p class="note">Use a short, steady sound for each action. Files stay in this tab and are mixed into MP4 exports.</p>
        ${channels
          .map(
            (key) => `<div class="recording"><label for="${key}-clip">${labels[key]}</label>
          <input type="file" id="${key}-clip" accept="audio/*">
          <button id="${key}-reset" class="link" hidden>Restore synthesized sound</button></div>`,
          )
          .join('')}
      </details>
    </section>`

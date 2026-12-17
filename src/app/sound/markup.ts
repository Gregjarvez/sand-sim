import { sandLevel } from '../../audio/track.ts'
import { channels, defaultMix, type Channel } from '../../soundtrack/foley.ts'

const labels: Record<Channel, string> = { sand: 'Sand pour', joints: 'Robot joints', drawing: 'Drawing' }

export const soundPanel = `
    <section class="panel setup" role="tabpanel" id="panel-sound" aria-labelledby="tab-sound" hidden>
      <div class="group">
        <div class="group-head"><h2>Mix</h2></div>
        <div class="field slider"><label for="volume">Master</label><output id="level"></output>
          <input type="range" min="0" max="100" value="${sandLevel * 100}" id="volume"></div>
        ${channels
          .map(
            (key) => `<div class="field slider"><label for="${key}-volume">${labels[key]}</label><output id="${key}-level"></output>
          <input type="range" min="0" max="100" value="${Math.round(defaultMix[key] * 100)}" id="${key}-volume"></div>`,
          )
          .join('')}
      </div>
      <details id="recordings" class="group">
        <summary>Your recordings</summary>
        <p class="note">Used in the preview and the MP4 until you close the tab.</p>
        ${channels
          .map(
            (key) => `<div class="field recording"><span>${labels[key]}</span>
          <input type="file" id="${key}-clip" accept="audio/*" aria-label="${labels[key]} recording" hidden>
          <button id="${key}-pick" class="bordered" title="Use a short, steady sound"></button>
          <button id="${key}-reset" class="icon" title="Back to the built-in sound" aria-label="Back to the built-in ${labels[key].toLowerCase()} sound" hidden><i data-lucide="rotate-ccw"></i></button></div>`,
          )
          .join('')}
      </details>
    </section>`

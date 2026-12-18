import {
  createIcons,
  AudioLines, Camera, Check, ChevronDown, ChevronLeft, ChevronRight, Clapperboard, Copy, Download, EyeOff, Grid3x3, History, Image,
  ImagePlus, ImageUp, Keyboard, LampDesk, LayoutGrid, Maximize, Merge, Minimize, Minus, Moon, Pause, PenTool,
  PencilLine, Play, Plus, Redo2, Repeat2, RotateCcw, ScanEye, ScanSearch, Scissors, Search, SkipBack, SkipForward,
  Sparkles, StickyNote, Sun, Trash2, Undo2, Video, Volume2, VolumeX, X,
} from 'lucide'
import { reviewDialog } from '../review/markup.ts'
import { storyboardPage } from '../storyboard/storyboardPanel.ts'
import { cameraPanel } from './camera/markup.ts'
import { drawPanel } from './draw/markup.ts'
import { exportDialog } from './export/markup.ts'
import { photoPanel } from './photo/markup.ts'
import { filmPreview } from './preview/markup.ts'
import { appBar } from './shell/appBar.ts'
import { foldSections } from './shell/folds.ts'
import { shortcutSheet } from './shell/shortcuts.ts'
import { tabs } from './shell/tabs.ts'
import { soundPanel } from './sound/markup.ts'
import { stagePanel } from './stage/markup.ts'
import { timelineDock } from './timeline/markup.ts'

const tabButtons = Object.entries(tabs)
  .map(
    ([key, [name, icon]], i) =>
      `<button role="tab" id="tab-${key}" data-tab="${key}" aria-controls="panel-${key}" aria-selected="${i === 0}" tabindex="${i ? -1 : 0}"><i data-lucide="${icon}"></i><span>${name}</span></button>`,
  )
  .join('')

// Put the whole page together. Each feature keeps its markup beside its code.
export function mountPage() {
  document.title = 'Lightbox · Sand Studio'
  document.body.className = 'art'
  document.body.innerHTML = `${appBar}
<main inert>${filmPreview}${timelineDock}
  <aside class="kit" aria-label="Inspector">
    <button id="widen" aria-pressed="false" title="Widen Inspector (W)" aria-label="Widen Inspector">
      <i data-lucide="chevron-left"></i><i data-lucide="chevron-right"></i>
    </button>
    <div class="tabs" role="tablist" aria-label="Inspector tabs">
      ${tabButtons}
    </div>
    <div class="panels">${drawPanel}${photoPanel}${stagePanel}${cameraPanel}${soundPanel}
    </div>
  </aside>
</main>${reviewDialog}${exportDialog}${shortcutSheet}${storyboardPage}
<div id="status" role="status" aria-live="polite"></div>`
  createIcons({
    icons: {
      AudioLines, Camera, Check, ChevronDown, ChevronLeft, ChevronRight, Clapperboard, Copy, Download, EyeOff, Grid3x3, History, Image,
      ImagePlus, ImageUp, Keyboard, LampDesk, LayoutGrid, Maximize, Merge, Minimize, Minus, Moon, Pause, PenTool,
      PencilLine, Play, Plus, Redo2, Repeat2, RotateCcw, ScanEye, ScanSearch, Scissors, Search, SkipBack,
      SkipForward, Sparkles, StickyNote, Sun, Trash2, Undo2, Video, Volume2, VolumeX, X,
    },
  })
  foldSections()
}
